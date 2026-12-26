import "server-only";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";

export const RECEIPT_CATEGORIES = ["Ingredients", "Packaging", "Equipment", "Printing & marketing", "Fees", "Other"] as const;

export type Receipt = {
	id: string;
	name: string;
	date: string | null;
	supplier: string;
	total: number | null;
	category: string;
	status: "approved" | "review" | "failed";
	note?: string;
	modifiedTime?: string;
	link?: string;
	tries?: number;
	edited?: boolean;
	description?: string;
	descTries?: number;
};

type Tokens = { id: string; refreshToken: string; email?: string; folderId?: string; folderName?: string };

const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive";
const GOOGLE_DOC = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$/;
const MAX_TRIES = 3;

export type OpenAiUsage = { calls: number; input: number; output: number; since: string };
// Estimated USD per 1M tokens; override with OPENAI_PRICE_IN / OPENAI_PRICE_OUT.
const priceIn = () => Number(process.env.OPENAI_PRICE_IN) || 0.75;
const priceOut = () => Number(process.env.OPENAI_PRICE_OUT) || 4.5;

export async function openAiUsage() {
	const usage = await getRecord<OpenAiUsage>("usage", "openai");
	if (!usage) return null;
	return { ...usage, cost: Math.round(((usage.input * priceIn() + usage.output * priceOut()) / 1e6) * 10000) / 10000 };
}

// Real billed spend from OpenAI. Needs a key with the api.usage.read scope (an admin key): set OPENAI_ADMIN_KEY.
export async function openAiBilled() {
	const key = process.env.OPENAI_ADMIN_KEY || process.env.OPENAI_API_KEY;
	if (!key) return null;
	try {
		let total = 0;
		let first = "";
		let page = "";
		const start = Math.floor(Date.now() / 86400000) * 86400 - 360 * 86400;
		for (let i = 0; i < 12; i++) {
			const params = new URLSearchParams({ start_time: String(start), bucket_width: "1d", limit: "180" });
			if (page) params.set("page", page);
			const response = await fetch(`https://api.openai.com/v1/organization/costs?${params}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000), cache: "no-store" });
			if (!response.ok) return { error: response.status === 403 || response.status === 401 ? "Add OPENAI_ADMIN_KEY (a key with usage read access) to see real spend" : `OpenAI usage lookup failed (${response.status})` };
			const body = (await response.json()) as { data?: { start_time: number; results?: { amount?: { value?: number } }[] }[]; has_more?: boolean; next_page?: string };
			for (const bucket of body.data ?? []) {
				const day = (bucket.results ?? []).reduce((sum, r) => sum + (r.amount?.value ?? 0), 0);
				total += day;
				if (day > 0 && !first) first = new Date(bucket.start_time * 1000).toISOString().slice(0, 10);
			}
			if (!body.has_more || !body.next_page) break;
			page = body.next_page;
		}
		return { total: Math.round(total * 100) / 100, since: first, asAt: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date()) };
	} catch {
		return { error: "OpenAI usage lookup failed" };
	}
}

async function trackOpenAi(input: number, output: number) {
	try {
		const current = (await getRecord<OpenAiUsage>("usage", "openai")) ?? { calls: 0, input: 0, output: 0, since: new Date().toISOString().slice(0, 10) };
		await setRecord("usage", "openai", { ...current, calls: current.calls + 1, input: current.input + input, output: current.output + output });
	} catch {}
}

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const squareConfigured = () => Boolean(process.env.SQUARE_ACCESS_TOKEN);
export const openaiConfigured = () => Boolean(process.env.OPENAI_API_KEY);

export function googleAuthUrl(redirectUri: string, state: string) {
	const params = new URLSearchParams({
		client_id: process.env.GOOGLE_CLIENT_ID ?? "",
		redirect_uri: redirectUri,
		response_type: "code",
		scope: `${GOOGLE_SCOPE} email`,
		access_type: "offline",
		prompt: "consent",
		state,
	});
	return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function exchangeGoogleCode(code: string, redirectUri: string) {
	const response = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			code,
			client_id: process.env.GOOGLE_CLIENT_ID ?? "",
			client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
			redirect_uri: redirectUri,
			grant_type: "authorization_code",
		}),
	});
	const data = (await response.json().catch(() => null)) as { refresh_token?: string; access_token?: string } | null;
	if (!response.ok || !data?.refresh_token || !data.access_token) throw new Error("Google sign-in failed");
	const profile = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${data.access_token}` } })
		.then((r) => r.json() as Promise<{ email?: string }>)
		.catch(() => ({}) as { email?: string });
	await setRecord<Tokens>("finance", "google", { id: "google", refreshToken: data.refresh_token, email: profile.email });
}

