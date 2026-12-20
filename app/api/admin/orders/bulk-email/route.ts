import { NextResponse } from "next/server";
import { z } from "zod";
import { isPostageOrder, sendCustomOrderEmail, sendOrderFulfilledEmail } from "@/lib/email";
import { isAdmin } from "@/lib/session";
import { getRecord, setRecord } from "@/lib/store";

const schema = z.discriminatedUnion("template", [
	z.object({ template: z.literal("fulfilled"), ids: z.array(z.string().trim().min(1).max(100)).min(1).max(100) }),
	z.object({
		template: z.literal("custom"),
		ids: z.array(z.string().trim().min(1).max(100)).min(1).max(100),
		subject: z.string().trim().min(1).max(200),
		message: z.string().trim().min(1).max(10000),
	}),
]);

type SentEmail = { subject: string; message: string; sentAt: string };
type Order = Record<string, unknown> & { id: string; customer?: { name?: string; email?: string }; emails?: SentEmail[] };

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Choose orders and add a subject and message" }, { status: 400 });

	const data = parsed.data;
	const updatedOrders: Order[] = [];
	const failed: string[] = [];
	for (const id of Array.from(new Set(data.ids))) {
		const order = await getRecord<Order>("order", id);
		const to = order?.customer?.email;
		if (!order || !to) {
			failed.push(id);
			continue;
		}
		try {
			const full = { ...order, id, customer: { name: order.customer?.name ?? "", email: to } } as never;
			let updated: Order;
			if (data.template === "fulfilled") {
				if (isPostageOrder(order as never) && !(order as { trackingNumber?: string }).trackingNumber) {
					failed.push(id);
					continue;
				}
				await sendOrderFulfilledEmail(full, to);
				const now = new Date().toISOString();
				updated = { ...order, fulfilledEmailSentAt: now, completedAt: order.completedAt || now };
			} else {
				const subject = data.subject.replace(/[\r\n]+/g, " ");
				await sendCustomOrderEmail(full, to, subject, data.message);
				updated = { ...order, emails: [...(order.emails ?? []), { subject, message: data.message, sentAt: new Date().toISOString() }] };
			}
			await setRecord("order", id, updated);
			updatedOrders.push(updated);
		} catch (error) {
			console.error("Bulk order email failed", id, error);
			failed.push(id);
		}
	}
	return NextResponse.json({ updated: updatedOrders, failed });
}
