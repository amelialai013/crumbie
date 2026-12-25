import { NextResponse } from "next/server";
import { createDrop, dropData, removeDrop, tagConflict, updateDrop } from "@/lib/drops";
import { isAdmin } from "@/lib/session";

type Body = { id?: string; name?: string; orderIds?: unknown; receiptIds?: unknown };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const TAKEN = "Some of those sales or receipts already belong to another drop";
const ids = (v: unknown) => (Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === "string"))).slice(0, 2000) : []);

export async function GET() {
	if (!(await isAdmin())) return bad("Unauthorized", 401);
	return NextResponse.json(await dropData());
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return bad("Unauthorized", 401);
	const body = (await request.json().catch(() => ({}))) as Body;
	const name = String(body.name ?? "").trim().slice(0, 80);
	if (!name) return bad("Enter a name for this sales event");
	if (await tagConflict(ids(body.orderIds), ids(body.receiptIds))) return bad(TAKEN, 409);
	await createDrop({ name, orderIds: ids(body.orderIds), receiptIds: ids(body.receiptIds) });
	return NextResponse.json(await dropData());
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return bad("Unauthorized", 401);
	const body = (await request.json().catch(() => ({}))) as Body;
	const name = String(body.name ?? "").trim().slice(0, 80);
	if (!body.id || !name) return bad("Enter a name for this sales event");
	if (await tagConflict(ids(body.orderIds), ids(body.receiptIds), body.id)) return bad(TAKEN, 409);
	if (!(await updateDrop(body.id, { name, orderIds: ids(body.orderIds), receiptIds: ids(body.receiptIds) }))) return bad("Not found", 404);
	return NextResponse.json(await dropData());
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return bad("Unauthorized", 401);
	const { id } = (await request.json().catch(() => ({}))) as { id?: string };
	if (!id) return bad("Invalid request");
	await removeDrop(id);
	return NextResponse.json(await dropData());
}
