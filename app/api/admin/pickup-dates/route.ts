import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/session";
import { dateCloseTime, windowStartTime, type PickupDate } from "@/lib/catalog";
import { saveRecord } from "@/lib/store";

import { getPickupDates } from "@/lib/catalog-store";

function validDate(value: unknown): value is string {
	return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime());
}

function minutesFromTime(value: string) {
	const match = /^(1[0-2]|[1-9]):([0-5]\d)(am|pm)$/.exec(value);
	if (!match) return null;
	const hours = (Number(match[1]) % 12) + (match[3] === "pm" ? 12 : 0);
	return hours * 60 + Number(match[2]);
}

function validWindow(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const [start, end, ...rest] = value.trim().split("–");
	if (!start || !end || rest.length) return false;
	const startMinutes = minutesFromTime(start);
	const endMinutes = minutesFromTime(end);
	return startMinutes !== null && endMinutes !== null && endMinutes > startMinutes;
}

function refreshPages() {
	revalidatePath("/");
	revalidatePath("/crumbs");
	revalidatePath("/crumbs/[slug]", "page");
	revalidatePath("/crumbs/gift-card");
}

export async function GET() {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	return NextResponse.json(await getPickupDates());
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const id = new URL(request.url).searchParams.get("id");
	if (!id) return NextResponse.json({ error: "Pickup window id is required" }, { status: 400 });
	try {
		await saveRecord("pickup-date", { id, date: "", window: "", removed: true });
		refreshPages();
		return NextResponse.json({ ok: true });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to remove pickup window";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const payload = await request.json().catch(() => null);
	if (!payload || !validDate(payload.date) || !validWindow(payload.window)) {
		return NextResponse.json({ error: "Enter a valid date and pickup window" }, { status: 400 });
	}
	const existing = await getPickupDates();
	if (existing.some((date) => date.date === payload.date)) {
		return NextResponse.json({ error: "That pickup window already exists" }, { status: 409 });
	}
	const record: PickupDate = { id: `pickup-${payload.date}`, date: payload.date, window: payload.window.trim() };
	// A window added inside the usual 72h cut-off would be closed on arrival, so it stays open until an hour before it starts.
	if (dateCloseTime(record) <= Date.now()) record.closesAt = new Date(windowStartTime(record) - 60 * 60 * 1000).toISOString();
	try {
		await saveRecord("pickup-date", record);
		refreshPages();
		return NextResponse.json(record, { status: 201 });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to save pickup window";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const payload = await request.json().catch(() => null);
	const closing = payload?.close === true;
	const closesAt = closing ? new Date() : typeof payload?.closesAt === "string" ? new Date(payload.closesAt) : null;
	if (!payload || typeof payload.id !== "string" || !closesAt || Number.isNaN(closesAt.getTime())) {
		return NextResponse.json({ error: "Choose a valid close date" }, { status: 400 });
	}
	const existing = (await getPickupDates()).find((date) => date.id === payload.id);
	if (!existing) return NextResponse.json({ error: "Pickup window not found" }, { status: 404 });
	if (!closing && closesAt.getTime() <= Date.now()) return NextResponse.json({ error: "Choose a close time in the future" }, { status: 400 });
	if (!closing && closesAt.getTime() >= windowStartTime(existing)) return NextResponse.json({ error: "Choose a close time before the window starts" }, { status: 400 });
	const record: PickupDate = { ...existing, closesAt: closesAt.toISOString() };
	try {
		await saveRecord("pickup-date", record);
		refreshPages();
		return NextResponse.json(record);
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to extend Pickup window";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}
