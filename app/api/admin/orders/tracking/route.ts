import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/session";
import { getRecord, setRecord } from "@/lib/store";

const schema = z.object({ id: z.string().trim().min(1).max(100), trackingNumber: z.string().trim().max(100) });

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	const order = await getRecord<Record<string, unknown>>("order", parsed.data.id);
	if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
	const { trackingNumber, ...rest } = order;
	void trackingNumber;
	const updated = parsed.data.trackingNumber ? { ...rest, trackingNumber: parsed.data.trackingNumber } : rest;
	await setRecord("order", parsed.data.id, updated);
	return NextResponse.json(updated);
}
