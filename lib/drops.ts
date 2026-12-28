import "server-only";
import { randomUUID } from "node:crypto";
import { deleteRecord, getRecord, listRecords, saveRecord, setRecord } from "@/lib/store";
import { getProducts } from "@/lib/catalog-store";
import type { Product } from "@/lib/catalog";
import { squareConfigured, squareSales, type Receipt } from "@/lib/finance";

export type Ingredient = { ingredientId?: string; name: string; unit?: "g" | "each"; grams: number; costPerKg: number | null; batchGrams?: number };
export type Stock = { id: string; name: string; supplier: string; brand?: string; unit?: "g" | "each"; packSize: number; packPrice: number; notes: string };
export const stockCostPerKg = (s: Pick<Stock, "packSize" | "packPrice">) => (s.packSize > 0 ? Math.round((s.packPrice / s.packSize) * 1000 * 100) / 100 : null);
export type Recipe = { id: string; name: string; makes?: number; measureBy?: "quantity" | "grams"; gramsEach?: number; ingredients: Ingredient[] };
export type Insights = {
	cookies: number;
	byFlavour: { name: string; count: number }[];
	spend: { category: string; amount: number }[];
	costPerCookie: number | null;
	avgPrice: number | null;
	ingredients: { name: string; kg: number; unit?: "g" | "each"; cost: number | null }[];
	missingRecipes: string[];
	squareItems: { key: string; name: string; variation: string; quantity: number; recipes: { recipeId: string; name: string; quantity: number }[]; auto: boolean }[];
};
export type SquareLink = { id: string; name: string; variation: string; recipes: { recipeId: string; quantity: number }[] };
export const squareKey = (name: string, variation: string) => `${name.trim().toLowerCase()}|${variation.trim().toLowerCase()}`;
export type Drop = { id: string; name: string; orderIds: string[]; receiptIds: string[]; createdAt: string };
type OrderRow = { id?: string; createdAt?: string; paidAt?: string | null; amountTotal?: number | null; customer?: { name?: string }; manual?: boolean; lines?: { productId?: string; variantId?: string; productName?: string; variantLabel?: string; quantity?: number; contents?: { name: string; quantity: number }[] }[]; card?: unknown };

const round = (n: number) => Math.round(n * 100) / 100;

