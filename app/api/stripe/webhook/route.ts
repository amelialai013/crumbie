import { NextResponse } from "next/server";
import Stripe from "stripe";
import { sendGiftCardEmail, sendOrderConfirmation, sendOrderNotification } from "@/lib/email";
import { createGiftCard, spendGiftCard, updateGiftCard } from "@/lib/gift-cards";
import { getRecord, saveRecord, setRecord } from "@/lib/store";

type GiftPurchase = { cents: number; physical?: boolean; address?: string; forSelf: boolean; recipientName: string; recipientEmail: string; message: string; senderName: string };
type Pending = { id: string; type?: "gift-card"; giftPurchase?: GiftPurchase; gifts?: GiftPurchase[]; lines: Array<Record<string, unknown>>; card?: { label: string; price: number; quantity?: number; names?: string[]; messages?: string[]; products?: string[] } | null; fulfilment?: "pickup" | "delivery"; delivery?: { name: string; street: string; suburb: string; postcode: string; state?: string; source?: "autofill" | "manual" } | null; deliveryFee?: number; deliverySlot?: { date: string; window: string } | null; giftCard?: { id: string; code: string; cents: number } | null; createdAt: string };

function giftPurchaseDetails(gift: GiftPurchase, session: Stripe.Checkout.Session) {
	return {
		buyerName: session.customer_details?.name || gift.senderName || "",
		buyerEmail: session.customer_details?.email || "",
		forSelf: gift.forSelf,
		recipientName: gift.recipientName,
		recipientEmail: gift.recipientEmail,
		senderName: gift.senderName,
		message: gift.message,
		physical: !!gift.physical,
		address: gift.address,
		paymentId: typeof session.payment_intent === "string" ? session.payment_intent : session.id,
		emails: [] as Array<{ to: string; kind: "recipient" | "buyer"; sentAt: string; ok: boolean; error?: string }>,
	};
}

async function fulfilGift(gift: GiftPurchase, session: Stripe.Checkout.Session) {
	const buyer = session.customer_details?.email || "";
	const posting = gift.physical ? ` — PHYSICAL card, post to ${(gift.address || "").replace(/\s*\n\s*/g, ", ")}` : "";
	const card = await createGiftCard({ cents: gift.cents, note: `Purchased online by ${session.customer_details?.name || buyer || "a customer"}${gift.forSelf ? " (sent to buyer)" : ` for ${gift.recipientName || gift.recipientEmail}`}${posting}`, purchase: giftPurchaseDetails(gift, session) });
	const to = gift.forSelf ? buyer : gift.recipientEmail;
	const emails: NonNullable<ReturnType<typeof giftPurchaseDetails>["emails"]> = [];
	const send = async (kind: "recipient" | "buyer", address: string, send: () => Promise<unknown>) => {
		try {
			await send();
			emails.push({ to: address, kind, sentAt: new Date().toISOString(), ok: true });
		} catch (error) {
			console.error("Unable to send gift card email", error);
			emails.push({ to: address, kind, sentAt: new Date().toISOString(), ok: false, error: error instanceof Error ? error.message : "Unable to send" });
		}
	};
	if (to) await send("recipient", to, () => sendGiftCardEmail({ to, code: card.code, cents: gift.cents, recipientName: gift.recipientName, senderName: gift.senderName || session.customer_details?.name || "", message: gift.message, forSelf: gift.forSelf }));
	if (!gift.forSelf && buyer) await send("buyer", buyer, () => sendGiftCardEmail({ to: buyer, code: card.code, cents: gift.cents, forSelf: true }));
	if (card.purchase) await updateGiftCard(card.id, { purchase: { ...card.purchase, emails } }).catch(() => null);
	return {
		id: crypto.randomUUID(),
		productName: `Gift card ${card.code}`,
		variantLabel: gift.forSelf ? "Send to me" : `Send to recipient: ${gift.recipientName || gift.recipientEmail}`,
		quantity: 1,
		unitPrice: gift.cents / 100,
		fulfilment: "gift",
		giftPhysical: !!gift.physical,
		status: "paid",
		readyNotifiedAt: null,
	} as Record<string, unknown>;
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
					await setRecord("stripe-event", event.id, { id: event.id, processedAt: new Date().toISOString() });
					const gifts = pending.type === "gift-card" && pending.giftPurchase ? [pending.giftPurchase] : (pending.gifts ?? []);
					const giftLines: Array<Record<string, unknown>> = [];
					for (const gift of gifts) giftLines.push(await fulfilGift(gift, session));
					const giftOnly = (pending.lines ?? []).length === 0 && giftLines.length > 0;
					const order = {
						id: crypto.randomUUID(),
						stripeSessionId: session.id,
						stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
						customer: {
							name: session.customer_details?.name || "",
							email: session.customer_details?.email || "",
							phone: session.customer_details?.phone || "",
						},
						lines: [...(pending.lines ?? []).map((line) => ({ ...line, status: "paid", readyNotifiedAt: null })), ...giftLines],
						card: pending.card ?? null,
						fulfilment: pending.fulfilment ?? "pickup",
						delivery: pending.delivery ?? null,
						deliveryFee: pending.deliveryFee ?? 0,
						deliverySlot: pending.deliverySlot ?? null,
						giftCard: pending.giftCard ?? null,
						paymentStatus: session.payment_status,
						currency: session.currency,
						amountTotal: session.amount_total,
						amountTax: session.total_details?.amount_tax ?? 0,
						automaticTaxStatus: session.automatic_tax?.status ?? null,
						completedAt: giftOnly && !gifts.some((gift) => gift.physical) ? new Date().toISOString() : null,
						createdAt: new Date().toISOString(),
					};
					await saveRecord("order", order);
					await setRecord("stripe-event", event.id, { id: event.id, processedAt: new Date().toISOString() });
					if (pending.giftCard) await spendGiftCard(pending.giftCard.id, pending.giftCard.cents).catch((error) => console.error("Unable to spend gift card", error));
					if (!giftOnly) {
						try {
							await sendOrderConfirmation(order);
						} catch (error) {
							console.error("Unable to send order confirmation", error);
						}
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
