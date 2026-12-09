import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/session";
import { getRecord, setRecord } from "@/lib/store";

const schema = z.object({ id: z.string().min(1).max(100) });

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid order" }, { status: 400 });

	const existing = await getRecord<Record<string, unknown>>("order", parsed.data.id);
	if (!existing) return NextResponse.json({ error: "Order not found" }, { status: 404 });
	const original = existing.original as Record<string, unknown> | undefined;
	if (!original) return NextResponse.json({ error: "This order has no original to restore" }, { status: 400 });

	const { original: _original, editedAt: _editedAt, ...rest } = existing;
	void _original;
	void _editedAt;
	const restored = { ...rest, ...original };
	try {
		await setRecord("order", parsed.data.id, restored);
	} catch {
		return NextResponse.json({ error: "Unable to restore the order" }, { status: 503 });
	}
	return NextResponse.json(restored);
}
