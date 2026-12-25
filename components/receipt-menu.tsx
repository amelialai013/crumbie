"use client";

import { useEffect, useRef, useState } from "react";

export default function ReceiptMenu({ onEdit, onDelete, onView, onRetry }: { onRetry?: () => void; onEdit?: () => void; onDelete?: () => void; onView?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOpen(false);
        return;
      }
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="admin-kebab" ref={ref}>
      <button aria-expanded={open} aria-haspopup="menu" aria-label={onView ? "Sale actions" : "Receipt actions"} className="admin-kebab-trigger" type="button" onClick={() => setOpen((v) => !v)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
          <circle cx="12" cy="5" r="1.8" fill="currentColor" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
          <circle cx="12" cy="19" r="1.8" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="admin-kebab-menu" role="menu">
          {onView && <button role="menuitem" type="button" onClick={() => { setOpen(false); onView(); }}>View order</button>}
          {onEdit && <button role="menuitem" type="button" onClick={() => { setOpen(false); onEdit(); }}>Edit</button>}
          {onRetry && <button role="menuitem" type="button" onClick={() => { setOpen(false); onRetry(); }}>Retry</button>}
          {onDelete && <button className="is-danger" role="menuitem" type="button" onClick={() => { setOpen(false); onDelete(); }}>Delete</button>}
        </div>
      )}
    </div>
  );
}
