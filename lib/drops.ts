import "server-only";
import { randomUUID } from "node:crypto";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";
import { squareConfigured, squareSales, type Receipt } from "@/lib/finance";

export type Drop = { id: string; name: string; orderIds: string[]; receiptIds: string[]; createdAt: string };
type OrderRow = { id?: string; createdAt?: string; paidAt?: string | null; amountTotal?: number | null; customer?: { name?: string }; manual?: boolean; lines?: { productName?: string; variantLabel?: string; quantity?: number }[]; card?: unknown };

const round = (n: number) => Math.round(n * 100) / 100;

export async function dropData() {
	const [drops, orders, receipts] = await Promise.all([listRecords<Drop>("drop"), listRecords<OrderRow>("order"), listRecords<Receipt>("receipt")]);
	const squareOptions = squareConfigured()
		? await squareSales(new Date(Date.now() - 400 * 864e5).toISOString())
				.then((sales) => {
					const days = new Map<string, { count: number; amount: number }>();
					for (const q of sales) {
						const day = q.at ? new Date(q.at).toLocaleDateString("en-CA", { timeZone: "Australia/Melbourne" }) : q.date;
						const cur = days.get(day) ?? { count: 0, amount: 0 };
						days.set(day, { count: cur.count + 1, amount: cur.amount + q.amount });
					}
					return [...days].map(([day, d]) => ({ id: `square:${day}`, date: day, who: "Square sales", description: `Market · ${d.count} ${d.count === 1 ? "sale" : "sales"}`, amount: round(d.amount) }));
				})
				.catch(() => [])
		: [];
	const orderOptions = orders
		.filter((o) => o.id)
		.map((o) => ({ id: o.id as string, date: (o.paidAt ?? o.createdAt ?? "").slice(0, 10), who: o.customer?.name ?? "", description: [...(o.lines ?? []).map((l) => `${l.quantity ?? 1}× ${[l.productName, l.variantLabel].filter(Boolean).join(" ")}`), ...(o.card ? ["Club Crumbie Card"] : [])].join(", "), amount: round((o.amountTotal ?? 0) / 100) }))
		.concat(squareOptions)
		.sort((a, b) => b.date.localeCompare(a.date));
	const receiptOptions = receipts
		.filter((r) => r.status === "approved" && r.total !== null)
		.map((r) => ({ id: r.id, date: r.date ?? "", supplier: r.supplier || r.name, description: r.description ?? "", amount: r.total as number }))
		.sort((a, b) => b.date.localeCompare(a.date));
	const orderMap = new Map(orderOptions.map((o) => [o.id, o]));
	const receiptMap = new Map(receiptOptions.map((r) => [r.id, r]));
	const rows = drops
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.map((d) => {
			const revenue = round(d.orderIds.reduce((s, id) => s + (orderMap.get(id)?.amount ?? 0), 0));
			const costs = round(d.receiptIds.reduce((s, id) => s + (receiptMap.get(id)?.amount ?? 0), 0));
			return { ...d, revenue, costs, profit: round(revenue - costs) };
		});
	return { drops: rows, orders: orderOptions, receipts: receiptOptions };
}

export async function tagConflict(orderIds: string[], receiptIds: string[], exceptId?: string) {
	const others = (await listRecords<Drop>("drop")).filter((d) => d.id !== exceptId);
	const usedOrders = new Set(others.flatMap((d) => d.orderIds));
	const usedReceipts = new Set(others.flatMap((d) => d.receiptIds));
	return orderIds.some((id) => usedOrders.has(id)) || receiptIds.some((id) => usedReceipts.has(id));
}

export async function createDrop(input: { name: string; orderIds: string[]; receiptIds: string[] }) {
	const drop: Drop = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
	await saveRecord("drop", drop);
	return drop;
}

export async function updateDrop(id: string, patch: Partial<Pick<Drop, "name" | "orderIds" | "receiptIds">>) {
	const current = await getRecord<Drop>("drop", id);
	if (!current) return null;
	const next = { ...current, ...patch };
	await setRecord("drop", id, next);
	return next;
}

export const removeDrop = (id: string) => deleteRecord("drop", id);
