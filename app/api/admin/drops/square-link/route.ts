import { NextResponse } from "next/server";
import { dropData, saveSquareLink } from "@/lib/drops";
import { isAdmin } from "@/lib/session";

type Body = { name?: string; variation?: string; recipes?: { recipeId?: unknown; quantity?: unknown }[] };

export async function POST(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const body = (await request.json().catch(() => ({}))) as Body;
	const name = String(body.name ?? "").trim().slice(0, 120);
	if (!name) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	const recipes = (Array.isArray(body.recipes) ? body.recipes : [])
		.map((r) => ({ recipeId: String(r.recipeId ?? ""), quantity: Number(r.quantity) }))
		.filter((r) => r.recipeId && Number.isFinite(r.quantity) && r.quantity > 0)
		.slice(0, 20);
	await saveSquareLink(name, String(body.variation ?? "").trim().slice(0, 120), recipes);
	return NextResponse.json(await dropData());
}
