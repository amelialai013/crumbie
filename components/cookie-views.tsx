"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type PointerEvent } from "react";

const LABELS = ["10 cm", "2 cm", "31.4 cm"];

function Arrow({ x1, y1, x2, y2, label, lx, ly, rot = 0 }: { x1: number; y1: number; x2: number; y2: number; label: string; lx: number; ly: number; rot?: number }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = (x: number, y: number, dir: number) => `M${x - Math.cos(a * dir + 0.5) * 2.2 * dir} ${y - Math.sin(a * dir + 0.5) * 2.2 * dir}L${x} ${y}L${x - Math.cos(a * dir - 0.5) * 2.2 * dir} ${y - Math.sin(a * dir - 0.5) * 2.2 * dir}`;
  return (
    <g stroke="#efcdaa" strokeWidth=".35" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g filter="url(#hand-drawn)" strokeWidth=".45">
      <path d={`M${x1} ${y1}L${x2} ${y2}`} />
      <path d={head(x2, y2, 1)} />
      <path d={`M${x1 + Math.cos(a + 0.5) * 2.2} ${y1 + Math.sin(a + 0.5) * 2.2}L${x1} ${y1}L${x1 + Math.cos(a - 0.5) * 2.2} ${y1 + Math.sin(a - 0.5) * 2.2}`} />
      </g>
      <text x={lx} y={ly} fill="#efcdaa" stroke="none" fontSize="3.4" textAnchor="middle" transform={rot ? `rotate(${rot} ${lx} ${ly})` : undefined} style={{ fontFamily: "inherit" }}>{label}</text>
    </g>
  );
}

function Circumference({ label }: { label: string }) {
  const r = 44;
  const pt = (deg: number) => [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)];
  const [sx, sy] = pt(92);
  const [ex, ey] = pt(90);
  const t = ((90 + 90) * Math.PI) / 180;
  const barb = (k: number) => `M${ex - Math.cos(t + k) * 2.6} ${ey - Math.sin(t + k) * 2.6}L${ex} ${ey}`;
  return (
    <g>
      <g filter="url(#hand-drawn)" stroke="#efcdaa" strokeWidth=".45" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${sx} ${sy}A${r} ${r} 0 1 1 ${ex} ${ey}`} />
        <path d={`${barb(0.5)}L${ex} ${ey}${barb(-0.5)}`} />
      </g>
      <text x={50} y={3} fill="#efcdaa" fontSize="3.4" textAnchor="middle" style={{ fontFamily: "inherit" }}>{label}</text>
    </g>
  );
}

function Weight({ tip, label }: { tip: string; label: string }) {
  const m = tip.match(/M([\d.]+) ([\d.]+)/)!;
  const [tx, ty] = [Number(m[1]), Number(m[2])];
  return (
    <g>
      <g filter="url(#hand-drawn)" stroke="#efcdaa" strokeWidth=".45" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${tx + 7} ${ty - 12}C${tx + 8} ${ty - 6} ${tx + 5} ${ty - 1} ${tx} ${ty}`} />
        <path d={`M${tx + 2.6} ${ty - 3.4}L${tx} ${ty}L${tx + 3.6} ${ty - 0.4}`} />
      </g>
      <text x={tx + 7} y={ty - 14.5} fill="#efcdaa" fontSize="3.4" textAnchor="middle" style={{ fontFamily: "inherit" }}>{label}</text>
    </g>
  );
}

export function CookieViews({ images, name, weight }: { images: string[]; name: string; weight?: string }) {
  const views = images.slice(0, 3);
  const count = views.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const objectRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = objectRef.current;
    const img = box?.querySelector("img");
    if (!box || !img) return;
    const show = () => box.setAttribute("data-ready", "");
    if (img.complete && img.naturalWidth > 0) show();
    else {
      img.addEventListener("load", show);
      img.addEventListener("error", show);
    }
    const t = setTimeout(show, 5000);
    return () => { clearTimeout(t); img.removeEventListener("load", show); img.removeEventListener("error", show); };
  }, []);

  useEffect(() => {
    if (paused || count < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setIndex((c) => (c + 1) % count), 4500);
    return () => clearTimeout(t);
  }, [index, paused, count]);

  const startX = useRef<number | null>(null);
  function down(e: PointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    startX.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function up(e: PointerEvent<HTMLElement>) {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 40) setIndex((c) => (c + (dx < 0 ? 1 : -1) + count) % count);
  }

  const on = (n: number) => (n === index ? 1 : 0);

  return (
    <section
      className="cookie-explorer cookie-views"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${name} photos`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => { startX.current = null; }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div ref={objectRef} className="cookie-explorer-object">
        {views.map((src, i) => (
          <Image key={src} src={src} alt="" fill priority={i === 0} draggable={false} unoptimized sizes="(max-width: 900px) 100vw, 46vw" style={{ opacity: on(i), transform: `scale(${i === index ? 1 : 0.96}${i === 1 ? ", 1.42" : ""})` }} />
        ))}
      </div>
      <svg className="cookie-views-marks" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <filter id="hand-drawn" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" />
          </filter>
        </defs>
        <g style={{ opacity: on(0) }}>
          <Arrow x1={7} y1={20} x2={7} y2={80} label="10 cm" lx={3.5} ly={50} rot={-90} />
          <Arrow x1={20} y1={94} x2={80} y2={94} label="10 cm" lx={50} ly={99} />
          {weight && <Weight tip="M80 20 82 17" label={weight} />}
        </g>
        <g style={{ opacity: on(1) }}>
          <Arrow x1={92} y1={37.5} x2={92} y2={60.5} label="2 cm" lx={92} ly={67.5} />
        </g>
        <g style={{ opacity: on(2) }}>
          <Circumference label={LABELS[2]} />
        </g>
      </svg>
      {count > 1 && (
        <div className="cookie-views-dots">
          {views.map((_, i) => (
            <button key={i} type="button" className={i === index ? "is-active" : undefined} onClick={() => setIndex(i)} aria-label={`Show view ${i + 1}`} aria-current={i === index} />
          ))}
        </div>
      )}
    </section>
  );
}
