import { NextResponse } from "next/server";
import { listStock, removeStock, saveStock } from "@/lib/drops";
import { isAdmin } from "@/lib/session";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
type Body = { id?: string; name?: string; unit?: string; supplier?: string; brand?: string; packSize?: unknown; packPrice?: unknown; notes?: string };

export async function GET() {
	if (!(await isAdmin())) return unauthorized();
	return NextResponse.json({ ingredients: await listStock() });
}

export async function PUT(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	const name = String(body.name ?? "").trim().slice(0, 60).replace(/(^|[\s(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
	const packSize = Number(body.packSize);
	const packPrice = Number(body.packPrice);
	if (!name) return NextResponse.json({ error: "Enter an ingredient name" }, { status: 400 });
	if (!(packSize > 0)) return NextResponse.json({ error: body.unit === "each" ? "Enter how many units are in the pack" : "Enter the pack size in grams" }, { status: 400 });
	if (!(packPrice >= 0) || body.packPrice === "" || body.packPrice == null) return NextResponse.json({ error: "Enter the pack price" }, { status: 400 });
	const existing = await listStock();
	if (existing.some((i) => i.id !== body.id && i.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: "That ingredient already exists" }, { status: 409 });
	await saveStock({ id: body.id, name, unit: body.unit === "each" ? "each" : "g", supplier: String(body.supplier ?? "").trim().slice(0, 80), brand: String(body.brand ?? "").trim().slice(0, 80), packSize, packPrice: Math.round(packPrice * 100) / 100, notes: String(body.notes ?? "").trim().slice(0, 200) });
	return NextResponse.json({ ingredients: await listStock() });
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	if (!body.id) return NextResponse.json({ error: "Missing ingredient" }, { status: 400 });
	await removeStock(body.id);
	return NextResponse.json({ ingredients: await listStock() });
}
