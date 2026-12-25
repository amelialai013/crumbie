"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import PremiumSelect from "./premium-select";

type Discount = { id: string; code: string; kind: "percent" | "amount"; value: number; description: string; active: boolean; createdAt: string; redeemed?: number };

const label = (d: Pick<Discount, "kind" | "value">) => (d.kind === "percent" ? `${d.value}% off` : `$${d.value.toFixed(d.value % 1 ? 2 : 0)} off`);

export default function DiscountsAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [discounts, setDiscounts] = useState<Discount[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [description, setDescription] = useState("");
  const [valueError, setValueError] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const modalOpen = open || !!editId;

  useEffect(() => {
    fetch("/api/admin/discounts")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Unable to load discounts");
        setDiscounts(data.discounts);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load discounts"));
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".admin-kebab")) setMenuId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function cancel() {
    setCode("");
    setKind("percent");
    setValue("");
    setDescription("");
    setValueError("");
    setError("");
    setEditId(null);
    onClose();
  }

  function startEdit(d: Discount) {
    setMenuId(null);
    setCode(d.code);
    setKind(d.kind);
    setValue(String(d.value));
    setDescription(d.description);
    setValueError("");
    setError("");
    setEditId(d.id);
  }

  async function send(method: string, body: object) {
    const res = await fetch("/api/admin/discounts", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    return { ok: !!res?.ok, data };
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const n = Number(value);
    if (!(n > 0)) return setValueError("Enter a discount amount");
    if (kind === "percent" && n > 100) return setValueError("A percentage can't be more than 100");
    setSaving(true);
    setError("");
    const { ok, data } = editId ? await send("PATCH", { id: editId, kind, value: n, description }) : await send("POST", { code, kind, value: n, description });
    setSaving(false);
    if (!ok) return setError(data?.error || "Unable to save discount");
    setDiscounts((list) => (editId ? list && list.map((d) => (d.id === editId ? { ...data.discount, redeemed: d.redeemed } : d)) : [data.discount, ...(list ?? [])]));
    cancel();
  }

  async function toggle(d: Discount) {
    setMenuId(null);
    const { ok, data } = await send("PATCH", { id: d.id, active: !d.active });
    if (!ok) return setError(data?.error || "Unable to update discount");
    setDiscounts((list) => list && list.map((x) => (x.id === d.id ? { ...x, active: !d.active } : x)));
  }

  async function remove(d: Discount) {
    setMenuId(null);
    if (!window.confirm(`Delete discount ${d.code}? It can no longer be used.`)) return;
    const { ok, data } = await send("DELETE", { id: d.id });
    if (!ok) return setError(data?.error || "Unable to delete discount");
    setDiscounts((list) => list && list.filter((x) => x.id !== d.id));
  }

  async function copy(d: Discount) {
    await navigator.clipboard?.writeText(d.code).catch(() => null);
    setCopied(d.id);
    window.setTimeout(() => setCopied((current) => (current === d.id ? "" : current)), 1500);
  }

  const visible = (discounts ?? []).filter((d) => filter === "all" || (filter === "active" ? d.active : !d.active));

  return (
    <div className="admin-subscribers admin-discounts">
      {modalOpen && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit discount" : "Create discount"} onSubmit={save}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit discount" : "Create discount"}</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={saving} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <label className="field">
                <span>Code</span>
                <input placeholder="Leave blank to generate one" autoCapitalize="characters" maxLength={20} autoFocus={!editId} value={code} disabled={!!editId} onChange={(e) => setCode(e.target.value)} />
              </label>
              <div className="field">
                <span id="discount-kind-label">Discount type</span>
                <PremiumSelect labelId="discount-kind-label" placeholder="Select type" value={kind} options={[{ value: "percent", label: "Percentage (%)" }, { value: "amount", label: "Dollar amount ($)" }]} onChange={(v) => setKind(v as "percent" | "amount")} />
              </div>
              <label className={`field${valueError ? " has-error" : ""}`}>
                <span>{kind === "percent" ? "Percent off" : "Dollars off (AUD)"}</span>
                <input inputMode="decimal" placeholder={kind === "percent" ? "10" : "5"} aria-invalid={!!valueError} autoFocus={!!editId} value={value} onChange={(e) => { setValue(e.target.value); setValueError(""); }} />
                {valueError && <p className="field-error" role="alert">{valueError}</p>}
              </label>
              <label className="field">
                <span>Description</span>
                <textarea className="gift-notes" placeholder="What this discount is for" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
              </label>
              {error && <p className="field-error" role="alert">{error}</p>}
            </div>
            <div className="admin-newsletter-modal-actions">
              <button className="btn btn-light" type="button" disabled={saving} onClick={() => cancel()}>Cancel</button>
              <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} disabled={saving}>
                {saving && <span className="btn-spinner" aria-hidden="true" />}
                {editId ? "Save changes" : "Create discount"}
              </button>
            </div>
          </form>
        </div>
      )}
      {error && !modalOpen ? <p>{error}</p> : !error && discounts === null && <CrumbLoader label="Loading discounts" />}
      {discounts && (
        <>
          <div className="admin-enquiry-filters">
            <div className="admin-enquiry-filter">
              <span id="discount-filter-label">Status</span>
              <PremiumSelect labelId="discount-filter-label" value={filter} options={[{ value: "all", label: "All discounts" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} placeholder="All discounts" onChange={setFilter} />
            </div>
          </div>
          <table className="table admin-stack-table">
            <thead>
              <tr><th>Code</th><th>Discount</th><th>Description</th><th>Used</th><th>Status</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {visible.length ? visible.map((d) => (
                <tr key={d.id}>
                  <td data-label="Code" style={{ whiteSpace: "nowrap" }}><button type="button" className="co-link" style={{ display: "inline", width: "auto" }} onClick={() => void copy(d)}>{d.code}</button>
                    <svg role="img" aria-label={copied === d.id ? "Copied" : undefined} aria-hidden={copied === d.id ? undefined : true} viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ display: "inline-block", marginLeft: 8, verticalAlign: "middle", visibility: copied === d.id ? "visible" : "hidden" }}><rect x="7" y="7" width="9" height="9" rx="1.5" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg></td>
                  <td data-label="Discount">{label(d)}</td>
                  <td data-label="Description">{d.description || "—"}</td>
                  <td data-label="Used">{d.redeemed ?? 0}</td>
                  <td data-label="Status">{d.active ? "Active" : "Inactive"}</td>
                  <td className="admin-table-action">
                    <div className="admin-kebab">
                      <button aria-expanded={menuId === d.id} aria-haspopup="menu" aria-label="Discount actions" className="admin-kebab-trigger" type="button" onClick={() => setMenuId((current) => (current === d.id ? null : d.id))}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                          <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                          <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                        </svg>
                      </button>
                      {menuId === d.id && (
                        <div className="admin-kebab-menu" role="menu">
                          <button role="menuitem" type="button" onClick={() => startEdit(d)}>Edit</button>
                          <button role="menuitem" type="button" onClick={() => void toggle(d)}>{d.active ? "Deactivate" : "Activate"}</button>
                          <button className="is-danger" role="menuitem" type="button" onClick={() => void remove(d)}>Delete</button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={6}>{discounts.length ? "No discounts match this filter" : "No discounts yet"}</td></tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
