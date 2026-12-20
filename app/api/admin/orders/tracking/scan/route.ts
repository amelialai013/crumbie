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
					{ type: "text", text: 'This is a photo or screenshot of a postage receipt or parcel label (e.g. Australia Post). Find the shipping tracking number (article/consignment number). Reply with JSON only: {"trackingNumber": "<number with no spaces>"}, or {"trackingNumber": ""} if there is none.' },
					{ type: "image_url", image_url: { url: dataUrl } },
				] }],
			}),
			signal: AbortSignal.timeout(45000),
		});
		const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
		if (!response.ok) throw new Error(data?.error?.message ?? `Request failed (${response.status})`);
		const raw = String((JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { trackingNumber?: string }).trackingNumber ?? "");
		const trackingNumber = raw.replace(/\s+/g, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
		if (!trackingNumber) return NextResponse.json({ error: "Couldn't find a tracking number in that image." }, { status: 422 });
		return NextResponse.json({ trackingNumber });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 160) : "Unable to read the image" }, { status: 502 });
	}
}
