import "server-only";
import { randomInt } from "node:crypto";
import Stripe from "stripe";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";

export type Discount = {
	id: string;
	code: string;
	kind: "percent" | "amount";
	value: number;
	description: string;
	active: boolean;
	createdAt: string;
	couponId?: string;
	promoId?: string;
};

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const normaliseDiscountCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

const generateCode = () => `SAVE${Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;

// Codes are redeemed through Stripe Checkout, so every discount is mirrored as a Stripe coupon and promotion code.
function stripeClient() {
	const key = process.env.STRIPE_SECRET_KEY?.trim();
	if (!key) throw new Error("Stripe isn't configured, so discount codes can't be created");
	return new Stripe(key);
}

async function createInStripe(stripe: Stripe, discount: Pick<Discount, "code" | "kind" | "value" | "description" | "active">) {
	const coupon = await stripe.coupons.create({
		...(discount.kind === "percent" ? { percent_off: discount.value } : { amount_off: Math.round(discount.value * 100), currency: "aud" }),
		duration: "once",
		name: (discount.description || discount.code).slice(0, 40),
	});
	try {
		const promo = await stripe.promotionCodes.create({ promotion: { type: "coupon", coupon: coupon.id }, code: discount.code, active: discount.active });
		return { couponId: coupon.id, promoId: promo.id };
	} catch (error) {
		await stripe.coupons.del(coupon.id).catch(() => null);
		throw error;
	}
}

const stripeMessage = (error: unknown) => (error instanceof Stripe.errors.StripeError ? error.message : error instanceof Error ? error.message : "Stripe request failed");

export async function listDiscounts() {
	const discounts = (await listRecords<Discount>("discount")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	const redeemed = new Map<string, number>();
	try {
		const stripe = stripeClient();
		for await (const promo of stripe.promotionCodes.list({ limit: 100 })) redeemed.set(promo.id, promo.times_redeemed);
	} catch {}
	return discounts.map((discount) => ({ ...discount, redeemed: discount.promoId ? redeemed.get(discount.promoId) ?? 0 : 0 }));
}

export async function createDiscount(input: { code?: string; kind: "percent" | "amount"; value: number; description: string }) {
	let id = normaliseDiscountCode(input.code || "");
	if (!id) {
		id = generateCode();
		for (let i = 0; i < 50 && (await getRecord("discount", id)); i++) id = generateCode();
	}
	if (await getRecord("discount", id)) throw new Error("That code already exists");
	const stripe = stripeClient();
	let ids;
	try {
		ids = await createInStripe(stripe, { code: id, kind: input.kind, value: input.value, description: input.description, active: true });
	} catch (error) {
		throw new Error(stripeMessage(error));
	}
	const discount: Discount = { id, code: id, kind: input.kind, value: input.value, description: input.description, active: true, createdAt: new Date().toISOString(), ...ids };
	await saveRecord("discount", discount);
	return discount;
}

export async function updateDiscount(id: string, patch: { kind?: "percent" | "amount"; value?: number; description?: string; active?: boolean }) {
	const current = await getRecord<Discount>("discount", id);
	if (!current) return null;
	const stripe = stripeClient();
	const next: Discount = { ...current, ...patch };
	try {
		const valueChanged = next.kind !== current.kind || next.value !== current.value;
		if (valueChanged) {
			// Stripe can't change a coupon's amount, so the old pair is retired and replaced under the same code.
			if (current.promoId) await stripe.promotionCodes.update(current.promoId, { active: false });
			const ids = await createInStripe(stripe, next);
			if (current.couponId) await stripe.coupons.del(current.couponId).catch(() => null);
			Object.assign(next, ids);
		} else {
			if (next.description !== current.description && current.couponId) await stripe.coupons.update(current.couponId, { name: (next.description || next.code).slice(0, 40) });
			if (next.active !== current.active && current.promoId) await stripe.promotionCodes.update(current.promoId, { active: next.active });
		}
	} catch (error) {
		throw new Error(stripeMessage(error));
	}
	await setRecord("discount", id, next);
	return next;
}

export async function removeDiscount(id: string) {
	const current = await getRecord<Discount>("discount", id);
	if (!current) return;
	try {
		const stripe = stripeClient();
		if (current.promoId) await stripe.promotionCodes.update(current.promoId, { active: false });
		if (current.couponId) await stripe.coupons.del(current.couponId).catch(() => null);
	} catch (error) {
		throw new Error(stripeMessage(error));
	}
	await deleteRecord("discount", id);
}
