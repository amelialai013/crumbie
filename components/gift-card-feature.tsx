import Link from "next/link";
import RevealImage from "@/components/reveal-image";

import type { giftPageFrom } from "@/lib/card";

function splitTitle(title: string) {
	const words = title.split(" ");
	if (words.length < 2) return [title];
	let best = 1, diff = Infinity;
	for (let i = 1; i < words.length; i++) {
		const d = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
		if (d < diff) { diff = d; best = i; }
	}
	return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

export default function GiftCardFeature({ feature }: { feature: ReturnType<typeof giftPageFrom>["feature"] }) {
	const { image, tag, title, body, amounts, button } = feature;
	return (
		<div className="gift-feature">
			<Link className="gift-feature-frame" href="/crumbs/gift-card" aria-label="View gift cards">
				{image && <span className="gift-feature-media"><RevealImage src={image} alt="Club Crumbie gift card" fill unoptimized sizes="(max-width: 820px) 100vw, 480px" /></span>}
				<span className="gift-feature-tag">{tag}</span>
			</Link>
			<div className="gift-feature-copy">
				<h2>{splitTitle(title).map((line, i) => <span key={i} style={{ display: "block" }}>{line}</span>)}</h2>
				<p>{body}</p>
				<ul>
					{amounts.map(([amount, note]) => (
						<li key={amount}>
							<span>{amount}</span>
							<span>{note}</span>
						</li>
					))}
				</ul>
				<Link className="btn btn-dark btn-arrow" href="/crumbs/gift-card">
					{button}
					<svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
						<path d="m7 4.5 5.5 5.5L7 15.5" />
					</svg>
				</Link>
			</div>
		</div>
	);
}