export const getGoogle = () => getRecord<Tokens>("finance", "google");

export async function setDriveFolder(folder: string) {
	const tokens = await getGoogle();
	if (!tokens) throw new Error("Connect Google first");
	const trimmed = folder.trim();
	const id = trimmed.match(/folders\/([\w-]+)/)?.[1] ?? (/^[\w-]{20,}$/.test(trimmed) ? trimmed : undefined);
	await setRecord<Tokens>("finance", "google", { ...tokens, folderId: id, folderName: id ? undefined : trimmed || undefined });
}

export async function disconnectGoogle() {
	const tokens = await getGoogle();
	if (tokens) await fetch(`https://oauth2.googleapis.com/revoke?token=${tokens.refreshToken}`, { method: "POST" }).catch(() => null);
	await setRecord("finance", "google", null);
}

async function accessToken(tokens: Tokens) {
	const response = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			client_id: process.env.GOOGLE_CLIENT_ID ?? "",
			client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
			refresh_token: tokens.refreshToken,
			grant_type: "refresh_token",
		}),
	});
	const data = (await response.json().catch(() => null)) as { access_token?: string } | null;
	if (!response.ok || !data?.access_token) throw new Error("Google access expired. Reconnect Google Drive.");
	return data.access_token;
}

type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string; webViewLink?: string; thumbnailLink?: string };

async function drive<T>(token: string, path: string, params: Record<string, string>) {
	const response = await fetch(`https://www.googleapis.com/drive/v3/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
	if (!response.ok) throw new Error(`Google Drive error (${response.status})`);
	return (await response.json()) as T;
}

async function resolveFolders(token: string, tokens: Tokens) {
	const ids = new Set<string>();
	if (tokens.folderId) ids.add(tokens.folderId);
	const name = (tokens.folderName || "").replace(/['\\]/g, "");
	const found = await drive<{ files: { id: string }[] }>(token, "files", {
		q: `(${name ? `name = '${name}' or ` : ""}name contains 'expense') and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
		fields: "files(id)",
		pageSize: "50",
	});
	for (const folder of found.files) ids.add(folder.id);
	if (!ids.size) throw new Error("No Drive folder with \"expenses\" in its name found. Set the folder in Finances.");
	return [...ids];
}

async function listFiles(token: string, folderId: string, depth = 0): Promise<DriveFile[]> {
	const out: DriveFile[] = [];
	let pageToken = "";
	do {
		const page: { files: DriveFile[]; nextPageToken?: string } = await drive(token, "files", {
			q: `'${folderId}' in parents and trashed = false`,
			fields: "nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,thumbnailLink)",
			pageSize: "200",
			...(pageToken ? { pageToken } : {}),
		});
		for (const file of page.files) {
			if (file.mimeType === "application/vnd.google-apps.folder") {
				if (depth < 2) out.push(...(await listFiles(token, file.id, depth + 1)));
			} else out.push(file);
		}
		pageToken = page.nextPageToken ?? "";
	} while (pageToken);
	return out;
}

const PROMPT = `You read a business receipt or invoice for a small Australian cookie bakery. Return JSON only: {"date":"YYYY-MM-DD or null","supplier":"string","total":number or null (GST-inclusive total paid, exactly as printed on the receipt, in its ORIGINAL currency; never convert it),"currency":"ISO 4217 code of the printed currency, e.g. AUD, USD, CNY. Infer from symbols, country and supplier; use AUD only if the receipt is truly Australian dollars","category":"one of ${RECEIPT_CATEGORIES.join(", ")}","itemTotals":[numbers, only when total is null],"extras":number or 0,"description":"max 8 words, a plain guess at what was bought, e.g. Flour, butter and sugar","confidence":0-1}. The total is the amount actually paid, i.e. the "Payment total", "Total amount" or "Amount due" line. A line like "GST included in total" is only the tax portion, never the total. If the total is blacked out, redacted or missing, set total to null and instead list only the purchased product amounts (the Total charged column, one number per product, never fee, bag, delivery or credit lines) in "itemTotals", and put the Fees section total minus the Credits section total in "extras" (use each section's printed total once, do not add its sub-lines again); never use a GST, subtotal or fee-only figure as the total. Use null when unreadable.`;

