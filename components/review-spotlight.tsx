"use client";

import { useEffect, useRef, useState } from "react";

import type { GoogleReviews } from "@/lib/google-reviews";

export default function ReviewSpotlight({ data, reviewUrl, allUrl }: { data: GoogleReviews; reviewUrl: string; allUrl: string }) {
  const REVIEWS = data.reviews;
  const [state, setState] = useState({ index: 0, prev: -1, dir: 1 });
  const { index, prev, dir } = state;
  const go = (next: (current: number) => number, forced?: number) =>
    setState((s) => {
      const target = next(s.index);
      if (target === s.index) return s;
      const d = forced ?? (target > s.index ? 1 : -1);
      return { index: target, prev: s.index, dir: d };
    });
  const [paused, setPaused] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => go((current) => (current + 1) % REVIEWS.length, 1), 6000);
    return () => window.clearInterval(timer);
  }, [paused, index, REVIEWS.length]);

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
        <div className="review-spot-stars" aria-label={`${data.rating} out of 5 stars`}>★★★★★</div>
        <div
          className="review-spot-stage"
          style={{ "--dir": dir } as React.CSSProperties}
          onPointerDown={(e) => {
            touch.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerCancel={() => {
            touch.current = null;
          }}
          onPointerUp={(e) => {
            const start = touch.current;
            touch.current = null;
            if (!start) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
            go((current) => (current + (dx < 0 ? 1 : -1) + REVIEWS.length) % REVIEWS.length, dx < 0 ? 1 : -1);
          }}
        >
          {REVIEWS.map((review, i) => (
            <figure className="review-spot-slide" data-active={i === index ? "1" : undefined} data-leaving={i === prev ? "1" : undefined} aria-hidden={i !== index} key={i}>
              <blockquote>{review.quote}</blockquote>
              <figcaption>{review.name} · Google review</figcaption>
            </figure>
          ))}
        </div>
        <div className="review-spot-dots">
          {REVIEWS.map((_, i) => (
            <button type="button" key={i} aria-label={`Show review ${i + 1}`} aria-current={i === index} onClick={() => go(() => i)} />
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
