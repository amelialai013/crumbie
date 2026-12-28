"use client";

import { useEffect, useRef, useState } from "react";
import CrumbLoader from "./crumb-loader";
import SearchInput from "./search-input";
import PremiumSelect from "./premium-select";

type Unit = "g" | "each";
type Stock = { id: string; name: string; supplier: string; brand?: string; unit?: Unit; packSize: number; packPrice: number; notes: string };
type Form = { unit: Unit; name: string; supplier: string; brand: string; packSize: string; packPrice: string; notes: string };

const titleCase = (v: string) => v.replace(/(^|[\s(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
const empty: Form = { unit: "g", name: "", supplier: "", brand: "", packSize: "", packPrice: "", notes: "" };
const money = (n: number) => `$${n.toFixed(2)}`;
const perKg = (s: Pick<Stock, "packSize" | "packPrice">) => (s.packSize > 0 ? (s.packPrice / s.packSize) * 1000 : null);

export default function IngredientsAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<Stock[] | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState<Form>(empty);
  const [link, setLink] = useState("");
  const [saving, setSaving] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("az");
  const fileRef = useRef<HTMLInputElement>(null);
  const modalOpen = open || !!editId;
  const visible = items?.filter((i) => `${i.name} ${i.supplier} ${i.brand ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, "en", { sensitivity: "base" });
    if (sort === "az") return byName;
    if (sort === "za") return -byName;
    const key = sort.startsWith("price") ? (x: Stock) => x.packPrice : (x: Stock) => perKg(x) ?? 0;
    return (sort.endsWith("high") ? key(b) - key(a) : key(a) - key(b)) || byName;
  });

  useEffect(() => {
    fetch("/api/admin/ingredients")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Unable to load ingredients");
        setItems(data.ingredients);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load ingredients"));
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".admin-kebab")) setMenuId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function cancel() {
    setForm(empty);
    setLink("");
    setError("");
    setEditId(null);
    onClose();
  }

  function startEdit(i: Stock) {
    setMenuId(null);
    setForm({ unit: i.unit ?? "g", name: i.name, supplier: i.supplier, brand: i.brand ?? "", packSize: String(i.packSize), packPrice: String(i.packPrice), notes: i.notes });
    setError("");
    setEditId(i.id);
  }

  async function send(method: string, body: object) {
    const res = await fetch("/api/admin/ingredients", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    return { ok: !!res?.ok, data: await res?.json().catch(() => null) };
  }

  async function scan(file: File | undefined | null) {
    if (!file || scanning) return;
    setScanning(true);
    setError("");
    const body = new FormData();
    body.set("image", file);
    const res = await fetch("/api/admin/ingredients/scan", { method: "POST", body }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setScanning(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!res?.ok) return setError(data?.error || "Unable to read the image");
    setForm((f) => ({ ...f, name: titleCase(data.name || f.name), supplier: data.supplier || f.supplier, brand: data.brand || f.brand, packSize: data.packSize || f.packSize, packPrice: data.packPrice || f.packPrice, notes: data.notes || f.notes }));
  }

  async function fromLink() {
    if (scanning) return;
    setScanning(true);
    setError("");
    const res = await fetch("/api/admin/ingredients/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setScanning(false);
    if (!res?.ok) return setError(data?.error || "Unable to read that link");
    setForm((f) => ({ ...f, name: titleCase(data.name || f.name), supplier: data.supplier || f.supplier, brand: data.brand || f.brand, packSize: data.packSize || f.packSize, packPrice: data.packPrice || f.packPrice, notes: data.notes || f.notes }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const { ok, data } = await send("PUT", { id: editId ?? undefined, ...form });
    setSaving(false);
    if (!ok) return setError(data?.error || "Unable to save ingredient");
    setItems(data.ingredients);
    cancel();
  }

  async function remove(i: Stock) {
    setMenuId(null);
    if (!window.confirm(`Delete ${i.name}? Recipes keep their last known cost for it.`)) return;
    const { ok, data } = await send("DELETE", { id: i.id });
    if (!ok) return setError(data?.error || "Unable to delete ingredient");
    setItems(data.ingredients);
  }

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const previewKg = perKg({ packSize: Number(form.packSize), packPrice: Number(form.packPrice) });

  return (
    <div className="admin-subscribers admin-ingredients">
      {modalOpen && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit ingredient" : "Create ingredient"} onSubmit={save} onPaste={(e) => { const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/")); if (img) { e.preventDefault(); void scan(img); } }}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit ingredient" : "Create ingredient"}</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={saving} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void scan(e.target.files?.[0])} />
              <button type="button" className="btn btn-light admin-ingredient-scan" disabled={scanning || saving} onClick={() => fileRef.current?.click()}>
                {scanning ? "Reading image…" : "Upload screenshot"}
              </button>
              <div className="admin-ingredient-link">
                <label className="field"><input type="url" inputMode="url" placeholder="Or paste a product link" aria-label="Product link" value={link} disabled={scanning || saving} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (link.trim()) void fromLink(); } }} /></label>
                <button type="button" className="btn btn-light" disabled={scanning || saving || !link.trim()} onClick={() => void fromLink()}>Generate</button>
              </div>
              <div className="admin-ingredient-divider" role="separator" style={{ display: "block", height: 1, width: "100%", background: "rgba(239,205,170,.4)", margin: "6px 0 10px" }} />
              <label className="field"><span>Name</span><input placeholder="Unsalted Butter" maxLength={60} autoFocus value={form.name} onChange={(e) => set({ name: titleCase(e.target.value) })} /></label>
              <label className="field"><span>Supplier</span><input placeholder="ALDI" maxLength={80} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} /></label>
              <label className="field"><span>Brand</span><input placeholder="Western Star" maxLength={80} value={form.brand} onChange={(e) => set({ brand: e.target.value })} /></label>
              <div className="field">
                <span id="ingredient-unit">Measure by</span>
                <PremiumSelect labelId="ingredient-unit" placeholder="Grams" value={form.unit} options={[{ value: "g", label: "Grams" }, { value: "each", label: "Units" }]} onChange={(v) => set({ unit: v === "each" ? "each" : "g" })} />
              </div>
              <label className="field"><span>{form.unit === "each" ? "Units in pack (e.g. 12 eggs)" : "Pack size (grams)"}</span><input placeholder={form.unit === "each" ? "12" : "250"} inputMode="decimal" value={form.packSize} onChange={(e) => set({ packSize: e.target.value })} /></label>
              <label className="field"><span>Pack price ($)</span><input placeholder="3.99" inputMode="decimal" value={form.packPrice} onChange={(e) => set({ packPrice: e.target.value })} /></label>
              {previewKg != null && form.packPrice !== "" && <p className="drop-step-label">Works out to {form.unit === "each" ? `${money(previewKg / 1000)} per unit` : `${money(previewKg)} per kg`}.</p>}
              <label className="field"><span>Notes</span><textarea className="gift-notes" placeholder="Optional" maxLength={200} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
              {error && <p className="field-error" role="alert">{error}</p>}
            </div>
            <div className="admin-newsletter-modal-actions">
              <button className="btn btn-light" type="button" disabled={saving} onClick={() => cancel()}>Cancel</button>
              <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} disabled={saving}>
                {saving && <span className="btn-spinner" aria-hidden="true" />}
                {editId ? "Save changes" : "Create ingredient"}
              </button>
            </div>
          </form>
        </div>
      )}
      {error && !modalOpen ? <p>{error}</p> : !error && items === null && <CrumbLoader label="Loading ingredients" />}
      {items && (
        <>
          <div className="field admin-orders-search">
            <label htmlFor="ingredient-search">Search</label>
            <SearchInput id="ingredient-search" placeholder="Ingredient, supplier or brand" value={query} onChange={setQuery} />
          </div>
          <div className="admin-enquiry-filters">
            <div className="admin-enquiry-filter">
              <span id="ingredient-sort">Sort by</span>
              <PremiumSelect labelId="ingredient-sort" placeholder="A to Z" value={sort} options={[{ value: "az", label: "A to Z" }, { value: "za", label: "Z to A" }, { value: "price-high", label: "Price: high to low" }, { value: "price-low", label: "Price: low to high" }, { value: "cost-high", label: "Cost per kg / unit: high to low" }, { value: "cost-low", label: "Cost per kg / unit: low to high" }]} onChange={setSort} />
            </div>
            {(sort !== "az" || query) && <button type="button" className="admin-filter-reset" onClick={() => { setSort("az"); setQuery(""); }}>Reset filters</button>}
          </div>
        </>
      )}
      {visible && (
        <table className="table admin-stack-table admin-ingredients-table">
          <thead>
            <tr><th>Ingredient</th><th>Supplier</th><th>Brand</th><th>Price</th><th>Cost per kg / unit</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {visible && visible.length ? visible.map((i) => (
              <tr key={i.id}>
                <td data-label="Ingredient">{titleCase(i.name)}</td>
                <td data-label="Supplier">{i.supplier || "—"}</td>
                <td data-label="Brand">{i.brand || "—"}</td>
                <td data-label="Price">{money(i.packPrice)}</td>
                <td data-label="Cost per kg / unit">{i.unit === "each" ? `${money((perKg(i) ?? 0) / 1000)} / unit` : `${money(perKg(i) ?? 0)} / kg`}</td>
                <td className="admin-table-action">
                  <div className="admin-kebab">
                    <button aria-expanded={menuId === i.id} aria-haspopup="menu" aria-label="Ingredient actions" className="admin-kebab-trigger" type="button" onClick={() => setMenuId((current) => (current === i.id ? null : i.id))}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                        <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                        <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                      </svg>
                    </button>
                    {menuId === i.id && (
                      <div className="admin-kebab-menu" role="menu">
                        <button role="menuitem" type="button" onClick={() => startEdit(i)}>Edit</button>
                        <button className="is-danger" role="menuitem" type="button" onClick={() => void remove(i)}>Delete</button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={6}>{query.trim() ? "No matching ingredients" : "No ingredients yet"}</td></tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