async function download(token: string, file: DriveFile) {
	const result = await fetchOriginal(token, file);
	if (result && result.bytes.length <= 30 * 1024 * 1024) return result;
	const thumb = file.thumbnailLink && (await fetch(file.thumbnailLink.replace(/=s\d+$/, "=s2000"), { headers: { Authorization: `Bearer ${token}` } }));
	if (thumb && thumb.ok) return { bytes: Buffer.from(await thumb.arrayBuffer()), mimeType: "image/jpeg" };
	throw new Error(result ? "File is too large" : "Unsupported file type");
}

async function fetchOriginal(token: string, file: DriveFile) {
	const auth = { headers: { Authorization: `Bearer ${token}` } };
	if (/^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(file.mimeType)) {
		const media = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, auth);
		if (media.ok) return { bytes: Buffer.from(await media.arrayBuffer()), mimeType: file.mimeType };
	} else if (GOOGLE_DOC.test(file.mimeType)) {
		const exported = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=application/pdf`, auth);
		if (exported.ok) return { bytes: Buffer.from(await exported.arrayBuffer()), mimeType: "application/pdf" };
	}
	return null;
}

const FALLBACK_AUD_PER_UNIT: Record<string, number> = { USD: 1.55, CNY: 0.215, EUR: 1.8, GBP: 2.05, NZD: 0.9, HKD: 0.2, SGD: 1.17, JPY: 0.01, CAD: 1.12 };

// Converts a receipt total into AUD using the receipt-date rate, falling back to a rough rate if the lookup fails.
async function toAud(amount: number, currency: string, date: string | null) {
	if (currency === "AUD") return amount;
	try {
		const response = await fetch(`https://api.frankfurter.dev/v1/${date ?? "latest"}?base=${currency}&symbols=AUD`, { signal: AbortSignal.timeout(8000) });
		const rate = ((await response.json()) as { rates?: { AUD?: number } }).rates?.AUD;
		if (response.ok && typeof rate === "number" && rate > 0) return amount * rate;
	} catch {}
	const rate = FALLBACK_AUD_PER_UNIT[currency];
	return rate ? amount * rate : amount;
}

export async function usdToAud() {
	return toAud(1, "USD", null);
}

async function readReceipt(token: string, file: DriveFile, previous?: Receipt) {
	const { bytes, mimeType } = await download(token, file);
	const dataUrl = `data:${mimeType};base64,${bytes.toString("base64")}`;
	const part =
		mimeType === "application/pdf"
			? { type: "file", file: { filename: file.name.replace(/[^\w. -]/g, "_").replace(/(\.pdf)?$/i, ".pdf"), file_data: dataUrl } }
			: { type: "image_url", image_url: { url: dataUrl, ...(previous ? { detail: "high" } : {}) } };
	const response = await fetch("https://api.openai.com/v1/chat/completions", {
		method: "POST",
		headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
		body: JSON.stringify({
			model: process.env.RECEIPT_MODEL || "gpt-5.4-mini",
			response_format: { type: "json_object" },
			messages: [{ role: "user", content: [{ type: "text", text: previous ? `${PROMPT}\nA previous read was wrong: ${JSON.stringify({ date: previous.date, supplier: previous.supplier, total: previous.total, category: previous.category })}. Read the receipt again carefully and do not repeat those values unless they are really printed.` : PROMPT }, part] }],
		}),
		signal: AbortSignal.timeout(60000),
	});
	const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } } | null;
	if (data?.usage) await trackOpenAi(data.usage.prompt_tokens ?? 0, data.usage.completion_tokens ?? 0);
	if (!response.ok) throw new Error(`Receipt reader failed: ${(data?.error?.message ?? response.status).toString().slice(0, 140)}`);
	const parsed = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { date?: string | null; supplier?: string; total?: number | null; itemTotals?: unknown; extras?: number; currency?: string; category?: string; description?: string; confidence?: number };
	const date = parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : null;
	const items = Array.isArray(parsed.itemTotals) ? parsed.itemTotals.filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0) : [];
	// Redacted totals are summed in code, because the model adds long lists unreliably.
	const summed = items.length ? Math.round((items.reduce((a, b) => a + b, 0) + (Number.isFinite(parsed.extras) ? (parsed.extras as number) : 0)) * 100) / 100 : null;
	const rawTotal = typeof parsed.total === "number" && Number.isFinite(parsed.total) && parsed.total >= 0 ? parsed.total : summed !== null && summed >= 0 ? summed : null;
	const currency = /^[A-Za-z]{3}$/.test(parsed.currency ?? "") ? (parsed.currency as string).toUpperCase() : "AUD";
	const total = rawTotal === null ? null : Math.round((await toAud(rawTotal, currency, date)) * 100) / 100;
	const category = (RECEIPT_CATEGORIES as readonly string[]).includes(parsed.category ?? "") ? (parsed.category as string) : "Other";
	const supplier = String(parsed.supplier ?? "").slice(0, 120);
	// Best guess: never queue for review. Missing dates fall back to when the file was added.
	const description = String(parsed.description ?? "").trim().slice(0, 100);
	return { date: date ?? file.modifiedTime.slice(0, 10), description, total, category, supplier: supplier || file.name.replace(/\.[^.]+$/, ""), status: "approved" as const, note: total === null ? "No amount found" : currency !== "AUD" ? `Converted from ${rawTotal} ${currency}` : undefined };
}

