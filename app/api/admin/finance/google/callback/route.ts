import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeGoogleCode } from "@/lib/finance";

export async function GET(request: Request) {
	// Admin cookies are SameSite=strict and are not sent on the redirect back from Google; the lax state cookie set by the admin-only start route proves the flow.
	const url = new URL(request.url);
	const expected = (await cookies()).get("fin_oauth_state")?.value;
	const code = url.searchParams.get("code");
	const done = (result: string) => {
		const response = NextResponse.redirect(`${url.origin}/admin?tab=dashboard&finance=${result}`);
		response.cookies.delete({ name: "fin_oauth_state", path: "/api/admin/finance/google" });
		return response;
	};
	if (!code || !expected || expected !== url.searchParams.get("state")) return done("failed");
	try {
		await exchangeGoogleCode(code, `${url.origin}/api/admin/finance/google/callback`);
		return done("connected");
	} catch {
		return done("failed");
	}
}
