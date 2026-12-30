import { listRecipes } from "@/lib/drops";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { isDateClosed } from "@/lib/catalog";
import { addressExists, addressShapeOk, manualAddressOk } from "@/lib/address";
import { deliveryFeeFor, postcodeAllowed } from "@/lib/delivery";
import { getCardOption, getDelivery, getProducts, getPickupDates, getGiftInvalidMessage, getPromo, getUnavailableMessage, getGiftPage } from "@/lib/catalog-store";
import { usableGiftCard } from "@/lib/gift-cards";
import { setRecord } from "@/lib/store";

const lineSchema = z.object({
	productId: z.string(),
	variantId: z.string(),
	quantity: z.number().int().min(1).max(99),
	pickupDateId: z.string(),
	fulfilment: z.enum(["pickup", "delivery"]).optional(),
	deliverySlot: z.object({ date: z.string(), window: z.string() }).optional(),
	cardMessages: z.array(z.string().max(500)).max(99).optional(),
	cardNames: z.array(z.string().max(60)).max(99).optional(),
	picks: z.array(z.object({ productId: z.string(), quantity: z.number().int().min(1).max(99) })).max(60).optional(),
});
const deliverySchema = z.object({
	name: z.string().trim().min(1).max(80),
	street: z.string().trim().min(1).max(120),
	suburb: z.string().trim().min(1).max(60),
	postcode: z.string().trim(),
	state: z.enum(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]).default("VIC"),
	source: z.enum(["autofill", "manual"]).default("autofill"),
});
const giftSchema = z.object({
	amount: z.number().int().min(10).max(500),
	physical: z.boolean().optional(),
	address: z.object({ street: z.string().trim().max(120), suburb: z.string().trim().max(60), state: z.enum(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]), postcode: z.string().trim().max(4) }).nullable().optional(),
	forSelf: z.boolean().optional(),
	recipientName: z.string().trim().max(60).optional(),
	recipientEmail: z.string().trim().max(120).optional(),
	message: z.string().trim().max(400).optional(),
	senderName: z.string().trim().max(60).optional(),
});
const schema = z.object({
	lines: z.array(lineSchema).max(30),
	gifts: z.array(giftSchema).max(20).optional(),
	fulfilment: z.enum(["pickup", "delivery"]).optional(),
	delivery: deliverySchema.optional(),
	deliverySlot: z.object({ date: z.string(), window: z.string() }).optional(),
	giftCode: z.string().max(40).optional(),
});

type TaxConfig =
	| { enabled: false }
	| { enabled: true; productTaxCode: string; taxBehavior: "inclusive" | "exclusive" };

function getTaxConfig(): TaxConfig | null {
	if (process.env.STRIPE_AUTOMATIC_TAX_ENABLED !== "true") return { enabled: false };

	const productTaxCode = process.env.STRIPE_PRODUCT_TAX_CODE?.trim();
	const taxBehavior = process.env.STRIPE_TAX_BEHAVIOR;
	if (!productTaxCode?.match(/^txcd_\d+$/) || (taxBehavior !== "inclusive" && taxBehavior !== "exclusive")) return null;

	return { enabled: true, productTaxCode, taxBehavior };
}

const integrationIdentifier = (() => {
	const suffix = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
	return `clubcrumbie_${suffix}`;
})();

function prettyDate(iso: string) {
	const d = new Date(`${iso}T00:00:00Z`);
	if (Number.isNaN(d.getTime())) return iso;
	const p = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-AU", { timeZone: "UTC", ...o });
	return `${p({ weekday: "long" })}, ${p({ day: "numeric" })} ${p({ month: "short" })} ${p({ year: "numeric" })}`;
}

