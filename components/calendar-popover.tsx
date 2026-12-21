"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const pad = (n: number) => String(n).padStart(2, "0");

export function CalendarPopover({
  value,
  min,
  onSelect,
  onClose,
}: {
  value: string;
  min?: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [view, setView] = useState(() => {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
    const base = match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : new Date();
    return { y: base.getFullYear(), m: base.getMonth() };
  });

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current?.parentElement;
      const cal = ref.current;
      if (!anchor || !cal) return;
      const rect = anchor.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = cal;
      const left = Math.max(8, Math.min(rect.right - 8 - w, window.innerWidth - w - 8));
      const below = rect.bottom + 6;
      const top = below + h > window.innerHeight - 8 && rect.top - 6 - h > 8 ? rect.top - 6 - h : below;
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, []);

  useEffect(() => {
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.parentElement?.contains(target)) return;
      onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [onClose]);

  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const selected = value.split("-").map(Number);
  const shift = (delta: number) =>
    setView((current) => {
      const d = new Date(current.y, current.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  return (
    <>
      <span ref={anchorRef} hidden />
      {createPortal(
    <div className="admin-dmy-cal" ref={ref} role="dialog" aria-label="Choose date" style={{ position: "fixed", right: "auto", bottom: "auto", zIndex: 10000, top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}>
      <div className="admin-dmy-cal-head">
        <strong>{first.toLocaleString("en-AU", { month: "long", year: "numeric" })}</strong>
        <button type="button" aria-label="Previous month" disabled={Boolean(min) && `${view.y}-${pad(view.m + 1)}` <= (min as string).slice(0, 7)} onClick={() => shift(-1)}>‹</button>
        <button type="button" aria-label="Next month" onClick={() => shift(1)}>›</button>
      </div>
      <div className="admin-dmy-cal-grid">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((day) => <span key={day} className="admin-dmy-cal-dow">{day}</span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`b${index}`} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const iso = `${view.y}-${pad(view.m + 1)}-${pad(day)}`;
          const isSelected = selected[0] === view.y && selected[1] === view.m + 1 && selected[2] === day;
          return (
            <button
              key={day}
              type="button"
              className={isSelected ? "is-selected" : undefined}
              disabled={Boolean(min) && iso < (min as string)}
              onClick={() => onSelect(iso)}
            >{day}</button>
          );
        })}
      </div>
    </div>,
        document.body,
      )}
    </>
  );
}
