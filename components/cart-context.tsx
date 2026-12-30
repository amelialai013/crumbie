"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

export type CartLine = {
	key: string;
	productId: string;
	productSlug: string;
	productName: string;
	image: string;
	variantId: string;
	variantLabel: string;
	unitPrice: number;
	quantity: number;
	pickupDateId: string;
	pickupDate: string;
	pickupWindow: string;
	fulfilment?: "pickup" | "delivery";
	deliverySlot?: { date: string; window: string };
	cardMessages?: string[];
	cardNames?: string[];
	picks?: { productId: string; name: string; quantity: number }[];
};

export type GiftLine = {
	key: string;
	amount: number;
	physical: boolean;
	fee: number;
	forSelf: boolean;
	recipientName: string;
	recipientEmail: string;
	address: { street: string; suburb: string; state: string; postcode: string } | null;
	message: string;
	senderName: string;
};

export const giftLineTotal = (gift: GiftLine) => gift.amount + (gift.physical ? gift.fee : 0);

export type CardChoice = number | "all";

export function cardCountFor(card: CardChoice, boxes: number) {
	return card === "all" ? boxes : Math.min(boxes, Math.max(0, Math.floor(card)));
}

type CartValue = {
	lines: CartLine[];
	gifts: GiftLine[];
	addGift: (gift: Omit<GiftLine, "key">) => void;
	removeGift: (key: string) => void;
	count: number;
	total: number;
	ready: boolean;
	setLineCard: (key: string, messages: string[], names?: string[]) => void;
	add: (line: Omit<CartLine, "key">) => void;
	remove: (key: string) => void;
	setQuantity: (key: string, quantity: number) => void;
	clear: () => void;
};

const CartContext = createContext<CartValue | null>(null);

function isCartLine(value: unknown): value is CartLine {
	if (!value || typeof value !== "object") return false;
	const line = value as Partial<CartLine>;
	return (
		typeof line.key === "string" &&
		typeof line.productId === "string" &&
		typeof line.productSlug === "string" &&
		typeof line.productName === "string" &&
		typeof line.image === "string" &&
		typeof line.variantId === "string" &&
		typeof line.variantLabel === "string" &&
		Number.isFinite(line.unitPrice) &&
		Number.isFinite(line.quantity) &&
		typeof line.pickupDateId === "string" &&
		typeof line.pickupDate === "string" &&
		typeof line.pickupWindow === "string"
	);
}

function lineKey(line: Omit<CartLine, "key">) {
	const picks = line.picks?.length ? `:p:${[...line.picks].sort((a, b) => a.productId.localeCompare(b.productId)).map((p) => `${p.productId}x${p.quantity}`).join(",")}` : "";
	return `${baseLineKey(line)}${picks}`;
}

function baseLineKey(line: Omit<CartLine, "key">) {
	if (line.fulfilment === "delivery") return `${line.variantId}:d:${line.deliverySlot ? `${line.pickupDateId}:${line.deliverySlot.date}|${line.deliverySlot.window}` : "post"}`;
	return `${line.variantId}:${line.pickupDateId}`;
}

