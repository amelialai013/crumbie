"use client";

import { useEffect, useState } from "react";

import type { GoogleReviews } from "@/lib/google-reviews";

export default function ReviewSpotlight({ data, reviewUrl, allUrl }: { data: GoogleReviews; reviewUrl: string; allUrl: string }) {
  const REVIEWS = data.reviews;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % REVIEWS.length), 6000);
    return () => window.clearInterval(timer);
  }, [paused, index]);

  return (
    <section
      className="review-spot"
      aria-roledescription="carousel"
      aria-label="Customer reviews"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="review-spot-inner">
        <div className="review-spot-stars" aria-label={`${data.rating} out of 5 stars`}>★★★★★ <span>{data.rating.toFixed(1)} · {data.count} Google reviews</span></div>
        <div className="review-spot-stage">
          {REVIEWS.map((review, i) => (
            <figure className="review-spot-slide" data-active={i === index ? "1" : undefined} aria-hidden={i !== index} key={i}>
              <blockquote>{review.quote}</blockquote>
              <figcaption>{review.name} · Google review</figcaption>
            </figure>
          ))}
        </div>
        <div className="review-spot-dots">
          {REVIEWS.map((_, i) => (
            <button type="button" key={i} aria-label={`Show review ${i + 1}`} aria-current={i === index} onClick={() => setIndex(i)} />
          ))}
        </div>
        <div className="review-spot-actions">
          <a className="btn btn-dark" href={reviewUrl} target="_blank" rel="noopener noreferrer">Leave a review</a>
          <a className="btn review-spot-all" href={allUrl} target="_blank" rel="noopener noreferrer">See all reviews</a>
        </div>
      </div>
    </section>
  );
}
