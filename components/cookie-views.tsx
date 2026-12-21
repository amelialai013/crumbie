"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";


function Arrow({ x1, y1, x2, y2, label, lx, ly, rot = 0 }: { x1: number; y1: number; x2: number; y2: number; label: string; lx: number; ly: number; rot?: number }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = (x: number, y: number, dir: number) => `M${x - Math.cos(a * dir + 0.5) * 2.2 * dir} ${y - Math.sin(a * dir + 0.5) * 2.2 * dir}L${x} ${y}L${x - Math.cos(a * dir - 0.5) * 2.2 * dir} ${y - Math.sin(a * dir - 0.5) * 2.2 * dir}`;
  return (
    <g stroke="#efcdaa" strokeWidth=".35" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth=".45">
      <path d={`M${x1} ${y1}L${x2} ${y2}`} />
      <path d={head(x2, y2, 1)} />
      <path d={`M${x1 + Math.cos(a + 0.5) * 2.2} ${y1 + Math.sin(a + 0.5) * 2.2}L${x1} ${y1}L${x1 + Math.cos(a - 0.5) * 2.2} ${y1 + Math.sin(a - 0.5) * 2.2}`} />
      </g>
      <text x={lx} y={ly} fill="#efcdaa" stroke="none" fontSize="3.4" textAnchor="middle" transform={rot ? `rotate(${rot} ${lx} ${ly})` : undefined} style={{ fontFamily: "inherit" }}>{label}</text>
    </g>
  );
}

function Weight({ tip, label }: { tip: string; label: string }) {
  const m = tip.match(/M([\d.]+) ([\d.]+)/)!;
  const [tx, ty] = [Number(m[1]), Number(m[2])];
  return (
    <g>
      <g stroke="#efcdaa" strokeWidth=".45" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${tx + 7} ${ty - 12}C${tx + 8} ${ty - 6} ${tx + 5} ${ty - 1} ${tx} ${ty}`} />
        <path d={`M${tx + 2.6} ${ty - 3.4}L${tx} ${ty}L${tx + 3.6} ${ty - 0.4}`} />
      </g>
      <text x={tx + 7} y={ty - 14.5} fill="#efcdaa" fontSize="3.4" textAnchor="middle" style={{ fontFamily: "inherit" }}>{label}</text>
    </g>
  );
}

export function CookieViews({ images, name, weight }: { images: string[]; name: string; weight?: string }) {
  const [top, side] = images;
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const boxes = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(".cookie-explorer-object") ?? []);
    const cleanups = boxes.map((box) => {
      const img = box.querySelector("img");
      const show = () => box.setAttribute("data-ready", "");
      if (!img || (img.complete && img.naturalWidth > 0)) show();
      else {
        img.addEventListener("load", show);
        img.addEventListener("error", show);
      }
      const t = setTimeout(show, 5000);
      return () => { clearTimeout(t); img?.removeEventListener("load", show); img?.removeEventListener("error", show); };
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  return (
    <div ref={rootRef} className="cookie-views-stack">
      {top && (
        <section className="cookie-explorer cookie-views" aria-label={`${name} from above`}>
          <div className="cookie-explorer-object">
            <Image src={top} alt={`${name}, bird's eye view`} fill priority draggable={false} unoptimized sizes="(max-width: 900px) 100vw, 46vw" style={{ transform: "scale(1, 1.2)" }} />
          </div>
          <svg className="cookie-views-marks" viewBox="0 0 100 100" aria-hidden="true">
            <Defs />
            <Arrow x1={7} y1={20} x2={7} y2={80} label="10 cm" lx={3.5} ly={50} rot={-90} />
            <Arrow x1={20} y1={94} x2={80} y2={94} label="10 cm" lx={50} ly={99} />
            {weight && <Weight tip="M80 20 82 17" label={weight} />}
          </svg>
        </section>
      )}
      {side && (
        <section className="cookie-explorer cookie-views cookie-views-side" aria-label={`${name} from the side`}>
          <div className="cookie-explorer-object">
            <Image src={side} alt={`${name}, side-on view`} fill draggable={false} unoptimized sizes="(max-width: 900px) 100vw, 46vw" style={{ transform: "scale(1, 1.2)" }} />
          </div>
          <svg className="cookie-views-marks" viewBox="0 20 100 60" aria-hidden="true">
            <Defs />
            <Arrow x1={94.5} y1={37.9} x2={94.5} y2={60.1} label="2 cm" lx={94.5} ly={67.5} />
          </svg>
        </section>
      )}
    </div>
  );
}

function Defs() {
  return (
    <defs>
      <filter id="hand-drawn" filterUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
        <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="1" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="0.7" />
      </filter>
    </defs>
  );
}