export async function dropData() {
	const [drops, orders, receipts, recipes, products, squareLinks] = await Promise.all([listRecords<Drop>("drop"), listRecords<OrderRow>("order"), listRecords<Receipt>("receipt"), listRecipes(), getProducts({ includeArchived: true }).catch(() => []), listRecords<SquareLink>("squarelink")]);
	const linkByKey = new Map(squareLinks.map((l) => [l.id, l]));
	const squareDays = new Map<string, Map<string, { key: string; name: string; variation: string; quantity: number }>>();
	const orderById = new Map(orders.filter((o) => o.id).map((o) => [o.id as string, o]));
	const receiptById = new Map(receipts.map((r) => [r.id, r]));
	const recipeByName = new Map(recipes.map((r) => [r.name.toLowerCase(), r]));
	const cookiesIn = (name: string, label: string, boxes: number) => {
		const variant = products.find((p) => p.name.toLowerCase() === name.toLowerCase())?.variants.find((v) => v.label === label);
		return boxes * (variant?.quantity ?? Number(label.match(/\d+/)?.[0] ?? 1));
	};
	const squareOptions = squareConfigured()
		? await squareSales(new Date(Date.now() - 400 * 864e5).toISOString(), true)
				.then((sales) => {
					const days = new Map<string, { count: number; amount: number }>();
					for (const q of sales) {
						const day = q.at ? new Date(q.at).toLocaleDateString("en-CA", { timeZone: "Australia/Melbourne" }) : q.date;
						const cur = days.get(day) ?? { count: 0, amount: 0 };
						days.set(day, { count: cur.count + 1, amount: cur.amount + q.amount });
						const items = squareDays.get(day) ?? new Map();
						for (const it of q.items ?? []) {
							const variation = /^regular$/i.test(it.variation) ? "" : it.variation;
							const key = squareKey(it.name, variation);
							const prev = items.get(key);
							items.set(key, { key, name: it.name, variation, quantity: (prev?.quantity ?? 0) + it.quantity });
						}
						squareDays.set(day, items);
					}
					return [...days].map(([day, d]) => {
						const items = [...(squareDays.get(day)?.values() ?? [])].sort((a, b) => b.quantity - a.quantity);
						const summary = items.map((it) => `${it.quantity} × ${[it.name, it.variation].filter(Boolean).join(" ")}`).join(", ");
						return { id: `square:${day}`, date: day, who: "Square sales", description: summary || `Market · ${d.count} ${d.count === 1 ? "sale" : "sales"}`, amount: round(d.amount) };
					});
				})
				.catch(() => [])
		: [];
	const orderOptions = orders
		.filter((o) => o.id)
		.map((o) => ({ id: o.id as string, date: (o.paidAt ?? o.createdAt ?? "").slice(0, 10), who: o.customer?.name ?? "", description: [...(o.lines ?? []).map((l) => `${l.quantity ?? 1}× ${[l.productName, l.variantLabel].filter(Boolean).join(" ")}`), ...(o.card ? ["Club Crumbie Card"] : [])].join(", "), amount: round((o.amountTotal ?? 0) / 100) }))
		.concat(squareOptions)
		.sort((a, b) => b.date.localeCompare(a.date));
	const receiptOptions = receipts
		.filter((r) => r.status === "approved" && r.total !== null)
		.map((r) => ({ id: r.id, date: r.date ?? "", supplier: r.supplier || r.name, description: r.description ?? "", amount: r.total as number }))
		.sort((a, b) => b.date.localeCompare(a.date));
	const orderMap = new Map(orderOptions.map((o) => [o.id, o]));
	const receiptMap = new Map(receiptOptions.map((r) => [r.id, r]));
	const rows = drops
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.map((d) => {
			const revenue = round(d.orderIds.reduce((s, id) => s + (orderMap.get(id)?.amount ?? 0), 0));
			const costs = round(d.receiptIds.reduce((s, id) => s + (receiptMap.get(id)?.amount ?? 0), 0));
			const flavours = new Map<string, number>();
			let itemRevenue = 0;
			const squareItems = new Map<string, { key: string; name: string; variation: string; quantity: number }>();
			for (const id of d.orderIds) {
				if (id.startsWith("square:")) {
					const day = squareDays.get(id.slice(7));
					if (day) itemRevenue += orderMap.get(id)?.amount ?? 0;
					for (const it of day?.values() ?? []) {
						const prev = squareItems.get(it.key);
						squareItems.set(it.key, { ...it, quantity: (prev?.quantity ?? 0) + it.quantity });
					}
					continue;
				}
				const o = orderById.get(id);
				if (!o) continue;
				const lines = o.lines ?? [];
				if (lines.length) itemRevenue += orderMap.get(id)?.amount ?? 0;
				for (const l of lines) {
					if (l.contents?.length) {
						for (const c of l.contents) flavours.set(c.name, (flavours.get(c.name) ?? 0) + c.quantity * (l.quantity ?? 1));
						continue;
					}
					const n = l.productName ?? "Products";
					const product = products.find((p) => p.id === l.productId) ?? products.find((p) => p.name.toLowerCase() === n.toLowerCase());
					const variant = product?.variants.find((v) => v.id === l.variantId) ?? product?.variants.find((v) => v.label === (l.variantLabel ?? ""));
					const linked = variant?.recipes?.length ? variant.recipes : product?.recipes?.length === 1 ? [{ ...product.recipes[0], quantity: variant?.quantity ?? 1 }] : undefined;
					if (linked?.length) {
						for (const r of linked) flavours.set(r.name, (flavours.get(r.name) ?? 0) + r.quantity * (l.quantity ?? 1));
						continue;
					}
					const shown = product?.name ?? n;
					flavours.set(shown, (flavours.get(shown) ?? 0) + cookiesIn(shown, l.variantLabel ?? "", l.quantity ?? 1));
				}
			}
			const squareRows = [...squareItems.values()].sort((a, b) => b.quantity - a.quantity).map((it) => {
				const link = linkByKey.get(it.key);
				const linked = (link?.recipes ?? []).map((r) => ({ recipeId: r.recipeId, name: recipes.find((x) => x.id === r.recipeId)?.name ?? "", quantity: r.quantity })).filter((r) => r.name);
				const auto = !linked.length ? recipeByName.get(it.name.toLowerCase()) : undefined;
				const used = linked.length ? linked : auto ? [{ recipeId: auto.id, name: auto.name, quantity: 1 }] : [];
				for (const r of used) flavours.set(r.name, (flavours.get(r.name) ?? 0) + r.quantity * it.quantity);
				return { ...it, recipes: used, auto: !linked.length && !!auto };
			});
			const byFlavour = [...flavours].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
			const cookies = byFlavour.reduce((t, f) => t + f.count, 0);
			const spendMap = new Map<string, number>();
			for (const id of d.receiptIds) {
				const r = receiptById.get(id);
				if (r?.total != null) spendMap.set(r.category || "Other", (spendMap.get(r.category || "Other") ?? 0) + r.total);
			}
			const spend = [...spendMap].map(([category, amount]) => ({ category, amount: round(amount) })).sort((a, b) => b.amount - a.amount);
			const totals = new Map<string, { name: string; kg: number; unit?: "g" | "each"; cost: number | null }>();
			const missingRecipes: string[] = [];
			for (const f of byFlavour) {
				const recipe = recipeByName.get(f.name.toLowerCase());
				if (!recipe?.ingredients.length) { missingRecipes.push(f.name); continue; }
				for (const ing of recipe.ingredients) {
					const kg = (ing.grams * f.count) / 1000;
					const cur = totals.get(ing.name.toLowerCase()) ?? { name: ing.name, kg: 0, unit: ing.unit, cost: null };
					cur.kg += kg;
					if (ing.costPerKg != null) cur.cost = (cur.cost ?? 0) + kg * ing.costPerKg;
					totals.set(ing.name.toLowerCase(), cur);
				}
			}
			const ingredients = [...totals.values()].map((i) => ({ name: i.name, unit: i.unit, kg: Math.round(i.kg * 1000) / 1000, cost: i.cost == null ? null : round(i.cost) })).sort((a, b) => b.kg - a.kg);
			const insights: Insights = { cookies, byFlavour, spend, costPerCookie: cookies ? round(costs / cookies) : null, avgPrice: cookies && itemRevenue ? round(itemRevenue / cookies) : null, ingredients, missingRecipes, squareItems: squareRows };
			return { ...d, revenue, costs, profit: round(revenue - costs), insights };
		});
	return { drops: rows, orders: orderOptions, receipts: receiptOptions, recipeOptions: recipes.map((r) => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function tagConflict(orderIds: string[], receiptIds: string[], exceptId?: string) {
	const others = (await listRecords<Drop>("drop")).filter((d) => d.id !== exceptId);
	const usedOrders = new Set(others.flatMap((d) => d.orderIds));
	const usedReceipts = new Set(others.flatMap((d) => d.receiptIds));
	return orderIds.some((id) => usedOrders.has(id)) || receiptIds.some((id) => usedReceipts.has(id));
}

export async function createDrop(input: { name: string; orderIds: string[]; receiptIds: string[] }) {
	const drop: Drop = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
	await saveRecord("drop", drop);
	return drop;
}

export async function updateDrop(id: string, patch: Partial<Pick<Drop, "name" | "orderIds" | "receiptIds">>) {
	const current = await getRecord<Drop>("drop", id);
	if (!current) return null;
	const next = { ...current, ...patch };
	await setRecord("drop", id, next);
	return next;
}

export const removeDrop = (id: string) => deleteRecord("drop", id);

export async function saveRecipe(name: string, ingredients: Ingredient[], makes = 1, existingId?: string, measure?: { measureBy?: "quantity" | "grams"; gramsEach?: number }) {
	const id = existingId || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || randomUUID();
	const previous = existingId ? (await listRecords<Recipe>("recipe")).find((r) => r.id === existingId) : undefined;
	if (previous && previous.name !== name) await propagateRecipeRename(id, previous.name, name);
	await saveRecord("recipe", { id, name, makes, ingredients, ...(measure?.measureBy === "grams" && measure.gramsEach ? { measureBy: "grams" as const, gramsEach: measure.gramsEach } : {}) } satisfies Recipe);
}

async function propagateRecipeRename(id: string, from: string, to: string) {
	type Link = { recipeId: string; name: string; quantity: number };
	const relink = (links?: Link[]) => links?.map((r) => (r.recipeId === id ? { ...r, name: to } : r));
	const [products, orders] = await Promise.all([listRecords<Product & { removed?: boolean }>("product"), listRecords<Record<string, unknown> & { id: string; lines?: { productName?: string; contents?: { name: string; quantity: number }[] }[] }>("order")]);
	for (const product of products) {
		const touched = [product.recipes, ...product.variants.map((v) => v.recipes)].some((links) => links?.some((r) => r.recipeId === id));
		if (!touched) continue;
		await saveRecord("product", { ...product, ...(product.recipes ? { recipes: relink(product.recipes) } : {}), variants: product.variants.map((v) => (v.recipes ? { ...v, recipes: relink(v.recipes) } : v)) });
	}
	for (const order of orders) {
		if (!order.lines?.some((l) => l.contents?.some((c) => c.name === from))) continue;
		const lines = order.lines.map((l) => (l.contents?.some((c) => c.name === from) ? { ...l, productName: l.productName?.split(from).join(to), contents: l.contents.map((c) => (c.name === from ? { ...c, name: to } : c)) } : l));
		await setRecord("order", order.id, { ...order, lines });
	}
}

/** Repairs product recipe links whose cached name is stale after a rename. */
export async function syncRecipeNames() {
	const [recipes, products] = await Promise.all([listRecords<Recipe>("recipe"), listRecords<Product & { removed?: boolean }>("product")]);
	const names = new Map(recipes.map((r) => [r.id, r.name]));
	const stale = (links?: { recipeId: string; name: string }[]) => !!links?.some((r) => names.has(r.recipeId) && names.get(r.recipeId) !== r.name);
	const fix = <T extends { recipeId: string; name: string }>(links?: T[]) => links?.map((r) => (names.has(r.recipeId) ? { ...r, name: names.get(r.recipeId)! } : r));
	for (const product of products) {
		if (!stale(product.recipes) && !product.variants.some((v) => stale(v.recipes))) continue;
		await saveRecord("product", { ...product, ...(product.recipes ? { recipes: fix(product.recipes) } : {}), variants: product.variants.map((v) => (v.recipes ? { ...v, recipes: fix(v.recipes) } : v)) });
	}
}

export const listStock = () => listRecords<Stock>("ingredient");

export async function listRecipes() {
	const [recipes, stock] = await Promise.all([listRecords<Recipe>("recipe"), listStock()]);
	const byId = new Map(stock.map((i) => [i.id, i]));
	return recipes.map((r) => {
		const makes = r.makes && r.makes > 0 ? r.makes : 1;
		return {
			...r,
			makes,
			ingredients: r.ingredients.map((i) => {
				const live = i.ingredientId ? byId.get(i.ingredientId) : undefined;
				const merged = live ? { ...i, name: live.name, unit: live.unit ?? "g", costPerKg: stockCostPerKg(live) } : i;
				return { ...merged, batchGrams: i.grams, grams: i.grams / makes };
			}),
		};
	});
}
export const removeRecipe = (id: string) => deleteRecord("recipe", id);

export async function saveStock(item: Omit<Stock, "id"> & { id?: string }) {
	const record: Stock = { ...item, id: item.id || randomUUID() };
	await saveRecord("ingredient", record);
	return record;
}
export const removeStock = (id: string) => deleteRecord("ingredient", id);

export async function saveSquareLink(name: string, variation: string, recipes: { recipeId: string; quantity: number }[]) {
	const id = squareKey(name, variation);
	if (!recipes.length) return deleteRecord("squarelink", id);
	await saveRecord("squarelink", { id, name, variation, recipes } satisfies SquareLink);
}
