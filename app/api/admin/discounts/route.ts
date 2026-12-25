import { NextResponse } from "next/server";
import { createDiscount, listDiscounts, removeDiscount, updateDiscount } from "@/lib/discounts";
import { isAdmin } from "@/lib/session";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const fail = (error: unknown, status = 400) => NextResponse.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status });

type Body = { id?: string; code?: string; kind?: string; value?: number; description?: string; active?: boolean };

function checkAmount(kind: unknown, value: unknown) {
	if (kind !== "percent" && kind !== "amount") return "Choose percent or dollar discount";
	const n = Number(value);
	if (!Number.isFinite(n) || n <= 0) return "Enter a discount amount";
	if (kind === "percent" && n > 100) return "A percentage can't be more than 100";
	if (kind === "amount" && n > 10000) return "Enter an amount up to $10,000";
	return "";
}

export async function GET() {
	if (!(await isAdmin())) return unauthorized();
	return NextResponse.json({ discounts: await listDiscounts() });
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	const problem = checkAmount(body.kind, body.value);
	if (problem) return fail(new Error(problem));
	const code = String(body.code ?? "").replace(/[^A-Za-z0-9]/g, "");
	if (body.code?.trim() && (code.length < 4 || code.length > 20)) return fail(new Error("Codes need 4 to 20 letters or numbers"));
	try {
		return NextResponse.json({ discount: { ...(await createDiscount({ code, kind: body.kind as "percent" | "amount", value: Math.round(Number(body.value) * 100) / 100, description: String(body.description ?? "").trim().slice(0, 200) })), redeemed: 0 } });
	} catch (error) {
		return fail(error, 409);
	}
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as Body;
	if (!body.id) return fail(new Error("Invalid request"));
	const patch: Parameters<typeof updateDiscount>[1] = {};
	if (typeof body.active === "boolean") patch.active = body.active;
	if (body.description !== undefined) patch.description = String(body.description).trim().slice(0, 200);
	if (body.kind !== undefined || body.value !== undefined) {
		const problem = checkAmount(body.kind, body.value);
		if (problem) return fail(new Error(problem));
		patch.kind = body.kind as "percent" | "amount";
		patch.value = Math.round(Number(body.value) * 100) / 100;
	}
	try {
		const discount = await updateDiscount(body.id, patch);
		return discount ? NextResponse.json({ discount }) : NextResponse.json({ error: "Not found" }, { status: 404 });
	} catch (error) {
		return fail(error, 502);
	}
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { id } = (await request.json().catch(() => ({}))) as { id?: string };
	if (!id) return fail(new Error("Invalid request"));
	try {
		await removeDiscount(id);
		return NextResponse.json({ ok: true });
	} catch (error) {
		return fail(error, 502);
	}
}
