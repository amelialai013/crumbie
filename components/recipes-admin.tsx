"use client";

import { useEffect, useRef, useState } from "react";
import CrumbLoader from "./crumb-loader";
import PremiumSelect from "./premium-select";

type Ingredient = { ingredientId?: string; name: string; unit?: "g" | "each"; grams: number; costPerKg: number | null; batchGrams?: number };
type Recipe = { id: string; name: string; makes?: number; measureBy?: "quantity" | "grams"; gramsEach?: number; ingredients: Ingredient[] };
type Row = { ingredientId: string; grams: string };
type Option = { id: string; name: string; unit?: "g" | "each"; costPerKg: number | null };

const blank = (): Row => ({ ingredientId: "", grams: "" });
const money = (n: number) => `$${n.toFixed(2)}`;
const cookieCost = (r: Recipe) => (r.ingredients.every((i) => i.costPerKg != null) ? r.ingredients.reduce((t, i) => t + (i.grams * (i.costPerKg ?? 0)) / 1000, 0) : null);

export default function RecipesAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [products, setProducts] = useState<string[]>([]);
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState("");
  const [product, setProduct] = useState("");
  const [makes, setMakes] = useState("1");
  const [qtyMode, setQtyMode] = useState<"quantity" | "grams">("grams");
  const [gramsEach, setGramsEach] = useState("");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [viewing, setViewing] = useState<Recipe | null>(null);
  const [sort, setSort] = useState("az");
  const weightOf = (r: Recipe) => r.ingredients.reduce((t, i) => t + (i.unit === "each" ? 0 : i.grams), 0);
  const sortedRecipes = [...(recipes ?? [])].sort((a, b) => {
    const byName = a.name.localeCompare(b.name);
    if (sort === "az") return byName;
    if (sort === "za") return -byName;
    const key = sort.startsWith("weight") ? weightOf : sort.startsWith("cost") ? (r: Recipe) => cookieCost(r) ?? 0 : (r: Recipe) => r.makes ?? 0;
    return (sort.endsWith("high") ? key(b) - key(a) : key(a) - key(b)) || byName;
  });
  const totalGrams = rows.reduce((t, r) => (options.find((o) => o.id === r.ingredientId)?.unit === "each" ? t : t + (Number(r.grams) || 0)), 0);
  const computedQty = Number(gramsEach) > 0 && totalGrams > 0 ? Math.max(1, Math.round(totalGrams / Number(gramsEach))) : 0;
  const finalQty = qtyMode === "grams" ? String(computedQty) : makes;
  const modalOpen = open || !!editId || duplicating;

  useEffect(() => {
    fetch("/api/admin/recipes")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Unable to load recipes");
        setRecipes(data.recipes);
        setProducts(data.products);
        setOptions(data.ingredients);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load recipes"));
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".admin-kebab")) setMenuId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  function cancel() {
    setProduct("");
    setMakes("1");
    setQtyMode("grams");
    setGramsEach("");
    setRows([blank()]);
    setError("");
    setLink("");
    setNote("");
    setEditId(null);
    setDuplicating(false);
    onClose();
  }

  function startEdit(r: Recipe) {
    setMenuId(null);
    setProduct(r.name);
    setMakes(String(r.makes ?? 1));
    setQtyMode(r.measureBy === "grams" && r.gramsEach ? "grams" : "quantity");
    setGramsEach(r.gramsEach ? String(r.gramsEach) : "");
    setRows(r.ingredients.map((i) => ({ ingredientId: i.ingredientId ?? "", grams: String(i.batchGrams ?? i.grams) })));
    setError("");
    setEditId(r.id);
  }

  function startDuplicate(r: Recipe) {
    startEdit(r);
    setEditId(null);
    setProduct(`${r.name} (copy)`);
    setDuplicating(true);
  }

  async function send(method: string, body: object) {
    const res = await fetch("/api/admin/recipes", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    return { ok: !!res?.ok, data: await res?.json().catch(() => null) };
  }

  async function applyScan(res: Response | null) {
    const data = await res?.json().catch(() => null);
    setScanning(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!res?.ok) return setError(data?.error || "Unable to read the recipe");
    if (data.name) setProduct(data.name);
    if (data.makes) { setMakes(data.makes); setQtyMode("quantity"); }
    if (data.ingredients?.length) setRows(data.ingredients);
    setNote(data.unmatched?.length ? `Not in your ingredients list, add them first: ${data.unmatched.join(", ")}.` : "");
  }

  async function scan(file: File | undefined | null) {
    if (!file || scanning) return;
    setScanning(true);
    setError("");
    setNote("");
    const body = new FormData();
    body.set("image", file);
    await applyScan(await fetch("/api/admin/recipes/scan", { method: "POST", body }).catch(() => null));
  }

  async function fromLink() {
    if (scanning || !link.trim()) return;
    setScanning(true);
    setError("");
    setNote("");
    await applyScan(await fetch("/api/admin/recipes/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }) }).catch(() => null));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!product.trim()) return setError("Enter a recipe name");
    if (!(Math.floor(Number(finalQty)) >= 1)) return setError(qtyMode === "grams" ? "Enter the grams per serving and the ingredient amounts" : "Enter how many this recipe makes");
    setSaving(true);
    setError("");
    const { ok, data } = await send("PUT", { id: editId ?? undefined, name: product, makes: finalQty, measureBy: qtyMode, gramsEach: qtyMode === "grams" ? gramsEach : undefined, ingredients: rows });
    setSaving(false);
    if (!ok) return setError(data?.error || "Unable to save recipe");
    setRecipes(data.recipes);
    cancel();
  }

  async function remove(r: Recipe) {
    setMenuId(null);
    if (!window.confirm(`Delete the recipe for ${r.name}?`)) return;
    const { ok, data } = await send("DELETE", { id: r.id });
    if (!ok) return setError(data?.error || "Unable to delete recipe");
    setRecipes(data.recipes);
  }

  const taken = new Set((recipes ?? []).map((r) => r.name.toLowerCase()));
  const choices = products.filter((n) => !taken.has(n.toLowerCase()) || n === product);
  const update = (n: number, patch: Partial<Row>) => setRows(rows.map((r, k) => (k === n ? { ...r, ...patch } : r)));

  return (
    <div className="admin-subscribers admin-recipes">
      {modalOpen && (
        <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) cancel(); }}>
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit recipe" : "Create recipe"} onSubmit={save} onPaste={(e) => { const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/")); if (img) { e.preventDefault(); void scan(img); } }}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit recipe" : "Create recipe"}</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={saving} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void scan(e.target.files?.[0])} />
              <button type="button" className="btn btn-light admin-ingredient-scan" disabled={scanning || saving} onClick={() => fileRef.current?.click()}>
                {scanning ? "Reading recipe…" : "Upload screenshot"}
              </button>
              <div className="admin-ingredient-link">
                <label className="field"><input type="url" inputMode="url" placeholder="Or paste a Google Doc link" aria-label="Google Doc link" value={link} disabled={scanning || saving} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void fromLink(); } }} /></label>
                <button type="button" className="btn btn-light" disabled={scanning || saving || !link.trim()} onClick={() => void fromLink()}>Generate</button>
              </div>
              <div className="admin-ingredient-divider" role="separator" style={{ display: "block", height: 1, width: "100%", background: "rgba(239,205,170,.4)", margin: "6px 0 10px" }} />
              {note && <p className="drop-step-label">{note}</p>}
              <label className="field"><span>Recipe name</span><input placeholder="Signature Crumbie dough" maxLength={80} autoFocus value={product} onChange={(e) => setProduct(e.target.value)} /></label>
              <div className="field">
                <span id="recipe-qty-mode">Measure by</span>
                <PremiumSelect labelId="recipe-qty-mode" placeholder="Quantity" value={qtyMode} options={[{ value: "quantity", label: "Quantity" }, { value: "grams", label: "Grams per serving" }]} onChange={(v) => setQtyMode(v === "grams" ? "grams" : "quantity")} />
              </div>
              {qtyMode === "quantity" ? (
                <label className="field"><span>Quantity</span><input inputMode="numeric" placeholder="24" value={makes} onChange={(e) => setMakes(e.target.value.replace(/\D/g, ""))} /></label>
              ) : (
                <label className="field"><span>Grams per serving</span><input inputMode="decimal" placeholder="110" value={gramsEach} onChange={(e) => setGramsEach(e.target.value.replace(/[^\d.]/g, ""))} /></label>
              )}
              {qtyMode === "grams" && <p className="drop-step-label">{computedQty ? `Total dough ${Math.round(totalGrams * 10) / 10} g ÷ ${gramsEach} g = quantity ${computedQty}` : "Quantity is worked out from the total dough weight below."}</p>}
              {options.length === 0 && <p className="drop-step-label">Add ingredients on the Ingredients page first.</p>}
              <p className="drop-step-label">Enter the amount for the whole batch (grams, or units for ingredients measured that way). Cost and weight per product are worked out by dividing by the quantity it makes.</p>
              {rows.map((row, n) => (
                <div className="admin-create-order-line drop-recipe-row" key={n}>
                  <div className="field">
                    <span id={`recipe-ing-${n}`}>Ingredient</span>
                    <PremiumSelect searchable labelId={`recipe-ing-${n}`} placeholder="Select ingredient" value={row.ingredientId} options={[...options].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })).map((o) => ({ value: o.id, label: o.name }))} onChange={(v) => update(n, { ingredientId: v })} />
                  </div>
                  <label className="field"><span>{options.find((o) => o.id === row.ingredientId)?.unit === "each" ? "Units" : "Grams"}</span><input placeholder="25" inputMode="decimal" value={row.grams} onChange={(e) => update(n, { grams: e.target.value })} /></label>
                  {rows.length > 1 && (
                    <button type="button" className="admin-text-button admin-create-order-remove" onClick={() => setRows(rows.filter((_, k) => k !== n))}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M6.75 10h6.5" /></svg>
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <button type="button" className="admin-text-button admin-create-order-add" onClick={() => setRows([...rows, blank()])}>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M10 6.75v6.5M6.75 10h6.5" /></svg>
                Add ingredient
              </button>
              {error && <p className="field-error" role="alert">{error}</p>}
            </div>
            <div className="admin-newsletter-modal-actions">
              <button className="btn btn-light" type="button" disabled={saving} onClick={() => cancel()}>Cancel</button>
              <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} disabled={saving}>
                {saving && <span className="btn-spinner" aria-hidden="true" />}
                {editId ? "Save changes" : "Create recipe"}
              </button>
            </div>
          </form>
        </div>
      )}
      {viewing && (() => {
        const qty = viewing.makes ?? 1;
        const weight = Math.round(viewing.ingredients.reduce((t, i) => t + (i.unit === "each" ? 0 : i.grams), 0) * 10) / 10;
        const cost = cookieCost(viewing);
        return (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setViewing(null); }}>
            <div className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label="View recipe">
              <div className="admin-modal-header">
                <h2>{viewing.name}</h2>
                <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" onClick={() => setViewing(null)}>
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
                </button>
              </div>
              <div className="admin-modal-body">
                <p className="drop-step-label">Quantity {qty} · Total dough {weight} g · Cost per product {cost == null ? "—" : money(cost)}</p>
                <table className="table admin-recipe-view">
                  <thead><tr><th>Ingredient</th><th>Amount (batch)</th><th>Cost (batch)</th></tr></thead>
                  <tbody>
                    {viewing.ingredients.map((i, n) => (
                      <tr key={n}>
                        <td>{i.name}</td>
                        <td>{`${Math.round(i.grams * qty * 10) / 10} ${i.unit === "each" ? "units" : "g"}`}</td>
                        <td>{i.costPerKg == null ? "—" : money((i.grams * qty * i.costPerKg) / 1000)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="admin-newsletter-modal-actions">
                <button className="btn btn-light" type="button" onClick={() => setViewing(null)}>Close</button>
                <button className="btn btn-dark" type="button" onClick={() => { const r = viewing; setViewing(null); startEdit(r); }}>Edit</button>
              </div>
            </div>
          </div>
        );
      })()}
      {error && !modalOpen ? <p>{error}</p> : !error && recipes === null && <CrumbLoader label="Loading recipes" />}
      {recipes && (
        <div className="admin-enquiry-filters">
          <div className="admin-enquiry-filter">
            <span id="recipe-sort">Sort by</span>
            <PremiumSelect labelId="recipe-sort" placeholder="A to Z" value={sort} options={[{ value: "az", label: "A to Z" }, { value: "za", label: "Z to A" }, { value: "weight-high", label: "Weight p/product: high to low" }, { value: "weight-low", label: "Weight p/product: low to high" }, { value: "cost-high", label: "Cost p/product: high to low" }, { value: "cost-low", label: "Cost p/product: low to high" }, { value: "qty-high", label: "Quantity: high to low" }, { value: "qty-low", label: "Quantity: low to high" }]} onChange={setSort} />
          </div>
          {sort !== "az" && <button type="button" className="admin-filter-reset" onClick={() => setSort("az")}>Reset filters</button>}
        </div>
      )}
      {recipes && (
        <table className="table admin-stack-table admin-recipes-table">
          <thead>
            <tr><th>Recipe</th><th>Quantity</th><th>Weight p/product</th><th>Cost p/product</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {recipes.length ? sortedRecipes.map((r) => {
              const cost = cookieCost(r);
              return (
                <tr key={r.id}>
                  <td data-label="Recipe"><button type="button" className="admin-recipe-name-link" onClick={() => setViewing(r)}>{r.name}</button></td>
                  <td data-label="Quantity">{r.makes ?? 1}</td>
                  <td data-label="Weight p/product">{Math.round(r.ingredients.reduce((t, i) => t + (i.unit === "each" ? 0 : i.grams), 0) * 10) / 10} g</td>
                  <td data-label="Cost p/product">{cost == null ? "—" : money(cost)}</td>
                  <td className="admin-table-action">
                    <div className="admin-kebab">
                      <button aria-expanded={menuId === r.id} aria-haspopup="menu" aria-label="Recipe actions" className="admin-kebab-trigger" type="button" onClick={() => setMenuId((current) => (current === r.id ? null : r.id))}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                          <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                          <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                        </svg>
                      </button>
                      {menuId === r.id && (
                        <div className="admin-kebab-menu" role="menu">
                          <button role="menuitem" type="button" onClick={() => { setMenuId(null); setViewing(r); }}>View</button>
                          <button role="menuitem" type="button" onClick={() => startEdit(r)}>Edit</button>
                          <button role="menuitem" type="button" onClick={() => startDuplicate(r)}>Duplicate</button>
                          <button className="is-danger" role="menuitem" type="button" onClick={() => void remove(r)}>Delete</button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            }) : (
              <tr><td colSpan={5}>No recipes yet</td></tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
