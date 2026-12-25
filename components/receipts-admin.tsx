"use client";

import { useEffect, useState } from "react";
import CrumbLoader from "./crumb-loader";
import SearchInput from "./search-input";
import PremiumSelect from "./premium-select";
import ReceiptEditor from "./receipt-editor";
import { formatAdminDate } from "@/lib/format-date";
import ReceiptMenu from "./receipt-menu";

type Receipt = { id: string; date: string | null; supplier: string; total: number | null; category: string; status: string; link?: string; description?: string };

const CATEGORIES = ["Ingredients", "Packaging", "Equipment", "Printing & marketing", "Fees", "Other"];
const money = (value: number | null) => (value === null ? "—" : `−$${value.toFixed(2)}`);

export default function ReceiptsAdmin({ onDeleted }: { onDeleted?: () => void }) {
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("newest");
  const [editing, setEditing] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    fetch("/api/admin/finance?period=year", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Unable to load receipts");
        setReceipts((data.receipts as Receipt[]).filter((r) => r.status === "approved"));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load receipts"));
  }, []);

  async function save(r: Receipt, patch: { date: string | null; supplier: string; total: number | null; category: string }) {
    const res = await fetch(`/api/admin/finance/receipts/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!res.ok) return setSaveError("Could not save that receipt. Check the date, amount and category.");
    setSaveError("");
    setReceipts((list) => (list || []).map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    setEditing("");
  }

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (receipts || [])
    .filter((r) => terms.every((t) => [r.supplier, r.description, r.category, r.date, r.total?.toFixed(2)].some((v) => v?.toLowerCase().includes(t))) && (category === "all" || r.category === category))
    .sort((a, b) => {
      if (sort === "high") return (b.total ?? 0) - (a.total ?? 0);
      if (sort === "low") return (a.total ?? 0) - (b.total ?? 0);
      if (sort === "az") return a.supplier.localeCompare(b.supplier);
      if (sort === "za") return b.supplier.localeCompare(a.supplier);
      const diff = (a.date ?? "").localeCompare(b.date ?? "");
      return sort === "oldest" ? diff : -diff;
    });
  const editingReceipt = (receipts || []).find((r) => r.id === editing);
  const sum = rows.reduce((total, r) => total + (r.total ?? 0), 0);

  return (
    <div className="admin-subscribers">
      {error ? <p>{error}</p> : receipts === null && <CrumbLoader label="Loading receipts" />}
      {receipts && (
        <>
          <div className="field receipts-search">
            <label htmlFor="receipt-search">Search</label>
            <SearchInput id="receipt-search" placeholder="Search supplier, description, category, date or amount" value={query} onChange={setQuery} />
          </div>
          <div className="admin-enquiry-filters">
            <div className="admin-enquiry-filter">
              <span id="receipt-sort-label">Sort by</span>
              <PremiumSelect
                labelId="receipt-sort-label"
                value={sort}
                options={[
                  { value: "newest", label: "Newest first" },
                  { value: "oldest", label: "Oldest first" },
                  { value: "high", label: "Price high to low" },
                  { value: "low", label: "Price low to high" },
                  { value: "az", label: "Supplier A–Z" },
                  { value: "za", label: "Supplier Z–A" },
                ]}
                placeholder="Newest first"
                onChange={setSort}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="receipt-category-label">Category</span>
              <PremiumSelect
                labelId="receipt-category-label"
                value={category}
                options={[{ value: "all", label: "All categories" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]}
                placeholder="All categories"
                onChange={setCategory}
              />
            </div>
            {(category !== "all" || sort !== "newest") && (
              <button type="button" className="admin-filter-reset" onClick={() => { setCategory("all"); setSort("newest"); }}>
                Reset filters
              </button>
            )}
            <span className="admin-subscribers-total">{rows.length} receipts · ${sum.toFixed(2)}</span>
          </div>
          {saveError && <p className="field-error" role="alert">{saveError}</p>}
          <table className="table admin-stack-table receipts-table">
            <thead>
              <tr><th>Date</th><th>Supplier</th><th>Description</th><th>Category</th><th>Amount</th><th /></tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="Date">{r.date ? formatAdminDate(r.date) : ""}</td>
                  <td data-label="Supplier">{r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.supplier}</a> : r.supplier}</td>
                  <td data-label="Description">{r.description || "—"}</td>
                  <td data-label="Category">{r.category}</td>
                  <td data-label="Amount">{money(r.total)}</td>
                  <td className="admin-table-action"><ReceiptMenu onEdit={() => { setDeleting(false); setEditing(r.id); }} onDelete={() => { setDeleting(true); setEditing(r.id); }} /></td>
                </tr>
              )) : (
                <tr><td colSpan={6}>No receipts match</td></tr>
              )}
            </tbody>
          </table>
          {editingReceipt && <ReceiptEditor
            key={`${editingReceipt.id}-${deleting}`}
            startDeleting={deleting}
            receipt={editingReceipt}
            onCancel={() => setEditing("")}
            onSave={(patch) => save(editingReceipt, patch)}
            onDelete={async () => {
              const res = await fetch(`/api/admin/finance/receipts/${editingReceipt.id}`, { method: "DELETE" });
              if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Could not delete that receipt.";
              setReceipts((list) => (list || []).filter((x) => x.id !== editingReceipt.id));
              setEditing("");
              onDeleted?.();
              return null;
            }}
          />}
        </>
      )}
    </div>
  );
}
