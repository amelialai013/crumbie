import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/session";
import { sendInvoiceEmail } from "@/lib/email";
import { renderInvoicePdf } from "@/lib/invoice-pdf";
import { getRecord, setRecord } from "@/lib/store";

const schema = z.object({ id: z.string().trim().min(1).max(100), email: z.string().trim().email().max(200), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

type Line = { productName: string; variantLabel?: string; unitPrice: number; quantity: number; pickupDate?: string; pickupWindow?: string };

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

	const order = await getRecord<Record<string, unknown>>("order", parsed.data.id);
	if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
	const customer = order.customer as { name?: string; email?: string; phone?: string } | undefined;

	const items = ((order.lines as Line[] | undefined) ?? []).map((line) => ({
		name: line.variantLabel && line.variantLabel !== "Custom" ? `${line.productName} — ${line.variantLabel}` : line.productName,
		note: line.pickupDate ? `Pickup ${line.pickupDate}${line.pickupWindow ? `, ${line.pickupWindow}` : ""}` : undefined,
		quantity: line.quantity,
		cents: Math.round(line.unitPrice * 100),
	}));
	for (const [label, fee] of [["Delivery", order.deliveryFee], ["Pickup", order.pickupFee]] as const) {
		if (typeof fee === "number" && fee > 0) items.push({ name: label, note: undefined, quantity: 1, cents: Math.round(fee * 100) });
	}
	if (!items.length) return NextResponse.json({ error: "This order has no items" }, { status: 400 });

	try {
		const reference = parsed.data.id.slice(0, 8).toUpperCase();
		const number = reference;
		const issued = new Date();
		const due = parsed.data.due ? new Date(`${parsed.data.due}T12:00:00+10:00`) : new Date(issued.getTime() + 7 * 86400000);
		const total = items.reduce((sum, item) => sum + item.cents * item.quantity, 0);
		const pdf = await renderInvoicePdf({ number, name: customer?.name || parsed.data.email, email: parsed.data.email, reference, issued, due, items });
		await sendInvoiceEmail({
			to: parsed.data.email,
			name: customer?.name?.split(/\s+/)[0] || "there",
			number,
			total: `$${(total / 100).toFixed(2)}`,
			due: due.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" }),
			pdf,
		});
		const sent = { number, to: parsed.data.email, sentAt: issued.toISOString(), due: parsed.data.due };
		const prior = (order as { invoices?: typeof sent[] }).invoices ?? (order.invoice ? [order.invoice] : []);
		const updated = { ...order, paidAt: null, invoice: sent, invoices: [...prior, sent] };
		await setRecord("order", parsed.data.id, updated);
		return NextResponse.json(updated);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to send the invoice" }, { status: 502 });
	}
}
