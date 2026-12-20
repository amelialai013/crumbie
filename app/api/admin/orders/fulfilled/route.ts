import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/session";
import { isPostageOrder, sendOrderFulfilledEmail } from "@/lib/email";
import { getRecord, setRecord } from "@/lib/store";

const schema = z.object({ id: z.string().trim().min(1).max(100), email: z.string().trim().email().max(200), trackingNumber: z.string().trim().max(100).optional() });

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

	const order = await getRecord<Record<string, unknown> & { customer?: { name?: string; email?: string } }>("order", parsed.data.id);
	if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

	const trackingNumber = parsed.data.trackingNumber || (order.trackingNumber as string | undefined) || "";
	if (isPostageOrder(order as never) && !trackingNumber) return NextResponse.json({ error: "Enter the shipping tracking number." }, { status: 400 });

	try {
		await sendOrderFulfilledEmail({ ...order, id: parsed.data.id, trackingNumber, customer: { name: order.customer?.name ?? "", email: parsed.data.email } } as never, parsed.data.email);
		const now = new Date().toISOString();
		const updated = { ...order, ...(trackingNumber ? { trackingNumber } : {}), fulfilledEmailSentAt: now, completedAt: order.completedAt || now };
		await setRecord("order", parsed.data.id, updated);
		return NextResponse.json(updated);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to send the email" }, { status: 502 });
	}
}