function mergeLines(lines: CartLine[]) {
	const merged: CartLine[] = [];
	for (const line of lines) {
		const key = lineKey(line);
		const found = merged.find((item) => item.key === key);
		if (!found) {
			merged.push({ ...line, key });
			continue;
		}
		const quantity = Math.min(99, found.quantity + line.quantity);
		found.quantity = quantity;
		found.cardMessages = [...(found.cardMessages ?? []), ...(line.cardMessages ?? [])].slice(0, quantity);
		found.cardNames = [...(found.cardNames ?? []), ...(line.cardNames ?? [])].slice(0, quantity);
	}
	return merged;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
	const [lines, setLines] = useState<CartLine[]>([]);
	const [gifts, setGifts] = useState<GiftLine[]>([]);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		queueMicrotask(() => {
			try {
				const stored: unknown = JSON.parse(localStorage.getItem("crumbie-cart") || "[]");
				setLines(
					Array.isArray(stored)
						? mergeLines(stored.filter(isCartLine).map((line) => ({
								...line,
								picks: Array.isArray(line.picks)
									? line.picks.filter((p) => p && typeof p.productId === "string" && typeof p.name === "string" && Number.isFinite(p.quantity) && p.quantity > 0)
									: undefined,
								fulfilment: line.fulfilment === "delivery" ? "delivery" : "pickup",
								cardMessages: Array.isArray(line.cardMessages)
									? line.cardMessages.filter((m): m is string => typeof m === "string").slice(0, line.quantity)
									: undefined,
								cardNames: Array.isArray(line.cardNames)
									? line.cardNames.filter((n): n is string => typeof n === "string").slice(0, line.quantity)
									: undefined,
							})))
						: [],
				);
				const storedGifts: unknown = JSON.parse(localStorage.getItem("crumbie-cart-gifts") || "[]");
				setGifts(
					Array.isArray(storedGifts)
						? storedGifts.filter((item): item is GiftLine => !!item && typeof item === "object" && typeof (item as GiftLine).key === "string" && Number.isFinite((item as GiftLine).amount))
						: [],
				);
				localStorage.removeItem("crumbie-cart-card");
				localStorage.removeItem("crumbie-cart-card-messages");
			} catch {
				setLines([]);
			}
			setReady(true);
		});
	}, []);

	useEffect(() => {
		if (!ready) return;
		localStorage.setItem("crumbie-cart", JSON.stringify(lines));
		localStorage.setItem("crumbie-cart-gifts", JSON.stringify(gifts));
	}, [lines, gifts, ready]);

	const value = useMemo<CartValue>(
		() => ({
			lines,
			gifts,
			addGift: (gift) => setGifts((current) => [...current, { ...gift, key: crypto.randomUUID() }].slice(0, 20)),
			removeGift: (key) => setGifts((current) => current.filter((gift) => gift.key !== key)),
			count: lines.reduce((total, line) => total + line.quantity, 0) + gifts.length,
			total: lines.reduce((total, line) => total + line.quantity * line.unitPrice, 0) + gifts.reduce((total, gift) => total + giftLineTotal(gift), 0),
			ready,
			setLineCard: (key, messages, names = []) =>
				setLines((current) =>
					current.map((line) => (line.key === key ? { ...line, cardMessages: messages.slice(0, line.quantity), cardNames: names.slice(0, line.quantity) } : line)),
				),
			add: (line) =>
				setLines((current) => {
					const key = lineKey(line);
					const found = current.find((item) => item.key === key);
					return found
						? current.map((item) =>
								item.key === key
									? {
											...item,
											fulfilment: line.fulfilment ?? item.fulfilment,
											quantity: Math.min(99, item.quantity + line.quantity),
											cardMessages: [...(item.cardMessages ?? []), ...(line.cardMessages ?? [])].slice(0, Math.min(99, item.quantity + line.quantity)),
											cardNames: [...(item.cardNames ?? []), ...(line.cardNames ?? [])].slice(0, Math.min(99, item.quantity + line.quantity)),
										}
									: item,
							)
						: [...current, { ...line, key }];
				}),
			remove: (key) => setLines((current) => current.filter((line) => line.key !== key)),
			setQuantity: (key, quantity) =>
				setLines((current) =>
					current.map((line) =>
						line.key === key
							? (() => {
									const next = Number.isFinite(quantity) ? Math.min(99, Math.max(1, Math.floor(quantity))) : 1;
									return { ...line, quantity: next, cardMessages: line.cardMessages?.slice(0, next), cardNames: line.cardNames?.slice(0, next) };
								})()
							: line,
					),
				),
			clear: () => {
				setLines([]);
				setGifts([]);
			},
		}),
		[lines, gifts, ready],
	);

	return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
	const value = useContext(CartContext);
	if (!value) throw new Error("CartProvider missing");
	return value;
}
