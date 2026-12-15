const PLACE_ID = "ChIJNze80C1H1moRBA4Kllda2_M";
export const ALL_REVIEWS_URL = "https://maps.google.com/?cid=17571737703342018052";
export const REVIEW_URL = "https://g.page/r/CQQOCpZXWtvzEAE/review";

export type GoogleReview = { quote: string; name: string };
export type GoogleReviews = { rating: number; count: number; reviews: GoogleReview[] };

// Google returns at most five reviews; keep the five-star ones and cache for an hour.
export async function getGoogleReviews(): Promise<GoogleReviews | null> {
	const key = process.env.GOOGLE_PLACES_API_KEY;
	if (!key) return null;
	try {
		const res = await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
			headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "rating,userRatingCount,reviews" },
			next: { revalidate: 3600 },
		});
		if (!res.ok) return null;
		const data = (await res.json()) as {
			rating?: number;
			userRatingCount?: number;
			reviews?: { rating?: number; text?: { text?: string }; authorAttribution?: { displayName?: string } }[];
		};
		const reviews = (data.reviews ?? [])
			.filter((review) => review.rating === 5 && review.text?.text?.trim())
			.map((review) => ({ quote: review.text!.text!.trim(), name: review.authorAttribution?.displayName || "Google reviewer" }))
			.sort((a, b) => a.quote.length - b.quote.length)
			.slice(0, 5);
		if (!reviews.length) return null;
		return { rating: data.rating ?? 5, count: data.userRatingCount ?? reviews.length, reviews };
	} catch {
		return null;
	}
}
