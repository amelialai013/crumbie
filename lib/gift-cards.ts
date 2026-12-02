import "server-only";
import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";

export type GiftCard = { id: string; code: string; initialCents: number; balanceCents: number; note: string; disabled: boolean; createdAt: string; usedAt?: string; promoId?: string };

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const normaliseGiftCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function formatGiftCode(value: string) {
	const clean = normaliseGiftCode(value);
	return clean.match(/.{1,4}/g)?.join("-") ?? clean;
}

function generateCode() {
	const part = () => Array.from(randomBytes(4), (byte) => alphabet[byte % alphabet.length]).join("");
	return `GIFT${part()}${part()}${part()}`;
}

export async function listGiftCards() {
	const cards = await listRecords<GiftCard>("gift-card");
	return cards.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getGiftCard(code: string) {
	const id = normaliseGiftCode(code);
	return id ? getRecord<GiftCard>("gift-card", id) : null;
}

// Each gift card is a Stripe promotion code worth its remaining balance, so customers enter it in Stripe Checkout's "Add promotion code" box.
const stripeClient = () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null);

async function deactivatePromo(promoId?: string) {
	const stripe = stripeClient();
	if (!stripe || !promoId) return;
	await stripe.promotionCodes.update(promoId, { active: false }).catch(() => null);
}

async function activatePromo(card: GiftCard) {
	const stripe = stripeClient();
	if (!stripe || card.disabled || card.balanceCents <= 0) return undefined;
	const coupon = await stripe.coupons.create({ amount_off: card.balanceCents, currency: "aud", duration: "once", max_redemptions: 1, name: "Gift card" });
	const promo = await stripe.promotionCodes.create({ promotion: { type: "coupon", coupon: coupon.id }, code: card.code, max_redemptions: 1 });
	return promo.id;
}

export async function createGiftCard(input: { cents: number; code?: string; note?: string }) {
	const id = normaliseGiftCode(input.code || "") || generateCode();
	if (await getRecord("gift-card", id)) throw new Error("That code already exists");
	const card: GiftCard = { id, code: formatGiftCode(id), initialCents: input.cents, balanceCents: input.cents, note: (input.note ?? "").trim().slice(0, 5000), disabled: false, createdAt: new Date().toISOString() };
	card.promoId = await activatePromo(card);
	await saveRecord("gift-card", card);
	return card;
}

export async function updateGiftCard(id: string, patch: Partial<Pick<GiftCard, "disabled" | "note" | "balanceCents">>) {
	const card = await getRecord<GiftCard>("gift-card", id);
	if (!card) return null;
	const next = { ...card, ...patch };
	await deactivatePromo(card.promoId);
	next.promoId = await activatePromo(next);
	await setRecord("gift-card", id, next);
	return next;
}

export async function removeGiftCard(id: string) {
	const card = await getRecord<GiftCard>("gift-card", id);
	await deactivatePromo(card?.promoId);
	await deleteRecord("gift-card", id);
}

export async function spendGiftCard(code: string, cents: number) {
	const card = await getGiftCard(code);
	if (!card || cents <= 0) return;
	const next: GiftCard = { ...card, balanceCents: Math.max(0, card.balanceCents - cents), usedAt: new Date().toISOString() };
	await deactivatePromo(card.promoId);
	next.promoId = await activatePromo(next);
	await setRecord("gift-card", card.id, next);
	return next;
}
