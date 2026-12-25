"use client";

import PremiumSelect from "./premium-select";
import { DatePicker } from "./date-picker";
import ReceiptEditor from "./receipt-editor";
import ReceiptMenu from "./receipt-menu";
import { formatAdminDate } from "@/lib/format-date";
import { useCallback, useEffect, useRef, useState } from "react";

const CATEGORIES = ["Ingredients", "Packaging", "Equipment", "Printing & marketing", "Fees", "Other"];

type Receipt = {
  id: string;
  name: string;
  description?: string;
  date: string | null;
  supplier: string;
  total: number | null;
  category: string;
  status: "approved" | "review" | "failed";
  note?: string;
  link?: string;
  modifiedTime?: string;
};
type Summary = {
  period: string;
  from: string;
  to: string;
  totals: { salesCount: number; website: number; markets: number; sales: number; expenses: number; profit: number };
  series: { key: string; website: number; markets: number; expenses: number }[];
  sales: { id?: string; date: string; who: string; source: string; amount: number }[];
  daily: boolean;
  categories: Record<string, number>;
  receipts: Receipt[];
  status: {
    googleConfigured: boolean;
    googleConnected: boolean;
    googleEmail: string | null;
    folder: string;
    squareConfigured: boolean;
    squareError: string;
    openaiConfigured: boolean;
    openaiBilled: { total: number; since: string; asAt?: string } | { error: string } | null;
    openaiUsage: { calls: number; input: number; output: number; since: string; cost: number } | null;
  };
};

const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-AU", { month: "short" });
const PERIODS = [
  ["all", "All time"],
  ["month", "This month"],
  ["last", "Last month"],
  ["year", "This year"],
] as const;

function Chart({ series, daily }: { series: Summary["series"]; daily: boolean }) {
  const max = Math.max(1, ...series.flatMap((m) => [m.website + m.markets, m.expenses]));
  const w = 800;
  const h = 150;
  const step = w / Math.max(1, series.length - 1);
  const points = (pick: (m: Summary["series"][number]) => number) => series.map((m, i) => `${i * step},${h - (pick(m) / max) * (h - 10)}`).join(" ");
  const every = daily ? Math.ceil(series.length / 7) : Math.ceil(series.length / 12);
  const label = (key: string) => (daily ? String(Number(key.slice(8))) : monthName(key));
  return (
    <svg className="fin-chart" viewBox={`-10 0 ${w + 20} ${h + 24}`} role="img" aria-label="Sales and expenses for the selected period">
      <polyline fill="none" stroke="#efcdaa" strokeWidth="2.5" points={points((m) => m.website + m.markets)} />
      <polyline fill="none" stroke="#7a6a5a" strokeWidth="2" strokeDasharray="5 5" points={points((m) => m.expenses)} />
      {series.map((m, i) => (i % every === 0 || i === series.length - 1) && <text key={m.key} x={i * step} y={h + 18} textAnchor={i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}>{label(m.key)}</text>)}
    </svg>
  );
}

