import { NextResponse } from "next/server";
import Stripe from "stripe";
import { sendOrderConfirmation, sendOrderNotification } from "@/lib/email";
import { getGiftCard, spendGiftCard } from "@/lib/gift-cards";
import { getRecord, saveRecord, setRecord } from "@/lib/store";

type Pending = { id: string; lines: Array<Record<string, unknown>>; card?: { label: string; price: number; quantity?: number; names?: string[]; messages?: string[]; products?: string[] } | null; fulfilment?: "pickup" | "delivery"; delivery?: { name: string; street: string; suburb: string; postcode: string; source?: "autofill" | "manual" } | null; deliveryFee?: number; deliverySlot?: { date: string; window: string } | null; createdAt: string };

// A gift card is a Stripe promotion code; find which one (if any) was redeemed and how much it took off.
async function redeemedGiftCard(stripe: Stripe, sessionId: string) {
	try {
		const full = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["total_details.breakdown.discounts.discount"] });
		for (const entry of full.total_details?.breakdown?.discounts ?? []) {
			const ref = entry.discount.promotion_code;
			if (!ref || entry.amount <= 0) continue;
			const promo = typeof ref === "string" ? await stripe.promotionCodes.retrieve(ref) : ref;
			const card = await getGiftCard(promo.code);
			if (card) return { id: card.id, code: card.code, cents: entry.amount };
		}
	} catch (error) {
		console.error("Unable to read gift card discount", error);
	}
	return null;
}

export async function POST(req: Request) {
	if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
		return new NextResponse("Not configured", { status: 503 });
	}

	const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
	let event: Stripe.Event;
	try {
		event = stripe.webhooks.constructEvent(
			await req.text(),
			req.headers.get("stripe-signature") || "",
			process.env.STRIPE_WEBHOOK_SECRET,
		);
	} catch {
		return new NextResponse("Invalid signature", { status: 400 });
	}

	if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
		const session = event.data.object;
		if (session.payment_status === "unpaid") return NextResponse.json({ received: true });

		const pendingId = session.metadata?.pendingId;
		if (pendingId) {
			const existing = await getRecord("stripe-event", event.id);
			if (!existing) {
				const pending = await getRecord<Pending>("pending-checkout", pendingId);
				if (pending) {
					const giftCard = await redeemedGiftCard(stripe, session.id);
					const order = {
						id: crypto.randomUUID(),
						stripeSessionId: session.id,
						stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
						customer: {
							name: session.customer_details?.name || "",
							email: session.customer_details?.email || "",
							phone: session.customer_details?.phone || "",
						},
						lines: pending.lines.map((line) => ({ ...line, status: "paid", readyNotifiedAt: null })),
						card: pending.card ?? null,
						fulfilment: pending.fulfilment ?? "pickup",
						delivery: pending.delivery ?? null,
						deliveryFee: pending.deliveryFee ?? 0,
						deliverySlot: pending.deliverySlot ?? null,
						giftCard,
						paymentStatus: session.payment_status,
						currency: session.currency,
						amountTotal: session.amount_total,
						amountTax: session.total_details?.amount_tax ?? 0,
						automaticTaxStatus: session.automatic_tax?.status ?? null,
						createdAt: new Date().toISOString(),
					};
					await saveRecord("order", order);
					await setRecord("stripe-event", event.id, { id: event.id, processedAt: new Date().toISOString() });
					if (giftCard) await spendGiftCard(giftCard.id, giftCard.cents).catch((error) => console.error("Unable to spend gift card", error));
					try {
						await sendOrderConfirmation(order);
					} catch (error) {
						console.error("Unable to send order confirmation", error);
					}
					try {
						await sendOrderNotification(order);
					} catch (error) {
						console.error("Unable to send order notification", error);
					}
				}
			}
		}
	}

	if (event.type === "checkout.session.async_payment_failed") {
		await setRecord("stripe-event", event.id, {
			id: event.id,
			stripeSessionId: event.data.object.id,
			outcome: "payment_failed",
			processedAt: new Date().toISOString(),
		});
	}

	return NextResponse.json({ received: true });
}
