import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/session";

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "OPENAI_API_KEY is not set" }, { status: 500 });
	const file = (await req.formData().catch(() => null))?.get("image");
	if (!(file instanceof File) || !file.type.startsWith("image/")) return NextResponse.json({ error: "Upload an image" }, { status: 400 });
	if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Image is too large (max 8MB)" }, { status: 400 });
	const dataUrl = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
	try {
		const response = await fetch("https://api.openai.com/v1/chat/completions", {
			method: "POST",
			headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
			body: JSON.stringify({
				model: process.env.RECEIPT_MODEL || "gpt-5.4-mini",
				response_format: { type: "json_object" },
				messages: [{ role: "user", content: [
					{ type: "text", text: 'This is a screenshot or photo of a baking ingredient from a shop listing, receipt or product label. Extract: name (short ingredient name, e.g. "Unsalted butter", no brand padding), supplier (the shop or brand, e.g. "ALDI", "Coles"), packSize (pack weight in GRAMS as a number; convert kg to g, and ml/L to g 1:1 for liquids), packPrice (price of that whole pack in dollars as a number), notes (brief extra detail such as brand or variety, or empty). Use null for anything you cannot find. Reply with JSON only: {"name": string|null, "supplier": string|null, "packSize": number|null, "packPrice": number|null, "notes": string|null}' },
					{ type: "image_url", image_url: { url: dataUrl } },
				] }],
			}),
			signal: AbortSignal.timeout(45000),
		});
		const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
		if (!response.ok) throw new Error(data?.error?.message ?? `Request failed (${response.status})`);
		const raw = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>;
		const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
		const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? String(Math.round(v * 100) / 100) : "");
		const result = { name: text(raw.name, 60), supplier: text(raw.supplier, 80), packSize: num(raw.packSize), packPrice: num(raw.packPrice), notes: text(raw.notes, 200) };
		if (!Object.values(result).some(Boolean)) return NextResponse.json({ error: "Couldn't find ingredient details in that image." }, { status: 422 });
		return NextResponse.json(result);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 160) : "Unable to read the image" }, { status: 502 });
	}
}
