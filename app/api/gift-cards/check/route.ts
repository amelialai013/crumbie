import { NextResponse } from "next/server";
import { getGiftInvalidMessage } from "@/lib/catalog-store";
import { usableGiftCard } from "@/lib/gift-cards";
import { clearFailures, failureCount, recordFailure } from "@/lib/store";

export async function POST(req: Request) {
	const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
	const bucket = `giftcode:${ip}`;
	if ((await failureCount(bucket)) >= 10) return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
	const { code } = (await req.json().catch(() => ({}))) as { code?: string };
	const card = typeof code === "string" ? await usableGiftCard(code) : null;
	if (!card) {
		await recordFailure(bucket, 900);
		return NextResponse.json({ error: await getGiftInvalidMessage() }, { status: 404 });
	}
	await clearFailures(bucket);
	return NextResponse.json({ code: card.code, balance: card.balanceCents / 100 });
}