// Reads at most `limit` new receipts per call so the request stays within the serverless time limit.
export async function syncReceipts(limit = 6, retryAll = false) {
	const tokens = await getGoogle();
	if (!tokens) throw new Error("Connect Google Drive first");
	if (!openaiConfigured()) throw new Error("OPENAI_API_KEY is not set");
	const token = await accessToken(tokens);
	const roots = await resolveFolders(token, tokens);
	const files = [...new Map((await Promise.all(roots.map((root) => listFiles(token, root)))).flat().map((f) => [f.id, f])).values()];
	const existing = new Map((await listRecords<Receipt>("receipt")).map((r) => [r.id, r]));
	if (files.length) {
		const live = new Set(files.map((f) => f.id));
		for (const id of existing.keys()) if (!live.has(id)) { await deleteRecord("receipt", id); existing.delete(id); }
	}
	const queue = files.filter((f) => {
		const seen = existing.get(f.id);
		return !seen || (!seen.edited && seen.modifiedTime !== f.modifiedTime) || (seen.status === "approved" && seen.description === undefined && (seen.descTries ?? 0) < MAX_TRIES) || (seen.status === "review" && !seen.edited) || (seen.status === "failed" && (retryAll || (seen.tries ?? 1) < MAX_TRIES));
	});
	let processed = 0;
	for (const file of queue.slice(0, limit)) {
		const seen = existing.get(file.id);
		const base = { id: file.id, name: file.name, modifiedTime: file.modifiedTime, link: file.webViewLink, tries: (seen?.tries ?? 0) + 1 };
		let receipt: Receipt;
		try {
			const read = await readReceipt(token, file);
			const keep = seen && (seen.edited || (seen.status === "approved" && seen.modifiedTime === file.modifiedTime));
			receipt = keep ? { ...seen, ...base, tries: seen.tries, description: read.description } : { ...base, ...read };
		} catch (error) {
			if (seen?.status === "approved") {
				await setRecord("receipt", file.id, { ...seen, descTries: (seen.descTries ?? 0) + 1, ...(seen.descTries !== undefined && seen.descTries + 1 >= MAX_TRIES ? { description: "" } : {}) });
				processed++;
				continue;
			}
			receipt = { ...base, date: file.modifiedTime.slice(0, 10), supplier: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), total: null, category: "Other", status: "failed", note: error instanceof Error ? error.message : "Could not read" };
		}
		if (seen) await setRecord("receipt", file.id, receipt);
		else await saveRecord("receipt", receipt);
		processed++;
	}
	return { processed, remaining: Math.max(0, queue.length - processed), total: files.length };
}

// Re-reads one receipt with a single model call, hinting at the earlier wrong values; nothing else is touched.
export async function rereadReceipt(id: string) {
	const current = await getRecord<Receipt>("receipt", id);
	if (!current) return null;
	if (!openaiConfigured()) throw new Error("OPENAI_API_KEY is not set");
	const tokens = await getGoogle();
	if (!tokens) throw new Error("Connect Google Drive first");
	const token = await accessToken(tokens);
	const file = await drive<DriveFile>(token, `files/${encodeURIComponent(id)}`, { fields: "id,name,mimeType,modifiedTime,webViewLink,thumbnailLink", supportsAllDrives: "true" });
	const read = await readReceipt(token, file, current);
	const next: Receipt = { ...current, ...read, name: file.name, modifiedTime: file.modifiedTime, link: file.webViewLink ?? current.link, edited: false };
	await setRecord("receipt", id, next);
	return next;
}

