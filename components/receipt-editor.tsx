"use client";

import { useEffect, useState } from "react";
import PremiumSelect from "./premium-select";
import { DatePicker } from "./date-picker";

const CATEGORIES = ["Ingredients", "Packaging", "Equipment", "Printing & marketing", "Fees", "Other"];

export type EditableReceipt = { id: string; date: string | null; supplier: string; total: number | null; category: string; description?: string };
export type ReceiptPatch = { date: string | null; supplier: string; total: number | null; category: string; description: string };

export default function ReceiptEditor({ receipt, onSave, onCancel }: { receipt: EditableReceipt; onSave: (patch: ReceiptPatch) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState<ReceiptPatch>({ date: receipt.date, supplier: receipt.supplier, total: receipt.total, category: receipt.category, description: receipt.description ?? "" });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<ReceiptPatch>) => setDraft((c) => ({ ...c, ...patch }));
  const valid = !!draft.date && draft.total !== null && !!draft.supplier.trim();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel(); }}>
      <form
        className="admin-confirm-modal fin fin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-edit-title"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!valid || saving) return;
          setSaving(true);
          await onSave(draft);
          setSaving(false);
        }}
      >
        <h2 id="receipt-edit-title">Edit receipt</h2>
        <label className="field">
          <span>Supplier</span>
          <input autoFocus placeholder="Supplier" value={draft.supplier} onChange={(x) => set({ supplier: x.target.value })} />
        </label>
        <div className="fin-modal-row">
          <div className="field">
            <span id={`edit-date-label-${receipt.id}`}>Date</span>
            <div className="fin-date"><DatePicker id={`edit-date-${receipt.id}`} value={draft.date ?? ""} onChange={(date) => set({ date: date || null })} /></div>
          </div>
          <label className="field">
            <span>Total</span>
            <input type="number" min="0" step="0.01" placeholder="Total" value={draft.total ?? ""} onChange={(x) => set({ total: x.target.value === "" ? null : Number(x.target.value) })} />
          </label>
        </div>
        <div className="field">
          <span id={`edit-cat-${receipt.id}`}>Category</span>
          <div className="fin-select">
            <PremiumSelect labelId={`edit-cat-${receipt.id}`} value={draft.category} options={CATEGORIES.map((c) => ({ value: c, label: c }))} placeholder="Category" onChange={(category) => set({ category })} />
          </div>
        </div>
        <label className="field">
          <span>Description</span>
          <input placeholder="Short description of the items" maxLength={200} value={draft.description} onChange={(x) => set({ description: x.target.value })} />
        </label>
        <div className="admin-confirm-actions">
          <button type="button" className="btn btn-light" disabled={saving} onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn btn-dark" disabled={!valid || saving}>Save</button>
        </div>
      </form>
    </div>
  );
}