export default function AdminFinance({ onNavigate, onDeleted, renderSaleMenu }: { onNavigate?: (tab: string) => void; onDeleted?: () => void; renderSaleMenu?: (orderId: string) => React.ReactNode }) {
  const [period, setPeriod] = useState<"all" | "month" | "last" | "year">("all");
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const pairRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    const pair = pairRef.current;
    if (!pair) return;
    const run = () => {
      const panel = pair.lastElementChild as HTMLElement | null;
      if (!panel) return;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>("tbody tr"));
      rows.forEach((row) => { row.style.display = ""; });
      const wide = window.matchMedia("(min-width: 1101px)").matches;
      let shown = 0;
      if (wide) {
        const foot = panel.querySelector<HTMLElement>(".fin-foot");
        const limit = panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom) - (foot?.offsetHeight ?? 0);
        rows.forEach((row) => { if (row.getBoundingClientRect().bottom > limit) row.style.display = "none"; else shown++; });
      } else {
        rows.forEach((row, i) => { if (period === "all" && i >= 10) row.style.display = "none"; else shown++; });
      }
      const visible = rows.filter((row) => row.style.display !== "none");
      rows.forEach((row) => { delete row.dataset.last; });
      const last = visible[visible.length - 1];
      if (last) last.dataset.last = "1";
      setFit(shown);
    };
    run();
    const observer = new ResizeObserver(run);
    if (pair.firstElementChild) observer.observe(pair.firstElementChild);
    window.addEventListener("resize", run);
    return () => { observer.disconnect(); window.removeEventListener("resize", run); };
  });
  const [editing, setEditing] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [edits, setEdits] = useState<Record<string, Partial<Receipt>>>({});

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/finance?period=${period}`, { cache: "no-store" });
    if (!response.ok) return setError("Unable to load dashboard");
    setError("");
    setData(await response.json());
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const autoSynced = useRef(false);
  const connected = data?.status.googleConnected;
  useEffect(() => {
    if (!connected || autoSynced.current) return;
    autoSynced.current = true;
    void (async () => {
      setBusy("sync");
      for (let round = 0; round < 20; round++) {
        const response = await fetch("/api/admin/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync" }) });
        const result = await response.json().catch(() => null);
        if (!response.ok) {
          setError(result?.error || "Receipt sync failed");
          break;
        }
        if (result.processed > 0) await load();
        if (!result.remaining || !result.processed) break;
      }
      setBusy("");
      await load();
    })();
  }, [connected, load]);

  async function act(action: string, extra: Record<string, string | boolean> = {}) {
    setBusy(action);
    setError("");
    const response = await fetch("/api/admin/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const result = await response.json().catch(() => null);
    if (!response.ok) setError(result?.error || "Something went wrong");
    else if (action === "sync" && result.remaining > 0 && result.processed > 0) return act("sync", extra);
    setBusy("");
    await load();
  }

  async function rereadReceipt(receipt: Receipt) {
    setError("");
    setBusy(`reread:${receipt.id}`);
    const response = await fetch(`/api/admin/finance/receipts/${receipt.id}`, { method: "POST" });
    if (!response.ok) setError(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "Could not re-read that receipt.");
    setBusy("");
    await load();
  }

  async function saveReceipt(receipt: Receipt, patch: Partial<Receipt>) {
    const response = await fetch(`/api/admin/finance/receipts/${receipt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!response.ok) {
      setError("Could not save that receipt. Check the date, amount and category.");
      return false;
    }
    setError("");
    setEdits((current) => {
      const { [receipt.id]: _drop, ...rest } = current;
      void _drop;
      return rest;
    });
    await load();
    return true;
  }

  if (!data) return <p className="admin-sync-note" role="status">{error || "Loading dashboard…"}</p>;
  const { totals, status } = data;
  const inPeriod = data.receipts.filter((r) => r.status === "approved" && r.date && r.date >= data.from && r.date <= data.to).length;
  const topCosts = Object.entries(data.categories).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const costRows = <dl className="fin-split-rows">{topCosts.map(([name, amount]) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}</dl>;
  const review = data.receipts.filter((r) => r.status !== "approved");
  const recent = data.receipts.filter((r) => r.status === "approved" && r.date && r.date >= data.from && r.date <= data.to).slice(0, period === "all" ? 20 : undefined);
  const chartLabel = period === "all" ? "All time" : period === "year" ? data.from.slice(0, 4) : new Date(`${data.from}T00:00:00`).toLocaleDateString("en-AU", { month: "long" });
  const periodLabel = PERIODS.find(([key]) => key === period)?.[1] ?? "";
  const editingReceipt = data.receipts.find((r) => r.id === editing);

  return (
    <div className="fin">
      <div className="fin-bar">
        <div className="admin-enquiry-filters admin-schedule-filters">
          <div className="admin-enquiry-filter">
            <span id="fin-period-label">Period</span>
            <PremiumSelect
              labelId="fin-period-label"
              value={period}
              options={PERIODS.map(([value, label]) => ({ value, label }))}
              placeholder="All time"
              onChange={(value) => setPeriod(value as (typeof PERIODS)[number][0])}
            />
          </div>
        </div>
        <button type="button" className={`btn btn-light${busy === "sync" ? " btn-loading" : ""}`} disabled={busy === "sync" || !status.googleConnected} onClick={() => act("sync", { retry: true })}>
          {busy === "sync" && <span className="btn-spinner" aria-hidden="true" />}
          Sync now
        </button>
      </div>
      {(!status.googleConnected || !status.squareConfigured || status.squareError) && <p className="fin-conn"><span>Finish connecting Google Drive and Square in Settings.</span></p>}
      {error && <p className="field-error" role="alert">{error}{/Google access expired/i.test(error) && <> <a className="fin-link" href="/api/admin/finance/google">Reconnect</a></>}</p>}

      <div className="fin-cards">
        <div className="fin-card"><span>Sales</span><strong>{money(totals.sales)}</strong><small>{totals.salesCount} {totals.salesCount === 1 ? "sale" : "sales"}</small><dl className="fin-split-rows"><div><dt>Website</dt><dd>{money(totals.website)}</dd></div><div><dt>Markets</dt><dd>{money(totals.markets)}</dd></div></dl></div>
        <div className="fin-card"><span>Expenses</span><strong>{money(totals.expenses)}</strong><small>{inPeriod} {inPeriod === 1 ? "receipt" : "receipts"}</small>{costRows}</div>
        <div className="fin-card"><span>Profit</span><strong className={totals.profit < 0 ? "dn" : "up"}>{money(totals.profit)}</strong><small>{totals.sales > 0 ? `${Math.round((totals.profit / totals.sales) * 100)}% margin` : "No sales yet"}</small><dl className="fin-split-rows"><div><dt>Avg sale</dt><dd>{money(totals.salesCount ? totals.sales / totals.salesCount : 0)}</dd></div><div><dt>Avg expense</dt><dd>{money(inPeriod ? totals.expenses / inPeriod : 0)}</dd></div></dl></div>
      </div>

      <div className="fin-panel">
        <h2>Sales vs expenses ({chartLabel})</h2>
        <Chart series={data.series} daily={data.daily} />
        <p className="fin-legend"><i className="fin-dot-sales" /> Sales <i className="fin-dot-exp" /> Expenses (dashed)</p>
      </div>

      {review.length > 0 && <div className="fin-panel">
        <h2>Receipts to review · {review.length}</h2>
        {review.map((r) => {
          const e = { ...r, date: r.date ?? r.modifiedTime?.slice(0, 10) ?? new Date().toLocaleDateString("en-CA"), supplier: r.supplier || r.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), ...edits[r.id] };
          const set = (patch: Partial<Receipt>) => setEdits((c) => ({ ...c, [r.id]: { ...c[r.id], ...patch } }));
          return (
            <div key={r.id} className="fin-review">
              <div className="fin-review-head">
                {r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.name}</a> : r.name}
                <small>{r.status === "failed" ? r.note || "Could not read" : "Check these details"}</small>
              </div>
              <input aria-label="Supplier" placeholder="Supplier" value={e.supplier} onChange={(x) => set({ supplier: x.target.value })} />
              <div className="fin-date"><DatePicker id={`date-${r.id}`} value={e.date ?? ""} onChange={(date) => set({ date: date || null })} /></div>
              <input aria-label="Total" type="number" min="0" step="0.01" placeholder="Total" value={e.total ?? ""} onChange={(x) => set({ total: x.target.value === "" ? null : Number(x.target.value) })} />
              <div className="fin-select">
                <span id={`cat-${r.id}`} hidden>Category</span>
                <PremiumSelect labelId={`cat-${r.id}`} value={e.category} options={CATEGORIES.map((c) => ({ value: c, label: c }))} placeholder="Category" onChange={(category) => set({ category })} />
              </div>
              <button type="button" className="btn btn-dark" disabled={!e.date || e.total === null || !e.supplier.trim()} onClick={() => saveReceipt(r, { date: e.date, total: e.total, supplier: e.supplier, category: e.category, status: "approved" })}>Approve</button>
            </div>
          );
        })}
      </div>}

      <div className="fin-pair" ref={pairRef}>
      <div className="fin-panel">
        <h2>{period === "all" ? "Latest sales" : `Sales · ${periodLabel}`}</h2>
        {data.sales.length === 0 ? <p className="fin-empty">No sales for this period</p> : (
          <table className="fin-table fin-sales">
            <thead><tr><th>Date</th><th>Source</th><th>Customer</th><th>Amount</th><th className="fin-mobile-only" /></tr></thead>
            <tbody>
              {data.sales.map((s, i) => <tr key={i}><td>{formatAdminDate(s.date)}</td><td>{s.source === "Custom order" ? "Custom" : s.source}</td><td>{s.who || "—"}</td><td>{money(s.amount)}</td><td className="admin-table-action fin-mobile-only">{s.id && renderSaleMenu?.(s.id)}</td></tr>)}
            </tbody>
          </table>
        )}
        <p className="fin-foot"><span>Showing {data.sales.length} of {totals.salesCount} {totals.salesCount === 1 ? "sale" : "sales"}</span><strong>{money(totals.sales)}</strong><button type="button" className="fin-viewall" onClick={() => onNavigate?.("orders")}>View all orders <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg></button></p>
      </div>

      <div className="fin-panel">
        <h2>{period === "all" ? "Latest receipts" : `Receipts · ${periodLabel}`}</h2>
        {recent.length === 0 ? <p className="fin-empty">No receipts for this period</p> : (
          <>
          <table className="fin-table">
            <thead><tr><th>Date</th><th>Supplier</th><th className="fin-hide">Description</th><th className="fin-hide">Category</th><th>Amount</th><th /></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} style={busy === `reread:${r.id}` ? { opacity: 0.5 } : undefined} aria-busy={busy === `reread:${r.id}`}><td>{formatAdminDate(r.date ?? "")}</td><td>{r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.supplier}</a> : r.supplier}</td><td className="fin-hide">{r.description || "—"}</td><td className="fin-hide">{r.category}</td><td>{money(-(r.total ?? 0))}</td><td className="admin-table-action"><ReceiptMenu onRetry={busy ? undefined : () => void rereadReceipt(r)} onEdit={() => { setDeleting(false); setEditing(r.id); }} onDelete={() => { setDeleting(true); setEditing(r.id); }} /></td></tr>
              ))}
            </tbody>
          </table>
          </>
        )}
        <p className="fin-foot"><span>Showing {fit ?? Math.min(recent.length, 10)} of {inPeriod} {inPeriod === 1 ? "receipt" : "receipts"}</span><strong>{money(-totals.expenses)}</strong><button type="button" className="fin-viewall" onClick={() => onNavigate?.("receipts")}>View all receipts <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg></button></p>
      </div>
      </div>
      {editingReceipt && <ReceiptEditor key={`${editingReceipt.id}-${deleting}`} startDeleting={deleting} receipt={editingReceipt} onCancel={() => setEditing("")} onSave={async (patch) => { if (await saveReceipt(editingReceipt, { ...patch, status: "approved" })) setEditing(""); }} onDelete={async () => { const response = await fetch(`/api/admin/finance/receipts/${editingReceipt.id}`, { method: "DELETE" }); if (!response.ok) return ((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "Could not delete that receipt."; setEditing(""); await load(); onDeleted?.(); return null; }} />}
    </div>
  );
}

