import { NextResponse } from "next/server";
import { createGiftCard, listGiftCards, removeGiftCard, updateGiftCard } from "@/lib/gift-cards";
import { isAdmin } from "@/lib/session";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
	if (!(await isAdmin())) return unauthorized();
	return NextResponse.json({ cards: await listGiftCards() });
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { amount, code, note } = (await request.json().catch(() => ({}))) as { amount?: number; code?: string; note?: string };
	const cents = Math.round(Number(amount) * 100);
	if (!Number.isFinite(cents) || cents < 100 || cents > 100000 * 100) return NextResponse.json({ error: "Enter an amount between $1 and $100,000" }, { status: 400 });
	if (code && code.replace(/[^A-Za-z0-9]/g, "").length < 6) return NextResponse.json({ error: "Custom codes need at least 6 letters or numbers" }, { status: 400 });
	try {
		return NextResponse.json({ card: await createGiftCard({ cents, code, note }) });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to create gift card" }, { status: 409 });
	}
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { id, disabled } = (await request.json().catch(() => ({}))) as { id?: string; disabled?: boolean };
	if (!id || typeof disabled !== "boolean") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	const card = await updateGiftCard(id, { disabled });
	return card ? NextResponse.json({ card }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { id } = (await request.json().catch(() => ({}))) as { id?: string };
	if (!id) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	await removeGiftCard(id);
	return NextResponse.json({ ok: true });
}
