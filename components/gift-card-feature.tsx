import Link from "next/link";
import RevealImage from "@/components/reveal-image";

import type { giftPageFrom } from "@/lib/card";

export default function GiftCardFeature({ feature }: { feature: ReturnType<typeof giftPageFrom>["feature"] }) {
	const { image, tag, title, body, amounts, button } = feature;
	return (
		<div className="gift-feature">
			<div className="gift-feature-frame">
				{image && <RevealImage src={image} alt="Club Crumbie gift card" fill unoptimized sizes="(max-width: 820px) 100vw, 480px" />}
				<span className="gift-feature-tag">{tag}</span>
			</div>
			<div className="gift-feature-copy">
				<h2>{title}</h2>
				<p>{body}</p>
				<ul>
					{amounts.map(([amount, note]) => (
						<li key={amount}>
							<span>{amount}</span>
							<span>{note}</span>
						</li>
					))}
				</ul>
				<Link className="btn btn-light btn-arrow" href="/crumbs/gift-card">
					{button}
					<svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
						<path d="m7 4.5 5.5 5.5L7 15.5" />
					</svg>
				</Link>
			</div>
		</div>
	);
}
