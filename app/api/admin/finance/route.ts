import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/session";
import { listRecords } from "@/lib/store";
import { disconnectGoogle, getGoogle, googleConfigured, openaiConfigured, setDriveFolder, squareConfigured, squareSales, openAiBilled, openAiUsage, syncReceipts, usdToAud, type Receipt } from "@/lib/finance";

type OrderRow = { id?: string; paymentStatus?: string; paidAt?: string | null; createdAt?: string; amountTotal?: number | null; manual?: boolean; customer?: { name?: string }; fulfilment?: string };

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (date: string) => date.slice(0, 7);

function range(period: string) {
	const now = new Date();
	const y = now.getUTCFullYear();
	const m = now.getUTCMonth();
	if (period === "month" || period === "last" || period === "year") { /* below */ } else return { from: "2020-01-01", to: "9999-12-31" };
	if (period === "year") return { from: `${y}-01-01`, to: ymd(now) };
	if (period === "last") return { from: ymd(new Date(Date.UTC(y, m - 1, 1))), to: ymd(new Date(Date.UTC(y, m, 0))) };
	return { from: ymd(new Date(Date.UTC(y, m, 1))), to: ymd(now) };
}

export async function GET(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const period = new URL(request.url).searchParams.get("period") ?? "all";
	const { from, to } = range(period);
	const now = new Date();
	const sixMonthsAgo = ymd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)));
	const chartFrom = from < sixMonthsAgo ? from : sixMonthsAgo;

	const [orders, receipts, google, usage, billed, rate] = await Promise.all([listRecords<OrderRow>("order"), listRecords<Receipt>("receipt"), getGoogle(), openAiUsage(), openAiBilled(), usdToAud()]);
	const openaiUsage = usage && { ...usage, cost: usage.cost * rate };
	const openaiBilled = billed && "total" in billed ? { ...billed, total: (billed.total ?? 0) * rate } : billed;
	const web = orders
		.map((o) => ({ id: o.id, date: (o.paidAt ?? o.createdAt ?? "").slice(0, 10), amount: (o.amountTotal ?? 0) / 100, at: o.paidAt ?? o.createdAt ?? "", who: o.customer?.name ?? "", source: o.manual ? "Custom order" : "Website" }))
		.filter((o) => o.date);

	let markets: { date: string; amount: number; at?: string }[] = [];
	let squareError = "";
	if (squareConfigured()) {
		try {
			markets = await squareSales(`${chartFrom}T00:00:00Z`);
		} catch (error) {
			squareError = error instanceof Error ? error.message : "Square failed";
		}
	}
	const counted = receipts.filter((r) => r.status === "approved" && r.date && r.total !== null);
	const inRange = <T extends { date?: string | null }>(rows: T[]) => rows.filter((r) => r.date && r.date >= from && r.date <= to);
	const sum = (rows: { amount: number }[]) => Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
	const exp = counted.map((r) => ({ date: r.date as string, amount: r.total as number, category: r.category }));

	const daily = period === "month" || period === "last";
	let keys: string[] = [];
	if (daily) {
		const start = new Date(`${from}T00:00:00Z`);
		const end = new Date(`${to}T00:00:00Z`);
		for (const d = start; d <= end; d.setUTCDate(d.getUTCDate() + 1)) keys.push(ymd(d));
	} else {
		const dates = [...web, ...markets, ...exp].map((r) => r.date).filter(Boolean).sort();
		const first = period === "year" ? from.slice(0, 7) : dates.length ? dates[0].slice(0, 7) : "";
		const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
		let cursor = first ? new Date(`${first}-01T00:00:00Z`) : start;
		if (period !== "year" && start < cursor) cursor = start;
		for (; ymd(cursor) <= ymd(now); cursor.setUTCMonth(cursor.getUTCMonth() + 1)) keys.push(ymd(cursor).slice(0, 7));
	}
	const bucket = (date: string) => (daily ? date : monthKey(date));
	const series = keys.map((key) => ({
		key,
		website: sum(web.filter((r) => bucket(r.date) === key)),
		markets: sum(markets.filter((r) => bucket(r.date) === key)),
		expenses: sum(exp.filter((r) => bucket(r.date) === key)),
	}));
	const categories: Record<string, number> = {};
	for (const r of inRange(exp)) categories[r.category] = Math.round(((categories[r.category] ?? 0) + r.amount) * 100) / 100;

	const sales = [...inRange(web), ...inRange(markets.map((m) => ({ ...m, who: "", source: "Markets" })))]
		.sort((a, b) => ((b.at ?? "") || b.date).localeCompare((a.at ?? "") || a.date))
		.slice(0, 10)
		.map((r) => ({ id: "id" in r ? (r.id as string | undefined) : undefined, date: r.date, who: r.who, source: r.source, amount: r.amount }));
	const websiteTotal = sum(inRange(web));
	const marketsTotal = sum(inRange(markets));
	const expenseTotal = sum(inRange(exp));
	return NextResponse.json({
		period,
		from,
		to,
		totals: { salesCount: inRange(web).length + inRange(markets).length, website: websiteTotal, markets: marketsTotal, sales: websiteTotal + marketsTotal, expenses: expenseTotal, profit: Math.round((websiteTotal + marketsTotal - expenseTotal) * 100) / 100 },
		series,
		sales,
		daily,
		categories,
		receipts: receipts.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
		status: {
			googleConfigured: googleConfigured(),
			googleEmail: google?.email ?? null,
			googleConnected: Boolean(google),
			folder: google?.folderId ?? google?.folderName ?? "Expenses",
			squareConfigured: squareConfigured(),
			squareError,
			openaiConfigured: openaiConfigured(),
			openaiUsage,
			openaiBilled,
		},
	});
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const body = (await request.json().catch(() => null)) as { action?: string; folder?: string; retry?: boolean } | null;
	try {
		if (body?.action === "sync") return NextResponse.json(await syncReceipts(6, Boolean(body.retry)));
		if (body?.action === "folder") {
			await setDriveFolder(String(body.folder ?? ""));
			return NextResponse.json({ ok: true });
		}
		if (body?.action === "disconnect") {
			await disconnectGoogle();
			return NextResponse.json({ ok: true });
		}
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 400 });
	}
	return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
