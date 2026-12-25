import { NextResponse } from "next/server";
import { getProducts } from "@/lib/catalog-store";
import { listRecipes, listStock, removeRecipe, saveRecipe, stockCostPerKg, syncRecipeNames } from "@/lib/drops";
import { isAdmin } from "@/lib/session";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

type Body = { name?: string; makes?: unknown; measureBy?: unknown; gramsEach?: unknown; ingredients?: { ingredientId?: unknown; grams?: unknown }[]; id?: string };

export async function GET() {
	if (!(await isAdmin())) return unauthorized();
	await syncRecipeNames().catch(() => {});
	const [recipes, products, stock] = await Promise.all([listRecipes(), getProducts({ includeArchived: true }).catch(() => []), listStock()]);
	return NextResponse.json({ recipes, products: products.map((p) => p.name), ingredients: stock.map((i) => ({ id: i.id, name: i.name, unit: i.unit ?? "g", costPerKg: stockCostPerKg(i) })) });
}

export async function PUT(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	const name = String(body.name ?? "").trim().slice(0, 80);
	if (!name) return NextResponse.json({ error: "Enter a recipe name" }, { status: 400 });
	const stock = new Map((await listStock()).map((i) => [i.id, i]));
	const ingredients = (Array.isArray(body.ingredients) ? body.ingredients : [])
		.slice(0, 40)
		.map((i) => ({ item: stock.get(String(i.ingredientId ?? "")), grams: Number(i.grams) }))
		.filter((i) => i.item && Number.isFinite(i.grams) && i.grams > 0)
		.map((i) => ({ ingredientId: i.item!.id, name: i.item!.name, unit: i.item!.unit ?? "g", grams: i.grams, costPerKg: stockCostPerKg(i.item!) }));
	if (!ingredients.length) return NextResponse.json({ error: "Choose at least one ingredient and an amount" }, { status: 400 });
	const makes = Math.floor(Number(body.makes));
	if (!(makes >= 1 && makes <= 10000)) return NextResponse.json({ error: "Enter how many this recipe makes" }, { status: 400 });
	await saveRecipe(name, ingredients, makes, body.id ? String(body.id) : undefined, { measureBy: body.measureBy === "grams" ? "grams" : "quantity", gramsEach: Number(body.gramsEach) > 0 ? Math.min(100000, Number(body.gramsEach)) : undefined });
	return NextResponse.json({ recipes: await listRecipes() });
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	if (!body.id) return NextResponse.json({ error: "Missing recipe" }, { status: 400 });
	await removeRecipe(body.id);
	return NextResponse.json({ recipes: await listRecipes() });
}
