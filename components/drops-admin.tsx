"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import { formatAdminDate } from "@/lib/format-date";

type OrderOpt = { id: string; date: string; who: string; description?: string; amount: number };
type ReceiptOpt = { id: string; date: string; supplier: string; description?: string; amount: number };
type Drop = { id: string; name: string; orderIds: string[]; receiptIds: string[]; revenue: number; costs: number; profit: number };
type Data = { drops: Drop[]; orders: OrderOpt[]; receipts: ReceiptOpt[] };

const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type PaneRow = { id: string; label: string; sub?: string; date: string; amount: number };

const STEPS = ["Name", "Sales", "Receipts", "Result"];

function PickStep({ noun, label, rows, selected, onChange }: { noun: string; label: string; rows: PaneRow[]; selected: Set<string>; onChange: (s: Set<string>) => void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = rows.filter((r) => !q || `${r.label} ${r.date ? formatAdminDate(r.date) : ""}`.toLowerCase().includes(q));
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const total = rows.filter((r) => selected.has(r.id)).reduce((sum, r) => sum + r.amount, 0);

  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  }

  function toggleAll() {
    const next = new Set(selected);
    for (const r of visible) allSelected ? next.delete(r.id) : next.add(r.id);
    onChange(next);
  }

  return (
    <div className="field drop-pick">
      <span>{selected.size} selected · {money(total)}</span>
      <input type="search" placeholder={`Search ${noun}`} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="drop-pick-box">
        <div className="drop-pick-head">
          <table className="drop-table">
            <thead>
            <tr>
              <th className="drop-check">
                <input
                  className="admin-bulk-check"
                  type="checkbox"
                  aria-label={`Select all ${noun}`}
                  disabled={!visible.length}
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = !allSelected && visible.some((r) => selected.has(r.id)); }}
                  onChange={toggleAll}
                />
              </th>
              <th>{label}</th>
              <th className="drop-date">Date / amount</th>
            </tr>
            </thead>
          </table>
        </div>
        <div className="drop-pick-list">
          <table className="drop-table">
          <tbody>
            {visible.length ? visible.map((r) => (
              <tr key={r.id} className={selected.has(r.id) ? "is-selected" : undefined} onClick={() => toggle(r.id)}>
                <td className="drop-check"><input type="checkbox" className="admin-bulk-check" aria-label={`Select ${r.label}`} checked={selected.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} /></td>
                <td>{r.label}{r.sub ? <small className="drop-sub">{r.sub}</small> : null}</td>
                <td className="drop-date">{r.date ? formatAdminDate(r.date) : "—"}<small className="drop-sub">{money(r.amount)}</small></td>
              </tr>
            )) : <tr><td colSpan={3}>No {noun} found</td></tr>}
          </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function DropsAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [orderIds, setOrderIds] = useState<Set<string>>(new Set());
  const [receiptIds, setReceiptIds] = useState<Set<string>>(new Set());
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const modalOpen = open || !!editId;

  useEffect(() => {
    fetch("/api/admin/drops")
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error || "Unable to load sales events");
        setData(body);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load sales events"));
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".admin-kebab")) setMenuId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function cancel() {
    setEditId(null);
    setName("");
    setNameError("");
    setError("");
    setOrderIds(new Set());
    setReceiptIds(new Set());
    setStep(0);
    onClose();
  }

  function startEdit(d: Drop) {
    setMenuId(null);
    setName(d.name);
    setOrderIds(new Set(d.orderIds));
    setReceiptIds(new Set(d.receiptIds));
    setEditId(d.id);
  }

  async function send(method: string, body: object) {
    const res = await fetch("/api/admin/drops", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok) {
      setError(json?.error || "Something went wrong");
      return false;
    }
    setData(json);
    return true;
  }

  function goTo(i: number) {
    if (i > 0 && !name.trim()) return setNameError("Enter a name for this sales event");
    setStep(i);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setStep(0);
      return setNameError("Enter a name for this sales event");
    }
    if (step < STEPS.length - 1) return setStep(step + 1);
    setSaving(true);
    setError("");
    const payload = { name, orderIds: [...orderIds], receiptIds: [...receiptIds] };
    const ok = await send(editId ? "PATCH" : "POST", editId ? { id: editId, ...payload } : payload);
    setSaving(false);
    if (ok) cancel();
  }

  async function remove(d: Drop) {
    setMenuId(null);
    if (!window.confirm(`Delete the sales event "${d.name}"? Your sales and receipts won't be affected.`)) return;
    await send("DELETE", { id: d.id });
  }

  const otherDrops = (data?.drops ?? []).filter((d) => d.id !== editId);
  const takenOrders = new Set(otherDrops.flatMap((d) => d.orderIds));
  const takenReceipts = new Set(otherDrops.flatMap((d) => d.receiptIds));
  const orders = (data?.orders ?? []).filter((o) => !takenOrders.has(o.id));
  const receipts = (data?.receipts ?? []).filter((r) => !takenReceipts.has(r.id));
  const selectedRevenue = orders.filter((o) => orderIds.has(o.id)).reduce((s, o) => s + o.amount, 0);
  const selectedCosts = receipts.filter((r) => receiptIds.has(r.id)).reduce((s, r) => s + r.amount, 0);
  const selectedProfit = selectedRevenue - selectedCosts;
  const stepTitle = ["Name your sales event", "Choose the sales", "Add the costs", "Your result"];
  const stepHint = ["Something you'll recognise later, like a market day or a release.", "Tick every order that belongs to this sales event.", "Tick every receipt you spent on for this sales event.", "Revenue minus costs for this sales event."];

  return (
    <div className="admin-subscribers admin-drops">
      {modalOpen && data && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit sales event" : "Create sales event"} onSubmit={save}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit sales event" : "Create sales event"}</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={saving} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <p className="drop-step-label">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
              {step === 0 && (
                <label className={`field${nameError ? " has-error" : ""}`}>
                  <span>Name</span>
                  <input placeholder="Event name" maxLength={80} autoFocus value={name} aria-invalid={!!nameError} onChange={(e) => { setName(e.target.value); setNameError(""); }} />
                  {nameError && <p className="field-error" role="alert">{nameError}</p>}
                </label>
              )}
              {step === 1 && <PickStep noun="sales" label="Customer / source" rows={orders.map((o) => ({ id: o.id, label: o.who || "Order", sub: o.description, date: o.date, amount: o.amount }))} selected={orderIds} onChange={setOrderIds} />}
              {step === 2 && <PickStep noun="receipts" label="Supplier" rows={receipts.map((r) => ({ id: r.id, label: r.supplier || "Receipt", sub: r.description, date: r.date, amount: r.amount }))} selected={receiptIds} onChange={setReceiptIds} />}
              {step === 3 && (
                <div className="field drop-pick">
                  <div className="drop-pick-box">
                    <table className="drop-table drop-summary">
                      <thead><tr><th>Summary</th><th>Count</th><th className="drop-amount">Amount</th></tr></thead>
                      <tbody>
                        <tr><td>Sales</td><td>{orderIds.size}</td><td className="drop-amount">{money(selectedRevenue)}</td></tr>
                        <tr><td>Costs</td><td>{receiptIds.size}</td><td className="drop-amount">{money(selectedCosts)}</td></tr>
                      </tbody>
                      <tfoot><tr><td>{selectedProfit < 0 ? "Loss" : "Profit"}</td><td /><td className="drop-amount">{money(Math.abs(selectedProfit))}</td></tr></tfoot>
                    </table>
                  </div>
                </div>
              )}
              {error && <p className="field-error" role="alert">{error}</p>}
            </div>
            <div className="admin-newsletter-modal-actions">
              {step > 0 ? <button className="btn btn-light" type="button" disabled={saving} onClick={() => setStep(step - 1)}>Back</button> : <button className="btn btn-light" type="button" disabled={saving} onClick={() => cancel()}>Cancel</button>}
              <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} disabled={saving}>
                {saving && <span className="btn-spinner" aria-hidden="true" />}
                {step < STEPS.length - 1 ? "Next" : editId ? "Save changes" : "Create sales event"}
              </button>
            </div>
          </form>
        </div>
      )}
      {error && !modalOpen ? <p>{error}</p> : !error && !data && <CrumbLoader label="Loading sales events" />}
      {data && (
        <table className="table admin-stack-table">
          <thead>
            <tr><th>Sales event</th><th>Revenue</th><th>Costs</th><th>Result</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {data.drops.length ? data.drops.map((d) => (
              <tr key={d.id}>
                <td data-label="Sales event">{d.name}</td>
                <td data-label="Revenue">{money(d.revenue)} <span className="drop-count">({d.orderIds.length})</span></td>
                <td data-label="Costs">{money(d.costs)} <span className="drop-count">({d.receiptIds.length})</span></td>
                <td data-label="Result" className={d.profit < 0 ? "drop-loss" : "drop-profit"}>{d.profit < 0 ? "−" : "+"}{money(Math.abs(d.profit))}</td>
                <td className="admin-table-action">
                  <div className="admin-kebab">
                    <button aria-expanded={menuId === d.id} aria-haspopup="menu" aria-label="Sales event actions" className="admin-kebab-trigger" type="button" onClick={() => setMenuId((c) => (c === d.id ? null : d.id))}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                        <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                      </svg>
                    </button>
                    {menuId === d.id && (
                      <div className="admin-kebab-menu" role="menu">
                        <button role="menuitem" type="button" onClick={() => startEdit(d)}>Edit</button>
                        <button className="is-danger" role="menuitem" type="button" onClick={() => void remove(d)}>Delete</button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={7}>No sales events yet</td></tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
