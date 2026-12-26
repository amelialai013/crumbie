"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import SearchInput from "./search-input";
import PremiumSelect from "./premium-select";
import { NumberInput } from "./admin-create-order";
import { formatAdminDate } from "@/lib/format-date";

type OrderOpt = { id: string; date: string; who: string; description?: string; amount: number };
type ReceiptOpt = { id: string; date: string; supplier: string; description?: string; amount: number };
type SquareRow = { key: string; name: string; variation: string; quantity: number; recipes: { recipeId: string; name: string; quantity: number }[]; auto: boolean };
type Insights = { cookies: number; byFlavour: { name: string; count: number }[]; spend: { category: string; amount: number }[]; costPerCookie: number | null; avgPrice: number | null; ingredients: { name: string; kg: number; unit?: "g" | "each"; cost: number | null }[]; missingRecipes: string[]; squareItems: SquareRow[] };
type Drop = { id: string; name: string; orderIds: string[]; receiptIds: string[]; revenue: number; costs: number; profit: number; insights: Insights };
type Data = { drops: Drop[]; orders: OrderOpt[]; receipts: ReceiptOpt[]; recipeOptions: { id: string; name: string }[] };
const flavourShade = (n: number, total: number) => { const t = total > 1 ? n / (total - 1) : 0; const mix = (from: number, to: number) => Math.round(from + (to - from) * t); return `rgb(${mix(239, 83)}, ${mix(205, 68)}, ${mix(170, 47)})`; };
const formatQuantity = (g: { kg: number; unit?: "g" | "each" }) => (g.unit === "each" ? `${Math.round(g.kg * 1000).toLocaleString("en-AU")} units` : g.kg < 1 ? `${Math.round(g.kg * 1000).toLocaleString("en-AU")} g` : `${g.kg.toLocaleString("en-AU")} kg`);
const SPEND_SHADES = ["#efcdaa", "#c9a77f", "#a58762", "#7d664b", "#5a4a37"];

