"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import PremiumSelect from "./premium-select";

type Ingredient = { ingredientId?: string; name: string; unit?: "g" | "each"; grams: number; costPerKg: number | null; batchGrams?: number };
type Recipe = { id: string; name: string; makes?: number; ingredients: Ingredient[] };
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
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [saving, setSaving] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const modalOpen = open || !!editId;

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
    setRows([blank()]);
    setError("");
    setEditId(null);
    onClose();
  }

  function startEdit(r: Recipe) {
    setMenuId(null);
    setProduct(r.name);
    setMakes(String(r.makes ?? 1));
    setRows(r.ingredients.map((i) => ({ ingredientId: i.ingredientId ?? "", grams: String(i.batchGrams ?? i.grams) })));
    setError("");
    setEditId(r.id);
  }

  async function send(method: string, body: object) {
    const res = await fetch("/api/admin/recipes", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    return { ok: !!res?.ok, data: await res?.json().catch(() => null) };
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!product.trim()) return setError("Enter a recipe name");
    if (!(Math.floor(Number(makes)) >= 1)) return setError("Enter how many this recipe makes");
    setSaving(true);
    setError("");
    const { ok, data } = await send("PUT", { id: editId ?? undefined, name: product, makes, ingredients: rows });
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
          <form className="admin-newsletter-modal admin-gift-modal" role="dialog" aria-modal="true" aria-label={editId ? "Edit recipe" : "Create recipe"} onSubmit={save}>
            <div className="admin-modal-header">
              <h2>{editId ? "Edit recipe" : "Create recipe"}</h2>
              <button className="btn btn-light admin-product-close" type="button" aria-label="Close modal" title="Close" disabled={saving} onClick={() => cancel()}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
              </button>
            </div>
            <div className="admin-modal-body">
              <label className="field"><span>Recipe name</span><input placeholder="Signature Crumbie dough" maxLength={80} autoFocus value={product} onChange={(e) => setProduct(e.target.value)} /></label>
              <label className="field"><span>Makes (quantity)</span><input inputMode="numeric" placeholder="24" value={makes} onChange={(e) => setMakes(e.target.value.replace(/\D/g, ""))} /></label>
              {options.length === 0 && <p className="drop-step-label">Add ingredients on the Ingredients page first.</p>}
              <p className="drop-step-label">Enter the amount for the whole batch (grams, or servings for ingredients measured that way). Cost and weight per product are worked out by dividing by the quantity it makes.</p>
              {rows.map((row, n) => (
                <div className="admin-create-order-line drop-recipe-row" key={n}>
                  <div className="field">
                    <span id={`recipe-ing-${n}`}>Ingredient</span>
                    <PremiumSelect labelId={`recipe-ing-${n}`} placeholder="Select ingredient" value={row.ingredientId} options={options.map((o) => ({ value: o.id, label: o.name }))} onChange={(v) => update(n, { ingredientId: v })} />
                  </div>
                  <label className="field"><span>{options.find((o) => o.id === row.ingredientId)?.unit === "each" ? "Servings" : "Grams"}</span><input placeholder="25" inputMode="decimal" value={row.grams} onChange={(e) => update(n, { grams: e.target.value })} /></label>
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
      {error && !modalOpen ? <p>{error}</p> : !error && recipes === null && <CrumbLoader label="Loading recipes" />}
      {recipes && (
        <table className="table admin-stack-table">
          <thead>
            <tr><th>Recipe</th><th>Ingredients</th><th>Weight per product</th><th>Cost per product</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {recipes.length ? recipes.map((r) => {
              const cost = cookieCost(r);
              return (
                <tr key={r.id}>
                  <td data-label="Recipe">{r.name}{(r.makes ?? 1) > 1 && <span> · makes {r.makes}</span>}</td>
                  <td data-label="Ingredients">{r.ingredients.map((i) => i.name).join(", ")}</td>
                  <td data-label="Weight per product">{Math.round(r.ingredients.reduce((t, i) => t + (i.unit === "each" ? 0 : i.grams), 0) * 10) / 10} g</td>
                  <td data-label="Cost per product">{cost == null ? "—" : money(cost)}</td>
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
                          <button role="menuitem" type="button" onClick={() => startEdit(r)}>Edit</button>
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