export async function POST(req: Request) {
	const [products, pickupDates, cardOption, promo, deliveryOption, unavailableMessage] = await Promise.all([getProducts(), getPickupDates(), getCardOption(), getPromo(), getDelivery(), getUnavailableMessage()]);
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success || (parsed.data.lines.length === 0 && !parsed.data.gifts?.length)) return NextResponse.json({ error: "Your cart is invalid" }, { status: 400 });

	const { physicalFee } = await getGiftPage();
	const giftPurchases = [];
	for (const gift of parsed.data.gifts ?? []) {
		const a = gift.address;
		if (gift.physical && (!a || !manualAddressOk(a.street, a.suburb) || !/^\d{4}$/.test(a.postcode))) return NextResponse.json({ error: "Please check the address on your gift card" }, { status: 400 });
		if (!gift.forSelf && !z.string().email().safeParse(gift.recipientEmail).success) return NextResponse.json({ error: "Please check the recipient's email on your gift card" }, { status: 400 });
		giftPurchases.push({ cents: gift.amount * 100, physical: !!gift.physical, address: gift.physical && a ? `${a.street}, ${a.suburb} ${a.state} ${a.postcode}` : "", forSelf: !!gift.forSelf, recipientName: gift.recipientName ?? "", recipientEmail: gift.recipientEmail ?? "", message: gift.message ?? "", senderName: gift.senderName ?? "" });
	}

	// Price comes from settings, never from the client; a card requested after it was disabled is dropped.
	const clean = [];
	const cardMessages: string[] = [];
	const cardNames: string[] = [];
	const cardProducts: string[] = [];
	const cardProductIds = new Set<string>();
	const cardPrices: number[] = [];
	for (const line of parsed.data.lines) {
		const product = products.find((item) => item.id === line.productId);
		const variant = product?.variants.find((item) => item.id === line.variantId);
		const found = pickupDates.find((item) => item.id === line.pickupDateId);
		const postageOnly = deliveryOption.enabled && deliveryOption.mode === "postage" && (line.fulfilment ?? parsed.data.fulfilment) === "delivery";
		const pickup = found ?? (postageOnly ? { id: "", date: "", window: "", soldOut: false } as unknown as (typeof pickupDates)[number] : undefined);

		if (!product || !variant || !pickup || product.soldOut || (!postageOnly && (product.soldOutDates?.includes(pickup.id) || isDateClosed(pickup)))) {
			const error = !product || !variant || product.soldOut
        ? unavailableMessage
        : !pickup || product.soldOutDates?.includes(pickup.id) || pickup.soldOut
          ? `${product.name}: this pickup is no longer available. Please remove it and choose another pickup window.`
          : `${product.name}: orders for ${pickup.date} (${pickup.window}) have closed. Orders close 72 hours before pickup. Please remove this item and choose an available pickup window.`;
      return NextResponse.json({ error }, { status: 409 });
		}

		let contents: { name: string; quantity: number }[] | undefined;
		let picksLabel = "";
		if (product.customBox) {
			const picks = line.picks ?? [];
			const total = picks.reduce((sum, p) => sum + p.quantity, 0);
			const merged = new Map<string, number>();
			let invalid = total !== variant.quantity || new Set(picks.map((p) => p.productId)).size !== picks.length;
			const names: string[] = [];
			for (const pick of picks) {
				const recipeOnly = pick.productId.startsWith("recipe:");
				const flavour = recipeOnly ? undefined : products.find((item) => item.id === pick.productId);
				const recipe = recipeOnly ? (await listRecipes()).find((item) => item.id === pick.productId.slice(7)) : undefined;
				const listed = product.customBox.flavourIds.includes(pick.productId);
				const blocked = !listed || (!flavour && !recipe) || (!!flavour && product.customBox.soldOut !== "allow" && (flavour.soldOut || (!postageOnly && flavour.soldOutDates?.includes(pickup.id))));
				if (blocked) { invalid = true; break; }
				const label = flavour?.name ?? recipe!.name;
				const recipeName = flavour?.recipes?.[0]?.name || label;
				merged.set(recipeName, (merged.get(recipeName) ?? 0) + pick.quantity);
				names.push(`${pick.quantity} × ${label}`);
			}
			if (invalid) return NextResponse.json({ error: `${product.name}: please choose exactly ${variant.quantity} available flavours` }, { status: 409 });
			contents = [...merged].map(([name, quantity]) => ({ name, quantity }));
			picksLabel = names.join(", ");
		}

		let freeCards = 0;
		if (cardOption.enabled) {
			const lineMessages = (line.cardMessages ?? []).slice(0, line.quantity);
			for (const [index, message] of lineMessages.entries()) {
				const name = (line.cardNames?.[index] ?? "").trim().slice(0, cardOption.nameMaxLength);
				if (!name) {
					return NextResponse.json({ error: `${product.name}: please add a name for each Club Crumbie Card` }, { status: 400 });
				}
				cardNames.push(name);
				cardMessages.push(message.trim().slice(0, cardOption.messageMaxLength));
				cardProductIds.add(product.id);
				const cardPrice = promo && promo.productId === product.id ? promo.cardPrice : cardOption.price;
				if (cardPrice <= 0) freeCards++;
				cardPrices.push(cardPrice);
				cardProducts.push(`${product.name} — ${variant.label}`);
			}
		}

		clean.push({
			productId: product.id,
			productName: product.name,
			variantId: variant.id,
			variantLabel: variant.label,
			...(contents ? { contents, boxSize: variant.quantity, picksLabel } : {}),
			unitPrice: variant.price,
			quantity: line.quantity,
			pickupDateId: pickup.id,
			pickupDate: pickup.date,
			pickupWindow: pickup.window,
			fulfilment: (line.fulfilment ?? parsed.data.fulfilment) === "delivery" && deliveryOption.enabled ? ("delivery" as const) : ("pickup" as const),
			deliverySlot: line.deliverySlot ?? parsed.data.deliverySlot,
			freeCards,
		});
	}

	// Each line's cards are capped at its own box count, so a stale cart can't buy more cards than boxes.
	const card = cardMessages.length > 0 ? { label: promo?.cardLabel && cardProductIds.size === 1 && cardProductIds.has(promo.productId) ? promo.cardLabel : cardOption.label, price: Math.round((cardPrices.reduce((sum, price) => sum + price, 0) / cardMessages.length) * 100) / 100, quantity: cardMessages.length, names: cardNames, messages: cardMessages, products: cardProducts } : null;

	// Each line is either pickup or delivery; delivery lines are validated server-side and need an address.
	const deliveryLines = clean.filter((line) => line.fulfilment === "delivery");
	const hasPickup = clean.some((line) => line.fulfilment === "pickup");
	const fulfilment = deliveryLines.length > 0 ? "delivery" : "pickup";
	let delivery: { name: string; street: string; suburb: string; postcode: string; state: string; source: "autofill" | "manual" } | null = null;
	let deliveryFee = 0;
	let deliverySlot: { date: string; window: string } | null = null;
	const openSlots = deliveryOption.slots.filter((slot) => !isDateClosed(slot));
	const lineSlots = new Map<(typeof clean)[number], { date: string; window: string } | null>();
	if (deliveryLines.length > 0) {
		if (!parsed.data.delivery) return NextResponse.json({ error: "Please enter your delivery address" }, { status: 400 });
		delivery = parsed.data.delivery;
		if (!postcodeAllowed(delivery.postcode, deliveryOption.postcodes)) {
			return NextResponse.json({ error: "Sorry, we don't deliver to that postcode. Choose pickup or try another address." }, { status: 400 });
		}
		const manual = delivery.source === "manual";
		if (manual ? !manualAddressOk(delivery.street, delivery.suburb) : !addressShapeOk(delivery.street, delivery.suburb) || !(await addressExists(delivery.street, delivery.suburb, delivery.postcode, delivery.state))) {
			return NextResponse.json({ error: deliveryOption.addressErrorMessage, field: "street" }, { status: 400 });
		}
		const deliverySubtotal = deliveryLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) + cardPrices.reduce((sum, price) => sum + price, 0);
		deliveryFee = deliveryFeeFor(deliveryOption, deliverySubtotal);
		for (const line of deliveryLines) {
			const requested = line.deliverySlot;
			const chosen = deliveryOption.mode === "postage" ? undefined : requested ? openSlots.find((slot) => slot.date === requested.date && slot.window === requested.window) : openSlots[0];
			if (requested && !chosen && deliveryOption.mode !== "postage") return NextResponse.json({ error: "That delivery window is no longer available. Please choose another." }, { status: 400 });
			lineSlots.set(line, chosen ? { date: chosen.date, window: chosen.window } : null);
		}
		deliverySlot = lineSlots.get(deliveryLines[0]) ?? null;
	}
	for (const line of clean) {
		line.deliverySlot = lineSlots.get(line) ?? undefined;
	}

	if (!process.env.STRIPE_SECRET_KEY) {
		return NextResponse.json({ error: "Online checkout is temporarily unavailable. Please try again later." }, { status: 503 });
	}
	const tax = getTaxConfig();
	if (!tax) {
		return NextResponse.json({ error: "Online checkout tax settings are incomplete" }, { status: 503 });
	}

	const pendingId = crypto.randomUUID();
	const giftCard = parsed.data.giftCode?.trim() ? await usableGiftCard(parsed.data.giftCode) : null;
	if (parsed.data.giftCode?.trim() && !giftCard) return NextResponse.json({ error: await getGiftInvalidMessage() }, { status: 400 });
	try {
		const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
		const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = clean.map((line) => ({
			quantity: line.quantity,
			price_data: {
				currency: "aud",
				unit_amount: Math.round(line.unitPrice * 100),
				tax_behavior: tax.enabled ? tax.taxBehavior : undefined,
				product_data: {
					name: `${line.productName} — ${line.variantLabel}${"picksLabel" in line && line.picksLabel ? ` (${line.picksLabel})` : ""}`.slice(0, 250),
					description: [line.fulfilment === "delivery" ? (line.deliverySlot ? `Delivery ${prettyDate(line.deliverySlot.date)}, ${line.deliverySlot.window}` : "") : `Pickup ${prettyDate(line.pickupDate)}, ${line.pickupWindow}`, line.freeCards > 0 ? (line.freeCards === 1 ? "Includes Free Club Crumbie Card" : `Includes ${line.freeCards} Free Club Crumbie Cards`) : ""].filter(Boolean).join(" · ") || undefined,
					tax_code: tax.enabled ? tax.productTaxCode : undefined,
				},
			},
		}));
		if (card) {
			const byPrice = new Map<number, number>();
			for (const price of cardPrices) if (price > 0) byPrice.set(price, (byPrice.get(price) ?? 0) + 1);
			for (const [price, quantity] of byPrice) {
				lineItems.push({
					quantity,
					price_data: {
						currency: "aud",
						unit_amount: Math.round(price * 100),
						tax_behavior: tax.enabled ? tax.taxBehavior : undefined,
						product_data: { name: card.label, tax_code: tax.enabled ? tax.productTaxCode : undefined },
					},
				});
			}
		}
		if (delivery && deliveryFee > 0) {
			lineItems.unshift({
				quantity: 1,
				price_data: {
					currency: "aud",
					unit_amount: Math.round(deliveryFee * 100),
					tax_behavior: tax.enabled ? tax.taxBehavior : undefined,
					product_data: { name: deliveryOption.noun, ...(delivery ? { description: `${delivery.name}, ${delivery.street}, ${delivery.suburb} ${delivery.state} ${delivery.postcode}` } : {}), tax_code: tax.enabled ? tax.productTaxCode : undefined },
				},
			});
		}
		if (hasPickup && deliveryOption.pickupFee > 0) {
			lineItems.push({
				quantity: 1,
				price_data: {
					currency: "aud",
					unit_amount: Math.round(deliveryOption.pickupFee * 100),
					tax_behavior: tax.enabled ? tax.taxBehavior : undefined,
					product_data: { name: "Pickup", tax_code: tax.enabled ? tax.productTaxCode : undefined },
				},
			});
		}
		// A gift card becomes a one-off Stripe discount capped at the order total; the balance is spent once payment completes.
		const orderCents = lineItems.reduce((sum, item) => sum + (item.price_data?.unit_amount ?? 0) * (item.quantity ?? 1), 0);
		const giftCents = giftCard ? Math.min(giftCard.balanceCents, orderCents) : 0;
		await setRecord("pending-checkout", pendingId, { id: pendingId, lines: clean, gifts: giftPurchases, card, fulfilment, delivery, deliveryFee, deliverySlot, giftCard: giftCard ? { id: giftCard.id, code: giftCard.code, cents: giftCents } : null, createdAt: new Date().toISOString() });
		// Applied by lowering line prices, so no Stripe coupon (and no extra key permission) is needed.
		let giftLeft = giftCents;
		const discounted: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
		for (const item of lineItems) {
			const unit = item.price_data?.unit_amount ?? 0;
			const qty = item.quantity ?? 1;
			if (giftLeft <= 0 || unit <= 0 || !item.price_data) { discounted.push(item); continue; }
			const total = unit * qty;
			if (giftLeft >= total) { discounted.push({ ...item, price_data: { ...item.price_data, unit_amount: 0 } }); giftLeft -= total; continue; }
			const free = Math.floor(giftLeft / unit);
			const rem = giftLeft - free * unit;
			if (free > 0) discounted.push({ ...item, quantity: free, price_data: { ...item.price_data, unit_amount: 0 } });
			if (rem > 0) discounted.push({ ...item, quantity: 1, price_data: { ...item.price_data, unit_amount: unit - rem } });
			if (qty - free - (rem > 0 ? 1 : 0) > 0) discounted.push({ ...item, quantity: qty - free - (rem > 0 ? 1 : 0) });
			giftLeft = 0;
		}
		// Gift cards are added after the discount so a gift code never pays for another gift card.
		for (const gift of giftPurchases) {
			discounted.push({ quantity: 1, price_data: { currency: "aud", unit_amount: gift.cents, product_data: { name: `Club Crumbie gift card — $${gift.cents / 100}` } } });
			if (gift.physical) discounted.push({ quantity: 1, price_data: { currency: "aud", unit_amount: Math.round(physicalFee * 100), product_data: { name: "Physical gift card" } } });
		}
		// Return to the origin the customer is on; the cart lives in that origin's localStorage.
		const origin = new URL(req.url).origin;
		const session = await stripe.checkout.sessions.create({
			mode: "payment",
			currency: "aud",
			integration_identifier: integrationIdentifier,
			automatic_tax: { enabled: tax.enabled },
			line_items: discounted,
			allow_promotion_codes: !giftCard,
			customer_creation: "always",
			phone_number_collection: { enabled: true },
			success_url: `${origin}/order-success?session_id={CHECKOUT_SESSION_ID}${clean.length === 0 ? "&gift=1" : ""}`,
			cancel_url: `${origin}/cart`,
			metadata: { pendingId },
			payment_intent_data: {
				metadata: { pendingId },
				...(delivery ? { shipping: { name: delivery.name, address: { line1: delivery.street, city: delivery.suburb, state: delivery.state, postal_code: delivery.postcode, country: "AU" } } } : {}),
			},
		}, { idempotencyKey: pendingId });

		if (!session.url) throw new Error("Stripe Checkout URL missing");
		return NextResponse.json({ url: session.url });
	} catch {
		return NextResponse.json({ error: "Online checkout is temporarily unavailable. Please try again later." }, { status: 503 });
	}
}
