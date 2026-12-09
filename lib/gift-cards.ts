import "server-only";
import { randomInt } from "node:crypto";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";

export type GiftCard = { id: string; code: string; initialCents: number; balanceCents: number; note: string; disabled: boolean; createdAt: string; usedAt?: string; purchase?: GiftPurchaseDetails };

export type GiftPurchaseDetails = { buyerName?: string; buyerEmail?: string; forSelf?: boolean; recipientName?: string; recipientEmail?: string; senderName?: string; message?: string; physical?: boolean; address?: string; paymentId?: string; emails?: Array<{ to: string; kind: "recipient" | "buyer"; sentAt: string; ok: boolean; error?: string }> };

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const normaliseGiftCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function formatGiftCode(value: string) {
	const clean = normaliseGiftCode(value);
	const prefix = clean.startsWith("CRUMBIE") ? "CRUMBIE" : clean.startsWith("CC") ? "CC" : "";
	const rest = clean.slice(prefix.length).match(/.{1,4}/g)?.join("-") ?? "";
	return prefix ? [prefix, rest].filter(Boolean).join("-") : rest;
}

const generateCode = () => `CC${Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;

export async function listGiftCards() {
	const cards = await listRecords<GiftCard>("gift-card");
	return cards.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getGiftCard(code: string) {
	const id = normaliseGiftCode(code);
	return id ? getRecord<GiftCard>("gift-card", id) : null;
}

export async function createGiftCard(input: { cents: number; code?: string; note?: string; purchase?: GiftPurchaseDetails }) {
	let id = normaliseGiftCode(input.code || "");
	if (!id) {
		id = generateCode();
		for (let i = 0; i < 50 && (await getRecord("gift-card", id)); i++) id = generateCode();
	}
	if (await getRecord("gift-card", id)) throw new Error("That code already exists");
	const card: GiftCard = { id, code: formatGiftCode(id), initialCents: input.cents, balanceCents: input.cents, note: (input.note ?? "").trim().slice(0, 5000), disabled: false, createdAt: new Date().toISOString(), ...(input.purchase ? { purchase: input.purchase } : {}) };
	await saveRecord("gift-card", card);
	return card;
}

export async function updateGiftCard(id: string, patch: Partial<Pick<GiftCard, "disabled" | "note" | "balanceCents" | "initialCents" | "purchase">>) {
	const card = await getRecord<GiftCard>("gift-card", id);
	if (!card) return null;
	const next = { ...card, ...patch };
	await setRecord("gift-card", id, next);
	return next;
}

export const removeGiftCard = (id: string) => deleteRecord("gift-card", id);

// Spendable balance for a code, or null when it can't be used.
export async function usableGiftCard(code: string) {
	const card = await getGiftCard(code);
	return card && !card.disabled && card.balanceCents > 0 ? card : null;
}

export async function spendGiftCard(code: string, cents: number) {
	const card = await getGiftCard(code);
	if (!card || cents <= 0) return;
	await setRecord("gift-card", card.id, { ...card, balanceCents: Math.max(0, card.balanceCents - cents), usedAt: new Date().toISOString() });
}