export function FinanceSettings() {
  const [status, setStatus] = useState<Summary["status"] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/admin/finance?period=month", { cache: "no-store" });
    if (!response.ok) return setError("Unable to load status");
    setStatus((await response.json()).status);
  }, []);
  useEffect(() => {
    void fetch("/api/admin/finance?period=month", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => body && setStatus(body.status));
  }, []);

  async function act(action: string, extra: Record<string, string> = {}) {
    setBusy(action);
    setError("");
    const response = await fetch("/api/admin/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const result = await response.json().catch(() => null);
    if (!response.ok) setError(result?.error || "Something went wrong");
    setBusy("");
    await load();
  }

  if (!status) return <p className="admin-sync-note" role="status">Loading…</p>;
  return (
    <div className="fin">
      <p className="fin-conn">
        <span>Square: {status.squareError ? <span className="dn">{status.squareError}</span> : <span className="fin-val">{status.squareConfigured ? "connected" : "not connected"}</span>}</span>
      </p>
      {status.openaiConfigured && (
        <p className="fin-conn">
          <span>
            OpenAI spend{status.openaiBilled && "total" in status.openaiBilled && status.openaiBilled.asAt ? ` (as at ${formatAdminDate(status.openaiBilled.asAt)})` : ""}:{" "}
            <span className="fin-val">{status.openaiBilled && "total" in status.openaiBilled
              ? `A$${status.openaiBilled.total.toFixed(2)}`
              : status.openaiUsage
                ? `about A$${status.openaiUsage.cost.toFixed(2)} estimated from ${status.openaiUsage.calls} receipts read since ${formatAdminDate(status.openaiUsage.since)}`
                : "no usage tracked yet"}</span>
            {status.openaiBilled && "error" in status.openaiBilled && <span className="dn"> · {status.openaiBilled.error}</span>}
          </span>
        </p>
      )}
      {!status.googleConfigured && <p className="fin-conn"><span>Google Drive credentials are missing.</span></p>}
      {status.googleConfigured && !status.googleConnected && <p className="fin-conn"><a className="fin-link" href="/api/admin/finance/google">Sign in with Google to read receipts</a></p>}
      {status.googleConnected && (
        <p className="fin-conn">
          <span>Drive: {status.googleEmail || "connected"}</span>
          <button type="button" className="fin-link" disabled={Boolean(busy)} onClick={() => {
            const folder = window.prompt("Paste a Google Drive folder link (leave empty to use folders with “expenses” in the name)", "");
            if (folder !== null) void act("folder", { folder });
          }}>Change folder</button>
          <a className="fin-link" href="/api/admin/finance/google">Reconnect</a>
          <button type="button" className="fin-link" disabled={Boolean(busy)} onClick={() => act("disconnect")}>Disconnect</button>
        </p>
      )}
      {error && <p className="field-error" role="alert">{error}{/Google access expired/i.test(error) && <> <a className="fin-link" href="/api/admin/finance/google">Reconnect</a></>}</p>}
    </div>
  );
}