export async function updateReceipt(id: string, patch: Partial<Pick<Receipt, "date" | "supplier" | "total" | "category" | "status" | "description">>) {
	const current = await getRecord<Receipt>("receipt", id);
	if (!current) return null;
	const next = { ...current, ...patch, note: undefined, edited: true } as Receipt;
	await setRecord("receipt", id, next);
	return next;
}

export type SquareItem = { name: string; variation: string; quantity: number };
export type SquareSale = { id?: string; date: string; amount: number; at?: string; items?: SquareItem[] };

export async function squareSales(fromIso: string, withItems = false): Promise<SquareSale[]> {
	const out: SquareSale[] = [];
	const orderIds = new Map<string, number>();
	let cursor = "";
	for (let page = 0; page < 30; page++) {
		const params = new URLSearchParams({ begin_time: fromIso, limit: "100", sort_order: "ASC" });
		if (process.env.SQUARE_LOCATION_ID) params.set("location_id", process.env.SQUARE_LOCATION_ID);
		if (cursor) params.set("cursor", cursor);
		const base = process.env.SQUARE_ENVIRONMENT === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
		const response = await fetch(`${base}/v2/payments?${params}`, {
			headers: { Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`, "Square-Version": "2025-10-16" },
			cache: "no-store",
		});
		if (!response.ok) throw new Error(`Square error (${response.status})`);
		const data = (await response.json()) as { payments?: { id?: string; order_id?: string; status: string; created_at: string; amount_money?: { amount?: number }; refunded_money?: { amount?: number } }[]; cursor?: string };
		for (const payment of data.payments ?? []) {
			if (payment.status !== "COMPLETED") continue;
			const cents = (payment.amount_money?.amount ?? 0) - (payment.refunded_money?.amount ?? 0);
			if (payment.order_id) orderIds.set(payment.order_id, out.length);
			out.push({ id: payment.id, date: payment.created_at.slice(0, 10), amount: cents / 100, at: payment.created_at });
		}
		cursor = data.cursor ?? "";
		if (!cursor) break;
	}
	if (withItems && orderIds.size) {
		const base = process.env.SQUARE_ENVIRONMENT === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
		const entries = [...orderIds];
		for (let i = 0; i < entries.length; i += 100) {
			const chunk = entries.slice(i, i + 100);
			const response = await fetch(`${base}/v2/orders/batch-retrieve`, {
				method: "POST",
				headers: { Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`, "Square-Version": "2025-10-16", "Content-Type": "application/json" },
				body: JSON.stringify({ order_ids: chunk.map(([id]) => id) }),
				cache: "no-store",
			}).catch(() => null);
			if (!response?.ok) continue;
			const data = (await response.json()) as { orders?: { id: string; line_items?: { name?: string; variation_name?: string; quantity?: string }[] }[] };
			for (const order of data.orders ?? []) {
				const index = orderIds.get(order.id);
				if (index === undefined) continue;
				out[index].items = (order.line_items ?? []).map((l) => ({ name: (l.name ?? "Item").trim(), variation: (l.variation_name ?? "").trim(), quantity: Number(l.quantity) || 1 }));
			}
		}
	}
	return out;
}

export async function deleteReceipt(id: string) {
	const receipt = await getRecord<Receipt>("receipt", id);
	if (!receipt) return false;
	const tokens = await getGoogle();
	if (tokens) {
		const token = await accessToken(tokens);
		const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true`, {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ trashed: true }),
		});
		if (response.status === 403 || response.status === 401) throw new Error("Google needs permission to trash files. Reconnect Google to allow it.");
		if (!response.ok && response.status !== 404) throw new Error(`Google Drive error (${response.status})`);
	}
	await deleteRecord("receipt", id);
	return true;
}

export async function googleDocText(docId: string) {
	const tokens = await getGoogle().catch(() => null);
	if (tokens) {
		const token = await accessToken(tokens).catch(() => null);
		if (token) {
			const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }).catch(() => null);
			if (response?.ok) return (await response.text()).slice(0, 20000);
		}
	}
	const response = await fetch(`https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=txt`, { redirect: "manual", signal: AbortSignal.timeout(20000) }).catch(() => null);
	if (response?.ok) return (await response.text()).slice(0, 20000);
	throw new Error("Couldn't open that Google Doc. Share it with Google Drive connected in Finance, or set it to anyone with the link.");
}
