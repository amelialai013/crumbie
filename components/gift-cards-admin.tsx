"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";

type GiftCard = { id: string; code: string; initialCents: number; balanceCents: number; note: string; disabled: boolean; createdAt: string };

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function GiftCardsAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cards, setCards] = useState<GiftCard[] | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [creating, setCreating] = useState(false);
  const [amountError, setAmountError] = useState("");
  const [copied, setCopied] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/gift-cards")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Unable to load gift cards");
        setCards(data.cards);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load gift cards"));
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".admin-kebab")) setMenuId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function cancel() {
    setAmount("");
    setCode("");
    setNote("");
    setAmountError("");
    setError("");
    onClose();
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!(Number(amount) > 0)) return setAmountError("Enter an amount");
    setCreating(true);
    setError("");
    const res = await fetch("/api/admin/gift-cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: Number(amount), code, note }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setCreating(false);
    if (!res?.ok) return setError(data?.error || "Unable to create gift card");
    setCards((list) => [data.card, ...(list ?? [])]);
    setAmount("");
    setCode("");
    setNote("");
    cancel();
  }

  async function toggle(card: GiftCard) {
    setMenuId(null);
    const res = await fetch("/api/admin/gift-cards", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: card.id, disabled: !card.disabled }) }).catch(() => null);
    if (!res?.ok) return setError("Unable to update gift card");
    setCards((list) => list && list.map((c) => (c.id === card.id ? { ...c, disabled: !c.disabled } : c)));
  }

  async function remove(card: GiftCard) {
    setMenuId(null);
    if (!window.confirm(`Delete gift card ${card.code}? It can no longer be used.`)) return;
    const res = await fetch("/api/admin/gift-cards", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: card.id }) }).catch(() => null);
    if (!res?.ok) return setError("Unable to delete gift card");
    setCards((list) => list && list.filter((c) => c.id !== card.id));
  }

  async function copy(card: GiftCard) {
    await navigator.clipboard?.writeText(card.code).catch(() => null);
    setCopied(card.id);
    window.setTimeout(() => setCopied((current) => (current === card.id ? "" : current)), 1500);
  }

  return (
    <div className="admin-subscribers admin-gift-cards">
      {open && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !creating) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label="Create gift card" onSubmit={create}>
            <div className="admin-modal-header">
              <h2>Create gift card</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={creating} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <label className={`field${amountError ? " has-error" : ""}`}>
                <span>Amount (AUD)</span>
                <input inputMode="decimal" placeholder="50" autoFocus aria-invalid={!!amountError} value={amount} onChange={(e) => { setAmount(e.target.value); setAmountError(""); }} />
                {amountError && <p className="field-error" role="alert">{amountError}</p>}
              </label>
              <label className="field">
                <span>Custom code (optional)</span>
                <input placeholder="Leave blank to generate one" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
              <label className="field">
                <span>Notes (optional)</span>
                <textarea className="gift-notes" placeholder="Who it’s for" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              {error && <p className="field-error" role="alert">{error}</p>}
            </div>
            <div className="admin-newsletter-modal-actions">
              <button className="btn btn-light" type="button" disabled={creating} onClick={() => cancel()}>Cancel</button>
              <button className={`btn btn-dark${creating ? " btn-loading" : ""}`} disabled={creating}>
                {creating && <span className="btn-spinner" aria-hidden="true" />}
                Create gift card
              </button>
            </div>
          </form>
        </div>
      )}
      {error && !open ? <p>{error}</p> : !error && cards === null && <CrumbLoader label="Loading gift cards" />}
      {cards && (
        <table className="table admin-stack-table">
          <thead>
            <tr><th>Code</th><th>Balance</th><th>Note</th><th>Status</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {cards.length ? cards.map((c) => (
              <tr key={c.id}>
                <td data-label="Code"><button type="button" className="co-link" onClick={() => void copy(c)}>{c.code}</button>{copied === c.id && " · Copied"}</td>
                <td data-label="Balance">{money(c.balanceCents)} <small>of {money(c.initialCents)}</small></td>
                <td data-label="Note">{c.note || "—"}</td>
                <td data-label="Status">{c.disabled ? "Disabled" : c.balanceCents <= 0 ? "Used" : "Active"}</td>
                <td className="admin-table-action">
                  <div className="admin-kebab">
                    <button aria-expanded={menuId === c.id} aria-haspopup="menu" aria-label="Gift card actions" className="admin-kebab-trigger" type="button" onClick={() => setMenuId((current) => (current === c.id ? null : c.id))}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                        <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                      </svg>
                    </button>
                    {menuId === c.id && (
                      <div className="admin-kebab-menu" role="menu">
                        <button role="menuitem" type="button" onClick={() => void toggle(c)}>{c.disabled ? "Enable" : "Disable"}</button>
                        <button className="is-danger" role="menuitem" type="button" onClick={() => void remove(c)}>Delete</button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={5}>No gift cards yet.</td></tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