const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const titleCase = (v: string) => v.replace(/(^|[\s(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

function SquareLinks({ items, recipes, onSaved }: { items: SquareRow[]; recipes: { id: string; name: string }[]; onSaved: (data: Data) => void }) {
  const [drafts, setDrafts] = useState<Record<string, { recipeId: string; quantity: string }[]>>({});
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const rowsFor = (it: SquareRow) => drafts[it.key] ?? (it.recipes.length ? it.recipes.map((r) => ({ recipeId: r.recipeId, quantity: String(r.quantity) })) : []);
  const setRows = (key: string, rows: { recipeId: string; quantity: string }[]) => setDrafts((d) => ({ ...d, [key]: rows }));
  async function save(it: SquareRow) {
    setBusy(it.key);
    const res = await fetch("/api/admin/drops/square-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: it.name, variation: it.variation, recipes: rowsFor(it).map((r) => ({ recipeId: r.recipeId, quantity: Number(r.quantity) })) }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy("");
    if (res?.ok) { setDrafts((d) => { const { [it.key]: _, ...rest } = d; return rest; }); onSaved(json); }
  }
  return (
    <div className="drop-square-links">
      <button type="button" className="drop-square-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="drop-insight-label">Square items</span>
        <span className="drop-square-toggle-state">{open ? "Show less" : "Show more"}<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></span>
      </button>
      {open && <p className="drop-insight-note">Link each Square item to the recipes it contains so its cookies count towards ingredients and cost.</p>}
      {open && items.map((it) => {
        const rows = rowsFor(it);
        const dirty = !!drafts[it.key];
        const incomplete = rows.some((r) => !r.recipeId || !(Number(r.quantity) > 0));
        return (
          <div className="drop-square-item" key={it.key}>
            <div className="drop-square-head"><strong>{[it.name, it.variation].filter(Boolean).join(" · ")}</strong><span>{it.quantity.toLocaleString("en-AU")} sold</span></div>
            {rows.length > 0 && (
              <div className="admin-box-contents">
                {rows.map((r, n) => (
                  <div className="admin-box-contents-row" key={n}>
                    <div className="field">
                      <label id={`sq-${it.key}-${n}`}>Recipe</label>
                      <PremiumSelect labelId={`sq-${it.key}-${n}`} value={r.recipeId} searchable placeholder="Search for a recipe" options={recipes.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => setRows(it.key, rows.map((x, m) => (m === n ? { ...x, recipeId: v } : x)))} />
                    </div>
                    <div className="field">
                      <label htmlFor={`sq-qty-${it.key}-${n}`}>Quantity</label>
                      <NumberInput id={`sq-qty-${it.key}-${n}`} min={1} value={r.quantity} onChange={(v) => setRows(it.key, rows.map((x, m) => (m === n ? { ...x, quantity: v } : x)))} />
                    </div>
                    <button type="button" className="admin-box-contents-delete" aria-label="Remove recipe" title="Delete" onClick={() => setRows(it.key, rows.filter((_, m) => m !== n))}><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.7 10a1.5 1.5 0 0 0 1.5 1.4h4.6a1.5 1.5 0 0 0 1.5-1.4l.7-10M8.5 9v5M11.5 9v5" /></svg></button>
                  </div>
                ))}
              </div>
            )}
            <div className="drop-square-actions">
              <button type="button" className="admin-text-button admin-create-order-add" onClick={() => setRows(it.key, [...rows, { recipeId: "", quantity: "1" }])}>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M10 6.75v6.5M6.75 10h6.5" /></svg>
                Add recipe
              </button>
              {dirty && <button className={`btn btn-dark${busy === it.key ? " btn-loading" : ""}`} type="button" disabled={busy === it.key || incomplete} onClick={() => save(it)}>{busy === it.key && <span className="btn-spinner" aria-hidden="true" />}Save</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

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
      <SearchInput placeholder={`Search ${noun}`} value={query} onChange={setQuery} />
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
  const [viewId, setViewId] = useState<string | null>(null);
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
      {data && viewId && data.drops.find((d) => d.id === viewId) && (() => {
        const d = data.drops.find((x) => x.id === viewId)!;
        const i = d.insights;
        const sold = d.orderIds.map((id) => data.orders.find((o) => o.id === id)).filter((o): o is OrderOpt => !!o).sort((a, b) => b.date.localeCompare(a.date));
        const spent = d.receiptIds.map((id) => data.receipts.find((r) => r.id === id)).filter((r): r is ReceiptOpt => !!r).sort((a, b) => b.date.localeCompare(a.date));
        return (
          <div className="admin-drop-detail">
            <div className="admin-template-editor-heading">
              <button className="text-button" type="button" onClick={() => setViewId(null)}><svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m10 3-5 5 5 5" /></svg>Back to sales events</button>
              <h2>{d.name}</h2>
            </div>
            <div className="drop-insights">
              {(i.cookies > 0 || i.squareItems.length > 0) && <section className="drop-insight-panel">
                {i.cookies ? (
                  <>
                    <div className="drop-insight-big">{i.cookies.toLocaleString("en-AU")} <span>products sold</span></div>
                    <div className="drop-stack drop-flavour-stack">{i.byFlavour.map((f, n) => <i key={f.name} style={{ width: `${(f.count / i.cookies) * 100}%`, background: flavourShade(n, i.byFlavour.length) }} title={`${f.name}: ${f.count}`} />)}</div>
                    <ul className="drop-flavour-legend" style={{ "--legend-rows": Math.ceil(i.byFlavour.length / 2) } as React.CSSProperties}>{i.byFlavour.map((f, n) => <li key={f.name}><span><b style={{ background: flavourShade(n, i.byFlavour.length) }} />{f.name}</span><span>{f.count.toLocaleString("en-AU")} · {Math.round((f.count / i.cookies) * 100)}%</span></li>)}</ul>
                  </>
                ) : <p className="drop-insight-note">{i.squareItems.length ? "Link your Square items to recipes below." : "No website order items tagged yet."}</p>}
                {i.squareItems.length > 0 && <SquareLinks items={i.squareItems} recipes={data.recipeOptions} onSaved={setData} />}
              </section>}
              {(i.costPerCookie != null || i.spend.length > 0) && <section className={`drop-insight-panel drop-insight-split${i.costPerCookie != null && i.spend.length > 0 ? "" : " is-single"}`}>
                {i.costPerCookie != null && <div>
                  <div className="drop-insight-label">Cost per product</div>
                  {i.costPerCookie != null ? (
                    <>
                      <div className="drop-insight-big">{money(i.costPerCookie)}</div>
                      <p className="drop-insight-note">{money(d.costs)} across {i.cookies.toLocaleString("en-AU")} products</p>
                      {i.avgPrice != null && (
                        <>
                          <div className="drop-meter"><div><span>Sold for (average)</span><span>{money(i.avgPrice)}</span></div><div className="drop-meter-track"><i style={{ width: "100%" }} /></div></div>
                          <div className="drop-meter"><div><span>Cost to make</span><span>{money(i.costPerCookie)}</span></div><div className="drop-meter-track"><i style={{ width: `${Math.min(100, (i.costPerCookie / i.avgPrice) * 100)}%` }} /></div></div>
                        </>
                      )}
                    </>
                  ) : null}
                </div>}
                {i.spend.length > 0 && <div>
                  <div className="drop-insight-label">Spend by category</div>
                  {i.spend.length ? (
                    <>
                      <div className="drop-stack">{i.spend.map((c, n) => <i key={c.category} style={{ width: `${(c.amount / d.costs) * 100}%`, background: SPEND_SHADES[Math.min(n, SPEND_SHADES.length - 1)] }} title={c.category} />)}</div>
                      <ul className="drop-spend">{i.spend.map((c, n) => <li key={c.category}><span><b style={{ background: SPEND_SHADES[Math.min(n, SPEND_SHADES.length - 1)] }} />{c.category}</span><span>{money(c.amount)}</span></li>)}</ul>
                    </>
                  ) : null}
                </div>}
              </section>}
              {(i.ingredients.length > 0 || i.missingRecipes.length > 0) && <section className="drop-insight-panel">
                <div className="drop-insight-head">
                  <div className="drop-insight-label">Ingredients used</div>
                </div>
                {i.ingredients.length ? (
                  <div className="drop-ingredient-grid" style={{ gridTemplateRows: `repeat(${Math.ceil(i.ingredients.length / 2)}, auto)` }}>
                    {i.ingredients.map((g, n) => (
                      <div className={`drop-ingredient-row${n === 0 || n === Math.ceil(i.ingredients.length / 2) ? " is-first" : ""}`} key={g.name}>
                        <span>{titleCase(g.name)}</span>
                        <span className="drop-ingredient-qty">{formatQuantity(g)}</span>
                        <span className="drop-ingredient-cost">{g.cost == null ? "—" : money(g.cost)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="drop-insight-note">{i.cookies ? "Add recipes under Catalogue → Recipes to see what this event used." : "No cookies sold yet."}</p>}
                {i.missingRecipes.length > 0 && i.ingredients.length > 0 && <p className="drop-insight-note">No recipe yet for {i.missingRecipes.join(", ")}, so those cookies are not counted here.</p>}
              </section>}
            </div>
            <h3 className="drop-detail-title" style={{ marginTop: 0 }}>Summary</h3>
            <table className="table admin-stack-table drop-detail-table drop-t-summary">
              <thead><tr><th>Category</th><th>Count</th><th>Amount</th></tr></thead>
              <tbody>
                <tr><td data-label="Category">Revenue</td><td data-label="Count">{sold.length}</td><td data-label="Amount">{money(d.revenue)}</td></tr>
                <tr><td data-label="Category">Costs</td><td data-label="Count">{spent.length}</td><td data-label="Amount">{money(d.costs)}</td></tr>
                <tr><td data-label="Category">{d.profit < 0 ? "Loss" : "Profit"}</td><td data-label="Count" /><td data-label="Amount" className={d.profit < 0 ? "drop-loss" : "drop-profit"}>{d.profit < 0 ? "−" : "+"}{money(Math.abs(d.profit))}</td></tr>
              </tbody>
            </table>
            {sold.length > 0 && (<>
            <h3 className="drop-detail-title">Sales</h3>
            <table className="table admin-stack-table drop-detail-table drop-t-list">
              <thead><tr><th>Date</th><th>Customer / source</th><th>Items</th><th>Amount</th></tr></thead>
              <tbody>
                {sold.map((o) => (
                  <tr key={o.id}><td data-label="Date">{o.date}</td><td data-label="Customer / source">{o.who || "—"}</td><td data-label="Items">{o.description || "—"}</td><td data-label="Amount">{money(o.amount)}</td></tr>
                ))}
              </tbody>
            </table>
            </>)}
            <h3 className="drop-detail-title">Receipts</h3>
            <table className="table admin-stack-table drop-detail-table drop-t-list">
              <thead><tr><th>Date</th><th>Supplier</th><th>Description</th><th>Amount</th></tr></thead>
              <tbody>
                {spent.length ? spent.map((r) => (
                  <tr key={r.id}><td data-label="Date">{r.date}</td><td data-label="Supplier">{r.supplier || "Receipt"}</td><td data-label="Description">{r.description || "—"}</td><td data-label="Amount">{money(r.amount)}</td></tr>
                )) : <tr><td colSpan={4}>No receipts tagged</td></tr>}
              </tbody>
            </table>
          </div>
        );
      })()}
      {data && !(viewId && data.drops.some((d) => d.id === viewId)) && (
        <table className="table admin-stack-table">
          <thead>
            <tr><th>Sales event</th><th>Revenue</th><th>Costs</th><th>Result</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {data.drops.length ? data.drops.map((d) => (
              <tr key={d.id}>
                <td data-label="Sales event"><button className="text-button drop-name-link" type="button" onClick={() => setViewId(d.id)}>{d.name}</button></td>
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
                        <button role="menuitem" type="button" onClick={() => { setMenuId(null); setViewId(d.id); }}>View</button>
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
