import { NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { manualAddressOk } from "@/lib/address";
import { setRecord } from "@/lib/store";
import { getGiftPage } from "@/lib/catalog-store";

const schema = z.object({
	amount: z.number().int().min(10).max(500),
	physical: z.boolean().optional(),
	address: z.object({ street: z.string().trim().max(120), suburb: z.string().trim().max(60), state: z.enum(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]), postcode: z.string().trim().max(4) }).optional(),
	forSelf: z.boolean().optional(),
	recipientName: z.string().trim().max(60).optional(),
	recipientEmail: z.string().trim().email().max(120).optional(),
	message: z.string().trim().max(400).optional(),
	senderName: z.string().trim().max(60).optional(),
});

export async function POST(req: Request) {
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Please check the gift card details" }, { status: 400 });
	const gift = parsed.data;
	const a = gift.address;
	if (gift.physical && (!a || !manualAddressOk(a.street, a.suburb) || !/^\d{4}$/.test(a.postcode))) return NextResponse.json({ error: "Please enter the address to post the card to", field: "address" }, { status: 400 });
	if (!gift.forSelf && !gift.recipientEmail) return NextResponse.json({ error: "Please enter the recipient's email", field: "recipientEmail" }, { status: 400 });
	if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Online checkout is temporarily unavailable. Please try again later." }, { status: 503 });

	const { physicalFee } = await getGiftPage();
	const pendingId = crypto.randomUUID();
	try {
		await setRecord("pending-checkout", pendingId, {
			id: pendingId,
			type: "gift-card",
			lines: [],
			giftPurchase: { cents: gift.amount * 100, physical: !!gift.physical, address: a ? `${a.street}, ${a.suburb} ${a.state} ${a.postcode}` : "", forSelf: !!gift.forSelf, recipientName: gift.recipientName ?? "", recipientEmail: gift.recipientEmail ?? "", message: gift.message ?? "", senderName: gift.senderName ?? "" },
			createdAt: new Date().toISOString(),
		});
		const origin = new URL(req.url).origin;
		const session = await new Stripe(process.env.STRIPE_SECRET_KEY).checkout.sessions.create(
			{
				mode: "payment",
				currency: "aud",
				line_items: [
					{ quantity: 1, price_data: { currency: "aud", unit_amount: gift.amount * 100, product_data: { name: `Club Crumbie gift card — $${gift.amount}` } } },
					...(gift.physical ? [{ quantity: 1, price_data: { currency: "aud", unit_amount: Math.round(physicalFee * 100), product_data: { name: "Physical gift card" } } }] : []),
				],
				success_url: `${origin}/order-success?session_id={CHECKOUT_SESSION_ID}&gift=1`,
				cancel_url: `${origin}/crumbs/gift-card`,
				metadata: { pendingId },
				payment_intent_data: { metadata: { pendingId } },
			},
			{ idempotencyKey: pendingId },
		);
		if (!session.url) throw new Error("Stripe Checkout URL missing");
		return NextResponse.json({ url: session.url });
	} catch {
		return NextResponse.json({ error: "Online checkout is temporarily unavailable. Please try again later." }, { status: 503 });
	}
}
