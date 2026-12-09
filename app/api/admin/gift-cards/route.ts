import { NextResponse } from "next/server";
import { createGiftCard, getGiftCard, listGiftCards, removeGiftCard, updateGiftCard } from "@/lib/gift-cards";
import { sendGiftCardEmail } from "@/lib/email";
import { isAdmin } from "@/lib/session";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
	if (!(await isAdmin())) return unauthorized();
	return NextResponse.json({ cards: await listGiftCards() });
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const body = (await request.json().catch(() => ({}))) as { amount?: number; code?: string; note?: string; delivery?: "email" | "physical"; recipientName?: string; recipientEmail?: string; senderName?: string; message?: string; address?: string };
	const { amount, code, note } = body;
	const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
	const recipientName = clean(body.recipientName, 60), recipientEmail = clean(body.recipientEmail, 120), senderName = clean(body.senderName, 60), message = clean(body.message, 400), address = clean(body.address, 300);
	const cents = Math.round(Number(amount) * 100);
	if (!Number.isFinite(cents) || cents < 100 || cents > 100000 * 100) return NextResponse.json({ error: "Enter an amount between $1 and $100,000" }, { status: 400 });
	if (code && code.replace(/[^A-Za-z0-9]/g, "").length < 6) return NextResponse.json({ error: "Custom codes need at least 6 letters or numbers" }, { status: 400 });
	if (body.delivery === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) return NextResponse.json({ error: "Enter a valid recipient email" }, { status: 400 });
	if (body.delivery === "physical" && !address) return NextResponse.json({ error: "Enter the address to post the card to" }, { status: 400 });
	try {
		if (body.delivery !== "email" && body.delivery !== "physical") return NextResponse.json({ card: await createGiftCard({ cents, code, note }) });
		const physical = body.delivery === "physical";
		const card = await createGiftCard({ cents, code, note, purchase: { forSelf: false, recipientName, recipientEmail: physical ? "" : recipientEmail, senderName, message, physical, address: physical ? address : "", emails: [] } });
		if (physical) return NextResponse.json({ card });
		const emails: NonNullable<typeof card.purchase>["emails"] = [];
		try {
			await sendGiftCardEmail({ to: recipientEmail, code: card.code, cents, recipientName, senderName, message, forSelf: false });
			emails.push({ to: recipientEmail, kind: "recipient", sentAt: new Date().toISOString(), ok: true });
		} catch (error) {
			emails.push({ to: recipientEmail, kind: "recipient", sentAt: new Date().toISOString(), ok: false, error: error instanceof Error ? error.message : "Unable to send" });
		}
		const saved = (await updateGiftCard(card.id, { purchase: { ...card.purchase, emails } })) ?? card;
		return NextResponse.json({ card: saved, emailError: emails[0].ok ? undefined : emails[0].error });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to create gift card" }, { status: 409 });
	}
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { id, disabled, amount, note } = (await request.json().catch(() => ({}))) as { id?: string; disabled?: boolean; amount?: number; note?: string };
	if (!id) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	if (typeof disabled === "boolean") {
		const card = await updateGiftCard(id, { disabled });
		return card ? NextResponse.json({ card }) : NextResponse.json({ error: "Not found" }, { status: 404 });
	}
	const existing = await getGiftCard(id);
	if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
	if (existing.purchase?.paymentId) return NextResponse.json({ error: "Only gift cards created in admin can be edited" }, { status: 403 });
	const cents = Math.round(Number(amount) * 100);
	if (!Number.isFinite(cents) || cents < 100 || cents > 100000 * 100) return NextResponse.json({ error: "Enter an amount between $1 and $100,000" }, { status: 400 });
	const spent = existing.initialCents - existing.balanceCents;
	const card = await updateGiftCard(id, { initialCents: cents, balanceCents: Math.max(0, cents - spent), note: (note ?? "").trim().slice(0, 5000) });
	return NextResponse.json({ card });
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return unauthorized();
	const { id } = (await request.json().catch(() => ({}))) as { id?: string };
	if (!id) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	await removeGiftCard(id);
	return NextResponse.json({ ok: true });
}
