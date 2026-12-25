import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/session";
import { RECEIPT_CATEGORIES, deleteReceipt, rereadReceipt, updateReceipt } from "@/lib/finance";

const patch = z.object({
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
	supplier: z.string().max(120).optional(),
	total: z.number().min(0).max(1000000).nullable().optional(),
	category: z.enum(RECEIPT_CATEGORIES).optional(),
	description: z.string().max(200).optional(),
	status: z.enum(["approved", "review"]).optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const parsed = patch.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid receipt" }, { status: 400 });
	const receipt = await updateReceipt((await params).id, parsed.data);
	return receipt ? NextResponse.json({ receipt }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	try {
		return (await deleteReceipt((await params).id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 400 });
	}
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	try {
		const receipt = await rereadReceipt((await params).id);
		return receipt ? NextResponse.json({ receipt }) : NextResponse.json({ error: "Not found" }, { status: 404 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not re-read that receipt" }, { status: 502 });
	}
}
