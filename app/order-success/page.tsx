import type { Metadata } from "next";
import Link from "next/link";
import { getRecord } from "@/lib/store";
import ClearCartOnSuccess from "@/components/clear-cart-on-success";

export const metadata: Metadata = { title: "Order received", robots: { index: false, follow: false } };

export default async function Success({ searchParams }: { searchParams: Promise<{ session_id?: string; gift?: string }> }) {
	const { session_id, gift } = await searchParams;
	const content = await getRecord<{ fields?: Record<string, string> }>("content", "order confirmation").catch(() => null);
	const f = content?.fields || {};
	return (
		<section className="section" style={{ background: "#1d1812", paddingBlock: "clamp(120px, 18vw, 240px)" }}>
			{session_id && <ClearCartOnSuccess />}
			<div className="shell" style={{ maxWidth: 760, textAlign: "center" }}>
				<h1 className="page-title">{gift ? "Your gift card is on its way." : f.pageTitle || "Your cookie order is received."}</h1>
				<p className="lede" style={{ margin: "24px auto 48px" }}>
					{gift ? "Thank you. The code is being emailed to the recipient now, and you\u2019ll get a copy too." : f.message || "We’ll send confirmation to the email used at checkout once payment is complete. Pickup is in Ivanhoe; until the final address is configured, exact pickup details will be provided separately."}
				</p>
				<Link className="btn btn-dark btn-arrow" href="/crumbs">
					{f.buttonLabel || "Back to crumbs"}
					<svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
						<path d="m7 4.5 5.5 5.5L7 15.5" />
					</svg>
				</Link>
			</div>
		</section>
	);
}
