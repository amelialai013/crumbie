import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isAdmin } from "@/lib/session";

const PROMPT = 'from a shop listing, receipt or product label. Extract: name (short ingredient name, e.g. "Unsalted butter", no brand padding), supplier (the shop, e.g. "ALDI", "Coles"), brand (the product brand, e.g. "Western Star", "Bega"; null for a store-brand/house-brand item or when unknown), packSize (pack weight in GRAMS as a number; convert kg to g, and ml/L to g 1:1 for liquids), packPrice (price of that whole pack in dollars as a number), notes (brief extra detail such as brand or variety, or empty). Use null for anything you cannot find. Reply with JSON only: {"name": string|null, "supplier": string|null, "brand": string|null, "packSize": number|null, "packPrice": number|null, "notes": string|null}';

const isPrivate = (ip: string) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80)/i.test(ip) || ip === "::";

async function pageText(link: string) {
	let url: URL;
	try { url = new URL(link); } catch { throw new Error("Enter a valid link"); }
	if (!/^https?:$/.test(url.protocol)) throw new Error("Enter a valid link");
	const addresses = isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname, { all: true }).catch(() => []);
	if (!addresses.length || addresses.some((a) => isPrivate(a.address))) throw new Error("That link can't be reached");
	const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", Accept: "text/html" }, redirect: "error", signal: AbortSignal.timeout(15000) }).catch(() => null);
	const html = res?.ok ? (await res.text()).slice(0, 1_500_000) : "";
	if (!html || /Pardon Our Interruption|Access Denied|Just a moment/i.test(html.slice(0, 6000))) {
		const slug = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "").replace(/[-_]+/g, " ");
		if (!slug) throw new Error("Couldn't open that link");
		return `URL: ${url.href}\nThe shop blocked automated access, so only the link is available. Read the product from the link text: "${slug}" on ${url.hostname}. Fill name, supplier, brand and packSize from it if clear, and set packPrice to null (do not guess a price).`;
	}
	const structured = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n").slice(0, 6000);
	const meta = [...html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:[^"']+|product:[^"']+|description)["'][^>]*>/gi)].map((m) => m[0]).join("\n").slice(0, 2000);
	const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
	const body = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 6000);
	return `URL: ${url.href}\nTITLE: ${title}\n${meta}\n${structured}\nPAGE TEXT: ${body}`;
}

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "OPENAI_API_KEY is not set" }, { status: 500 });
	const type = req.headers.get("content-type") ?? "";
	let content: object[];
	if (type.includes("application/json")) {
		const link = String(((await req.json().catch(() => ({}))) as { url?: unknown }).url ?? "").trim();
		if (!link) return NextResponse.json({ error: "Paste a product link" }, { status: 400 });
		try {
			content = [{ type: "text", text: `This is the text of a web page for a baking ingredient ${PROMPT}\n\n${await pageText(link)}` }];
		} catch (error) {
			return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't open that link" }, { status: 400 });
		}
	} else {
		const file = (await req.formData().catch(() => null))?.get("image");
		if (!(file instanceof File) || !file.type.startsWith("image/")) return NextResponse.json({ error: "Upload an image" }, { status: 400 });
		if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Image is too large (max 8MB)" }, { status: 400 });
		const dataUrl = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
		content = [{ type: "text", text: `This is a screenshot or photo of a baking ingredient ${PROMPT}` }, { type: "image_url", image_url: { url: dataUrl } }];
	}
	try {
		const response = await fetch("https://api.openai.com/v1/chat/completions", {
			method: "POST",
			headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
			body: JSON.stringify({
				model: process.env.RECEIPT_MODEL || "gpt-5.4-mini",
				response_format: { type: "json_object" },
				messages: [{ role: "user", content }],
			}),
			signal: AbortSignal.timeout(45000),
		});
		const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
		if (!response.ok) throw new Error(data?.error?.message ?? `Request failed (${response.status})`);
		const raw = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>;
		const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
		const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? String(Math.round(v * 100) / 100) : "");
		const result = { name: text(raw.name, 60), supplier: text(raw.supplier, 80), brand: text(raw.brand, 80), packSize: num(raw.packSize), packPrice: num(raw.packPrice), notes: text(raw.notes, 200) };
		if (!Object.values(result).some(Boolean)) return NextResponse.json({ error: "Couldn't find ingredient details there." }, { status: 422 });
		return NextResponse.json(result);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 160) : "Unable to read the image" }, { status: 502 });
	}
}
