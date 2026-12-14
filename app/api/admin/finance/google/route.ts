import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/session";
import { googleAuthUrl, googleConfigured } from "@/lib/finance";

export async function GET(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if (!googleConfigured()) return NextResponse.json({ error: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set" }, { status: 503 });
	const origin = new URL(request.url).origin;
	const state = crypto.randomUUID();
	const response = NextResponse.redirect(googleAuthUrl(`${origin}/api/admin/finance/google/callback`, state));
	response.cookies.set("fin_oauth_state", state, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/api/admin/finance/google" });
	return response;
}
