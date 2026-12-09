"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import PremiumSelect from "./premium-select";

type GiftCard = { id: string; code: string; initialCents: number; balanceCents: number; note: string; disabled: boolean; createdAt: string; purchase?: { buyerName?: string; buyerEmail?: string; forSelf?: boolean; recipientName?: string; recipientEmail?: string; senderName?: string; message?: string; physical?: boolean; address?: string; paymentId?: string; emails?: Array<{ to: string; kind: "recipient" | "buyer"; sentAt: string; ok: boolean; error?: string }> } };

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function GiftCardsAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cards, setCards] = useState<GiftCard[] | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [delivery, setDelivery] = useState<"none" | "email" | "physical">("none");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [message, setMessage] = useState("");
  const [address, setAddress] = useState("");
  const [creating, setCreating] = useState(false);
  const [amountError, setAmountError] = useState("");
  const [copied, setCopied] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const modalOpen = open || !!editId;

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
    setEditId(null);
    setDelivery("none");
    setRecipientName("");
    setRecipientEmail("");
    setSenderName("");
    setMessage("");
    setAddress("");
    onClose();
  }

  function startEdit(card: GiftCard) {
    setMenuId(null);
    setAmount(String(card.initialCents / 100));
    setCode(card.code);
    setNote(card.note);
    setAmountError("");
    setError("");
    setEditId(card.id);
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!(Number(amount) > 0)) return setAmountError("Enter an amount");
    setCreating(true);
    setError("");
    if (editId) {
      const saved = await fetch("/api/admin/gift-cards", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editId, amount: Number(amount), note }) }).catch(() => null);
      const result = await saved?.json().catch(() => null);
      setCreating(false);
      if (!saved?.ok) return setError(result?.error || "Unable to save gift card");
      setCards((list) => list && list.map((c) => (c.id === editId ? result.card : c)));
      return cancel();
    }
    const res = await fetch("/api/admin/gift-cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: Number(amount), code, note, delivery, recipientName, recipientEmail, senderName, message, address }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setCreating(false);
    if (!res?.ok) return setError(data?.error || "Unable to create gift card");
    setCards((list) => [data.card, ...(list ?? [])]);
    cancel();
    if (data.emailError) setError(`Gift card created, but the email failed: ${data.emailError}`);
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
      {modalOpen && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !creating) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit gift card" : "Create gift card"} onSubmit={create}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit gift card" : "Create gift card"}</h2>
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
              {!editId && (
                <div className="field">
                  <span id="gift-delivery-label">Delivery</span>
                  <PremiumSelect labelId="gift-delivery-label" placeholder="Select delivery" value={delivery} options={[{ value: "none", label: "Just create a code" }, { value: "email", label: "Email to recipient" }, { value: "physical", label: "Physical card (post)" }]} onChange={(v) => setDelivery(v as "none" | "email" | "physical")} />
                </div>
              )}
              {!editId && delivery !== "none" && (
                <>
                  <label className="field"><span>Recipient name</span><input maxLength={60} value={recipientName} onChange={(e) => setRecipientName(e.target.value)} autoComplete="off" /></label>
                  {delivery === "email" ? (
                    <label className="field"><span>Recipient email</span><input type="email" maxLength={120} placeholder="name@email.com" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} autoComplete="off" /></label>
                  ) : (
                    <label className="field"><span>Post to</span><textarea className="gift-notes" maxLength={300} placeholder="Street, suburb, state, postcode" value={address} onChange={(e) => setAddress(e.target.value)} /></label>
                  )}
                  <label className="field"><span>From (optional)</span><input maxLength={60} value={senderName} onChange={(e) => setSenderName(e.target.value)} autoComplete="off" /></label>
                  <label className="field"><span>Message (optional)</span><textarea className="gift-notes" maxLength={400} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
                </>
              )}
              <label className="field">
                <span>{editId ? "Code" : "Custom code (optional)"}</span>
                <input placeholder="Leave blank to generate one" autoCapitalize="characters" value={code} disabled={!!editId} onChange={(e) => setCode(e.target.value)} />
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
                {editId ? "Save changes" : delivery === "email" ? "Create and email" : "Create gift card"}
              </button>
            </div>
          </form>
        </div>
      )}
      {(() => {
        const c = cards?.find((card) => card.id === viewId);
        if (!c) return null;
        const p = c.purchase;
        const status = c.disabled ? "Disabled" : c.balanceCents <= 0 ? "Used" : "Active";
        const rows: Array<[string, string]> = [
          ["Code", c.code],
          ["Status", status],
          ["Amount", money(c.initialCents)],
          ["Balance", money(c.balanceCents)],
          ["Purchased", new Date(c.createdAt).toLocaleString("en-AU", { dateStyle: "full", timeStyle: "short" })],
        ];
        if (p?.paymentId) {
          rows.push(["Bought by", p.buyerName || "—"], ["Buyer email", p.buyerEmail || "—"], ["Send to", p.forSelf ? "Me (buyer)" : "Recipient"]);
          if (!p.forSelf) rows.push(["Recipient name", p.recipientName || "—"], ["Recipient email", p.recipientEmail || "—"], ["From (on card)", p.senderName || "—"]);
          rows.push(["Message", p.message || "—"]);
          rows.push(["Card type", p.physical ? "Physical card (posted)" : "Digital card (emailed)"]);
          if (p.physical) rows.push(["Post to", (p.address || "—").replace(/\s*\n\s*/g, ", ")]);
          rows.push(["Payment ID", p.paymentId || "—"]);
          const fmt = (iso: string) => new Date(iso).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
          rows.push(["Emails", p.emails?.length ? p.emails.map((e) => `${e.ok ? "Sent" : "Failed"} to ${e.kind === "buyer" ? "buyer" : p.forSelf ? "buyer" : "recipient"} (${e.to}) · ${fmt(e.sentAt)}${e.ok ? "" : ` — ${e.error || "error"}`}`).join("\n") : "No emails recorded"]);
        } else {
          rows.push(["Source", "Created in admin"]);
          if (p) {
            rows.push(["Card type", p.physical ? "Physical card (posted)" : "Digital card (emailed)"], ["Recipient name", p.recipientName || "—"]);
            if (p.physical) rows.push(["Post to", (p.address || "—").replace(/\s*\n\s*/g, ", ")]);
            else rows.push(["Recipient email", p.recipientEmail || "—"]);
            rows.push(["From (on card)", p.senderName || "—"], ["Message", p.message || "—"]);
            if (p.emails?.length) rows.push(["Emails", p.emails.map((e) => `${e.ok ? "Sent" : "Failed"} to ${e.to}${e.ok ? "" : ` — ${e.error || "error"}`}`).join("\n")]);
          }
        }
        if (c.note) rows.push(["Note", c.note]);
        return (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setViewId(null); }}>
            <div aria-labelledby="gift-view-title" aria-modal="true" className="admin-confirm-modal admin-order-modal" role="dialog">
              <div className="admin-order-head">
                <h2 id="gift-view-title">Gift card</h2>
                <button className="btn btn-light admin-order-close" type="button" aria-label="Close modal" title="Close" onClick={() => setViewId(null)}>
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
                </button>
              </div>
              <div className="admin-order-scroll">
                <dl className="admin-order-details">
                  {rows.map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{value}</dd></div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        );
      })()}
      {error && !modalOpen ? <p>{error}</p> : !error && cards === null && <CrumbLoader label="Loading gift cards" />}
      {cards && (
        <table className="table admin-stack-table">
          <thead>
            <tr><th>Code</th><th>Balance</th><th>Collection</th><th>Bought by</th><th>Send to</th><th>Status</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {cards.length ? cards.map((c) => (
              <tr key={c.id}>
                <td data-label="Code" style={{ whiteSpace: "nowrap" }}><button type="button" className="co-link" style={{ display: "inline", width: "auto" }} onClick={() => void copy(c)}>{c.code}</button>
                  <svg role="img" aria-label={copied === c.id ? "Copied" : undefined} aria-hidden={copied === c.id ? undefined : true} viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ display: "inline-block", marginLeft: 8, verticalAlign: "middle", visibility: copied === c.id ? "visible" : "hidden" }}><rect x="7" y="7" width="9" height="9" rx="1.5" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg></td>
                <td data-label="Balance">{money(c.balanceCents)} of {money(c.initialCents)}</td>
                <td data-label="Collection">{c.purchase?.physical ? "Postage" : c.purchase && (c.purchase.recipientEmail || c.purchase.forSelf) ? "Digital" : "Admin"}</td>
                <td data-label="Bought by">{c.purchase?.buyerName || "—"}</td>
                <td data-label="Send to">{!c.purchase ? "—" : c.purchase.paymentId && c.purchase.forSelf ? "Buyer" : "Recipient"}</td>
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
                        <button role="menuitem" type="button" onClick={() => { setMenuId(null); setViewId(c.id); }}>View</button>
                        {!c.purchase && <button role="menuitem" type="button" onClick={() => startEdit(c)}>Edit</button>}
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
