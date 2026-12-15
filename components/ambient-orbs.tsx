"use client";

import { useEffect, useRef } from "react";

export default function AmbientOrbs({ contained = false }: { contained?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const target = () => {
      if (!contained) return window.scrollY;
      const rect = el.getBoundingClientRect();
      return window.innerHeight / 2 - (rect.top + rect.height / 2);
    };
    let current = target();
    const tick = () => {
      current += (target() - current) * 0.08;
      el.style.setProperty("--ambient-scroll", current.toFixed(1));
      frame = Math.abs(target() - current) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [contained]);

  return (
    <div ref={ref} className={contained ? "ambient-orbs ambient-orbs-contained" : "ambient-orbs"} aria-hidden="true">
      <span className="ambient-orb ambient-orb-a" />
      <span className="ambient-orb ambient-orb-b" />
      <span className="ambient-orb ambient-orb-c" />
      <span className="ambient-orb ambient-orb-d" />
    </div>
  );
}
