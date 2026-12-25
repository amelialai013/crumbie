import { NextResponse } from "next/server";
import { googleDocText } from "@/lib/finance";
import { listStock } from "@/lib/drops";
import { isAdmin } from "@/lib/session";

const PROMPT = `from a recipe (screenshot, photo or document text). Extract the recipe name, how many items/cookies one batch makes (makes, a whole number, or null if unclear) and the ingredient list for the WHOLE batch. Match every ingredient to the closest item in the STOCK list below and use its id. For stock measured in "g", give the amount in GRAMS (convert kg, cups, tbsp, tsp, ml and so on to grams using typical baking densities). For stock measured in "each", give the number of units (for example 2 eggs = 2). If an ingredient has no reasonable match in STOCK, use ingredientId null and put its name in "name". Reply with JSON only: {"name": string|null, "makes": number|null, "ingredients": [{"ingredientId": string|null, "name": string, "amount": number}]}`;

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "OPENAI_API_KEY is not set" }, { status: 500 });
	const stock = await listStock();
	const list = stock.map((s) => `${s.id} | ${s.name} | ${s.unit === "each" ? "each" : "g"}`).join("\n");
	const intro = `This is a baking recipe ${PROMPT}\n\nSTOCK (id | name | measured in):\n${list}`;
	const type = req.headers.get("content-type") ?? "";
	let content: object[];
	if (type.includes("application/json")) {
		const link = String(((await req.json().catch(() => ({}))) as { url?: unknown }).url ?? "").trim();
		const id = link.match(/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]+)/)?.[1];
		if (!link) return NextResponse.json({ error: "Paste a Google Doc link" }, { status: 400 });
		if (!id) return NextResponse.json({ error: "Only Google Doc links are supported" }, { status: 400 });
		try {
			content = [{ type: "text", text: `${intro}\n\nRECIPE DOCUMENT TEXT:\n${await googleDocText(id)}` }];
		} catch (error) {
			return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't open that document" }, { status: 400 });
		}
	} else {
		const file = (await req.formData().catch(() => null))?.get("image");
		if (!(file instanceof File) || !file.type.startsWith("image/")) return NextResponse.json({ error: "Upload an image" }, { status: 400 });
		if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Image is too large (max 8MB)" }, { status: 400 });
		const dataUrl = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
		content = [{ type: "text", text: intro }, { type: "image_url", image_url: { url: dataUrl } }];
	}
	try {
		const response = await fetch("https://api.openai.com/v1/chat/completions", {
			method: "POST",
			headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
			body: JSON.stringify({ model: process.env.RECEIPT_MODEL || "gpt-5.4-mini", response_format: { type: "json_object" }, messages: [{ role: "user", content }] }),
			signal: AbortSignal.timeout(60000),
		});
		const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
		if (!response.ok) throw new Error(data?.error?.message ?? `Request failed (${response.status})`);
		const raw = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { name?: unknown; makes?: unknown; ingredients?: { ingredientId?: unknown; name?: unknown; amount?: unknown }[] };
		const byId = new Map(stock.map((s) => [s.id, s]));
		const ingredients: { ingredientId: string; grams: string }[] = [];
		const unmatched: string[] = [];
		for (const i of Array.isArray(raw.ingredients) ? raw.ingredients.slice(0, 40) : []) {
			const item = byId.get(String(i.ingredientId ?? ""));
			const amount = Number(i.amount);
			if (item && Number.isFinite(amount) && amount > 0) {
				const existing = ingredients.find((x) => x.ingredientId === item.id);
				if (existing) existing.grams = String(Math.round((Number(existing.grams) + amount) * 100) / 100);
				else ingredients.push({ ingredientId: item.id, grams: String(Math.round(amount * 100) / 100) });
			} else if (typeof i.name === "string" && i.name.trim()) unmatched.push(i.name.trim().slice(0, 60));
		}
		const makes = Math.floor(Number(raw.makes));
		const result = { name: typeof raw.name === "string" ? raw.name.trim().slice(0, 80) : "", makes: makes >= 1 && makes <= 10000 ? String(makes) : "", ingredients, unmatched };
		if (!result.name && !result.makes && !ingredients.length && !unmatched.length) return NextResponse.json({ error: "Couldn't find a recipe there." }, { status: 422 });
		return NextResponse.json(result);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 160) : "Unable to read the recipe" }, { status: 502 });
	}
}
