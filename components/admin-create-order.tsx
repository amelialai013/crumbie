"use client";

import { DatePicker } from "./date-picker";
import { useEffect, useRef, useState } from "react";
import PremiumSelect from "./premium-select";
import { formatAdminDate } from "@/lib/format-date";

type Variant = { id: string; label: string; price: number; quantity?: number };
type ProductOption = { id: string; name: string; variants: Variant[] };
type DateOption = { id: string; date: string; window: string };
type Suggestion = { placeId: string; text: string; street: string; suburb: string; postcode: string };
type Line = { productId: string; variantId: string; quantity: string; pickupDateId: string; customDate: string; customWindow: string; customName: string; customPrice: string; boxSize: string; contents: Record<string, string> };
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const notPast = (item: DateOption) => {
  const end = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*$/i.exec(item.window || "");
  let h = 23, m = 59;
  if (end) {
    h = (Number(end[1]) % 12) + (end[3].toLowerCase() === "pm" ? 12 : 0);
    m = Number(end[2] || 0);
  }
  const [y, mo, d] = item.date.split("-").map(Number);
  if (!y) return true;
  return new Date(y, mo - 1, d, h, m).getTime() >= Date.now();
};
const CUSTOM = "custom";

const emptyLine = (): Line => ({ productId: "", variantId: "", quantity: "1", pickupDateId: "", customDate: "", customWindow: "", customName: "", customPrice: "", boxSize: "", contents: {} });
const money = (value: number) => `$${value.toFixed(2).replace(/\.00$/, "")}`;
const dateLabel = (item: DateOption) => `${formatAdminDate(item.date)} · ${item.window}`;

function NumberInput({ id, value, onChange, min, max, step = 1 }: { id: string; value: string; onChange: (value: string) => void; min: number; max?: number; step?: number }) {
  const nudge = (direction: 1 | -1) => {
    const next = (Number(value) || 0) + direction * step;
    const clamped = Math.min(max ?? Infinity, Math.max(min, next));
    onChange(String(Math.round(clamped * 100) / 100));
  };
  return (
    <div className="co-number">
      <input id={id} type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="co-number-controls">
        <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => nudge(1)}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m4 10 4-4 4 4" /></svg>
        </button>
        <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => nudge(-1)}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" /></svg>
        </button>
      </div>
    </div>
  );
}

type Fulfilment = "pickup" | "delivery" | "postage";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRec = Record<string, any>;

function initialFromOrder(order: AnyRec, pickupDates: DateOption[], deliveryDates: DateOption[]) {
  const isDelivery = order.fulfilment === "delivery";
  const isPostage = order.fulfilment === "postage";
  const lines: Line[] = (order.lines ?? []).filter((line: AnyRec) => line.fulfilment !== "gift").map((line: AnyRec) => {
    const base = emptyLine();
    base.quantity = String(line.quantity ?? 1);
    if (line.productId === CUSTOM) {
      base.productId = CUSTOM;
      base.customName = line.productName ?? "";
      base.customPrice = String(line.unitPrice ?? "");
      base.boxSize = line.boxSize ? String(line.boxSize) : "";
      base.contents = Object.fromEntries(((line.contents ?? []) as { name: string; quantity: number }[]).map((c) => [c.name, String(c.quantity)]));
    } else {
      base.productId = line.productId ?? "";
      base.variantId = line.variantId ?? "";
    }
    if (!isDelivery && !isPostage) {
      if (pickupDates.some((d) => d.id === line.pickupDateId)) base.pickupDateId = line.pickupDateId;
      else {
        base.pickupDateId = CUSTOM;
        base.customDate = line.pickupDate ?? "";
        base.customWindow = line.pickupWindow ?? "";
      }
    }
    return base;
  });
  const slot = order.deliverySlot as { date?: string; window?: string } | null;
  const match = slot ? deliveryDates.find((d) => d.date === slot.date && d.window === slot.window) : undefined;
  return {
    name: order.customer?.name ?? "",
    email: order.customer?.email ?? "",
    phone: order.customer?.phone ?? "",
    notes: order.notes ?? "",
    fulfilment: (isDelivery ? "delivery" : isPostage ? "postage" : "pickup") as Fulfilment,
    postageDate: isPostage ? (order.postageDate as string | undefined) ?? "" : "",
    lines,
    street: order.delivery?.street ?? "",
    suburb: order.delivery?.suburb ?? "",
    postcode: order.delivery?.postcode ?? "",
    deliveryDateId: isDelivery && slot ? (match ? match.id : CUSTOM) : "",
    deliveryCustomDate: isDelivery && slot && !match ? slot.date ?? "" : "",
    deliveryCustomWindow: isDelivery && slot && !match ? slot.window ?? "" : "",
    deliveryFee: String((isPostage ? order.postageFee : order.deliveryFee) ?? 0),
  };
}

export default function AdminCreateOrder({
  products,
  archivedProducts = [],
  pickupDates,
  deliveryDates,
  order,
  onClose,
  onCreated,
}: {
  products: ProductOption[];
  archivedProducts?: ProductOption[];
  pickupDates: DateOption[];
  deliveryDates: DateOption[];
  order?: Record<string, unknown> | null;
  onClose: () => void;
  onCreated: (order: Record<string, unknown>) => void;
}) {
  const initial = order ? initialFromOrder(order, pickupDates, deliveryDates) : null;
  const editing = Boolean(order);
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [addingRecipe, setAddingRecipe] = useState<number | null>(null);
  const [recipeNames, setRecipeNames] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/admin/recipes")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data?.recipes) setRecipeNames((data.recipes as { name: string }[]).map((r) => r.name).filter(Boolean)); })
      .catch(() => undefined);
  }, []);
  const [fulfilment, setFulfilment] = useState<Fulfilment>(initial?.fulfilment ?? "pickup");
  const [postageDate, setPostageDate] = useState(initial?.postageDate ?? "");
  const [lines, setLines] = useState<Line[]>(initial?.lines.length ? initial.lines : [emptyLine()]);
  const [street, setStreet] = useState(initial?.street ?? "");
  const [suburb, setSuburb] = useState(initial?.suburb ?? "");
  const [postcode, setPostcode] = useState(initial?.postcode ?? "");
  const hasAddress = Boolean(initial?.street);
  const [manual, setManual] = useState(hasAddress);
  const [pickedText, setPickedText] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const placesOff = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchSeq = useRef(0);
  const [deliveryDateId, setDeliveryDateId] = useState(initial?.deliveryDateId ?? "");
  const [deliveryFee, setDeliveryFee] = useState(initial?.deliveryFee ?? "0");
  const [deliveryCustomDate, setDeliveryCustomDate] = useState(initial?.deliveryCustomDate ?? "");
  const [deliveryCustomWindow, setDeliveryCustomWindow] = useState(initial?.deliveryCustomWindow ?? "");
  const firstLine = initial?.lines[0];
  const [pickupDateId, setPickupDateId] = useState(firstLine?.pickupDateId ?? "");
  const [pickupCustomDate, setPickupCustomDate] = useState(firstLine?.customDate ?? "");
  const [pickupCustomWindow, setPickupCustomWindow] = useState(firstLine?.customWindow ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [restoring, setRestoring] = useState(false);

  function searchAddress(value: string) {
    setPickedText(null);
    setStreet(value);
    setSuburb("");
    setPostcode("");
    clearTimeout(searchTimer.current);
    const seq = ++searchSeq.current;
    if (placesOff.current || value.trim().length < 3) return setSuggestions([]);
    searchTimer.current = setTimeout(async () => {
      try {
        const response = await fetch(`/api/places?input=${encodeURIComponent(value.trim())}`);
        if (response.status === 503) placesOff.current = true;
        const data = response.ok ? await response.json() : { suggestions: [] };
        if (seq !== searchSeq.current) return;
        setSuggestions(data.suggestions ?? []);
        setActive(-1);
      } catch {
        if (seq === searchSeq.current) setSuggestions([]);
      }
    }, 250);
  }

  function pickAddress(item: Suggestion) {
    clearTimeout(searchTimer.current);
    searchSeq.current++;
    setSuggestions([]);
    setActive(-1);
    setPickedText(item.text);
    setStreet(item.street || street);
    setSuburb(item.suburb || suburb);
    setPostcode(/^\d{4}$/.test(item.postcode) ? item.postcode : "");
  }

  function toggleManual() {
    setManual(!manual);
    setPickedText(null);
    setSuggestions([]);
    setStreet("");
    setSuburb("");
    setPostcode("");
  }

  const selectable = [...products, ...archivedProducts];
  const boxSizes = Array.from(new Set(products.flatMap((p) => p.variants.map((v) => v.quantity ?? Number(/\d+/.exec(v.label)?.[0] ?? 0))).filter((n) => n > 0))).sort((a, b) => a - b);
  const autoName = (size: string, contents: Record<string, string>) => {
    if (!size) return "";
    const picked = Object.entries(contents).map(([name, q]) => [name, Math.floor(Number(q)) || 0] as const).filter(([, q]) => q > 0);
    if (!picked.length) return `Custom box of ${size}`;
    return (picked.length === 1 ? `Box of ${size} ${picked[0][0]}` : `Custom box of ${size} (${picked.map(([name, q]) => `${q} x ${name}`).join(", ")})`);
  };
  const withAutoName = (line: Line, size: string, contents: Record<string, string>): Partial<Line> => {
    const wasAuto = !line.customName.trim() || line.customName === autoName(line.boxSize, line.contents);
    return { boxSize: size, contents, ...(wasAuto ? { customName: autoName(size, contents) } : {}) };
  };
  const contentsTotal = (line: Line) => Object.values(line.contents).reduce((sum, v) => sum + (Math.floor(Number(v)) || 0), 0);

  const patchLine = (index: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const subtotal = lines.reduce((sum, line) => {
    if (line.productId === CUSTOM) return sum + Math.max(0, Number(line.customPrice) || 0) * (Number(line.quantity) || 0);
    const variant = selectable.find((p) => p.id === line.productId)?.variants.find((v) => v.id === line.variantId);
    return sum + (variant ? variant.price * (Number(line.quantity) || 0) : 0);
  }, 0);
  const fee = Math.max(0, Number(fulfilment === "pickup" ? 0 : deliveryFee) || 0);

  const invalid = new Set<string>();
  if (!name.trim()) invalid.add("name");
  lines.forEach((line, i) => {
    if (!line.productId) invalid.add(`product-${i}`);
    if (line.productId === CUSTOM) {
      if (!line.customName.trim()) invalid.add(`cname-${i}`);
      if (!(Number(line.customPrice) >= 0) || line.customPrice.trim() === "") invalid.add(`cprice-${i}`);
      if (line.boxSize && contentsTotal(line) !== Number(line.boxSize)) invalid.add(`contents-${i}`);
    } else if (!line.variantId) invalid.add(`variant-${i}`);
    if (!(Number(line.quantity) >= 1)) invalid.add(`qty-${i}`);
  });
  if (fulfilment === "pickup") {
    if (!pickupDateId) invalid.add("pickup");
    if (pickupDateId === CUSTOM) {
      if (!pickupCustomDate) invalid.add("cdate");
      if (!pickupCustomWindow.trim()) invalid.add("cwin");
    }
  }
  if (fulfilment === "postage" && !postageDate) invalid.add("postdate");
  if (fulfilment !== "pickup") {
    if (!street.trim() || (!manual && (!pickedText || !suburb.trim() || !postcode.trim()))) invalid.add("street");
    if (manual && !suburb.trim()) invalid.add("suburb");
    if (manual && !postcode.trim()) invalid.add("postcode");
    if (fulfilment === "delivery" && !deliveryDateId) invalid.add("ddate-select");
    if (fulfilment === "delivery" && deliveryDateId === CUSTOM) {
      if (!deliveryCustomDate) invalid.add("ddate");
      if (!deliveryCustomWindow.trim()) invalid.add("dwin");
    }
  }
  const fc = (key: string, extra = "") => `field${extra ? ` ${extra}` : ""}${submitted && invalid.has(key) ? " has-error" : ""}`;

  async function restore() {
    if (saving || restoring || !order?.id) return;
    setError("");
    setRestoring(true);
    const response = await fetch("/api/admin/orders/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    setRestoring(false);
    if (!response?.ok || !result) return setError(result?.error || "Unable to restore the order");
    onCreated(result);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setSubmitted(true);
    if (invalid.size) {
      const form = event.currentTarget as HTMLElement;
      setTimeout(() => {
        const first = form.querySelector<HTMLElement>(".field.has-error");
        first?.scrollIntoView({ behavior: "smooth", block: "center" });
        first?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    setSaving(true);
    const response = await fetch("/api/admin/orders/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editing ? (order?.id as string) : undefined,
        name,
        email,
        phone,
        notes,
        fulfilment,
        lines: lines.map((line) => ({
          productId: line.productId === CUSTOM ? undefined : line.productId,
          variantId: line.productId === CUSTOM ? undefined : line.variantId,
          customProduct: line.productId === CUSTOM ? { name: line.customName.trim(), price: Number(line.customPrice), boxSize: line.boxSize ? Number(line.boxSize) : undefined, contents: line.boxSize ? Object.entries(line.contents).map(([name, q]) => ({ name, quantity: Math.floor(Number(q)) || 0 })).filter((c) => c.quantity > 0) : undefined } : undefined,
          quantity: Math.floor(Number(line.quantity)),
          pickupDateId: fulfilment === "pickup" && pickupDateId !== CUSTOM ? pickupDateId : undefined,
          customPickup: fulfilment === "pickup" && pickupDateId === CUSTOM ? { date: pickupCustomDate, window: pickupCustomWindow.trim() } : undefined,
        })),
        delivery: fulfilment !== "pickup" ? { name, street, suburb, postcode } : undefined,
        postageDate: fulfilment === "postage" ? postageDate : undefined,
        postageFee: fulfilment === "postage" ? fee : 0,
        deliveryDateId: fulfilment === "delivery" && deliveryDateId !== CUSTOM ? deliveryDateId : undefined,
        customDelivery: fulfilment === "delivery" && deliveryDateId === CUSTOM ? { date: deliveryCustomDate, window: deliveryCustomWindow.trim() } : undefined,
        deliveryFee: fulfilment === "delivery" ? fee : 0,
      }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    setSaving(false);
    if (!response?.ok || !result) return setError(result?.error || editing ? "Unable to update the order" : "Unable to create the order");
    onCreated(result);
  }

  return (
    <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form className="admin-confirm-modal admin-order-modal admin-create-order" role="dialog" aria-modal="true" aria-labelledby="create-order-title" onSubmit={submit}>
        <div className="admin-order-head">
          <h2 id="create-order-title">{editing ? "Edit order" : "Create order"}</h2>
          <button className="btn btn-light admin-order-close" type="button" aria-label="Close modal" title="Close" onClick={onClose} disabled={saving}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </div>
        <div className="admin-order-scroll">
        <p className="admin-create-order-note">{editing ? (order?.manual ? "Updates this order. No emails are sent." : "Overrides this Stripe order. The payment itself isn't changed and no emails are sent. Use Restore to default to undo.") : "Adds an order without taking payment. No emails are sent."}</p>

        <div className="admin-create-order-grid">
          <div className={fc("name")}>
            <label htmlFor="co-name">Name</label>
            <input id="co-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          {submitted && invalid.has("name") && <p className="field-error" role="alert">Enter the customer&apos;s name</p>}
</div>
          <div className="field">
            <label htmlFor="co-email">Email (optional)</label>
            <input id="co-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="co-phone">Phone (optional)</label>
            <input id="co-phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label id="co-fulfilment-label">Collection</label>
            <PremiumSelect
              labelId="co-fulfilment-label"
              value={fulfilment}
              options={[{ value: "pickup", label: "Pickup" }, { value: "delivery", label: "Delivery" }, { value: "postage", label: "Postage" }]}
              placeholder="Collection"
              onChange={(value) => setFulfilment(value as Fulfilment)}
            />
          </div>
          {fulfilment === "pickup" && (
            <>
              <div className={fc("pickup", "admin-create-order-wide")}>
                <label id="co-pickup-label">Pickup date</label>
                <PremiumSelect
                  labelId="co-pickup-label"
                  value={pickupDateId}
                  options={[...pickupDates.filter(notPast).map((d) => ({ value: d.id, label: dateLabel(d) })), { value: CUSTOM, label: "Custom date…" }]}
                  placeholder="Choose a pickup date"
                  onChange={(value) => {
                    setPickupDateId(value);
                    if (value === CUSTOM && !pickupCustomDate) {
                      setPickupCustomDate(new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Melbourne" }));
                    }
                  }}
                />
                {submitted && invalid.has("pickup") && <p className="field-error" role="alert">Choose a pickup date</p>}
              </div>
              {pickupDateId === CUSTOM && (
                <>
                  <div className={fc("cdate")}>
                    <label htmlFor="co-cdate">Custom date</label>
                    <DatePicker id="co-cdate" min={todayIso()} value={pickupCustomDate} onChange={setPickupCustomDate} />
                    {submitted && invalid.has("cdate") && <p className="field-error" role="alert">Enter a date</p>}
                  </div>
                  <div className={fc("cwin")}>
                    <label htmlFor="co-cwin">Time window</label>
                    <input id="co-cwin" value={pickupCustomWindow} maxLength={60} placeholder="e.g. 10am – 12pm" onChange={(e) => setPickupCustomWindow(e.target.value)} autoComplete="off" />
                    {submitted && invalid.has("cwin") && <p className="field-error" role="alert">Enter a time window</p>}
                  </div>
                </>
              )}
            </>
          )}
          {fulfilment !== "pickup" && (
            <>
            <div className={fc("street", "admin-create-order-wide")}>
              <label htmlFor="co-street">{manual ? "Street address" : fulfilment === "postage" ? "Postage address" : "Delivery address"}</label>
              <div className="co-suggest">
                <input
                  id="co-street"
                  autoComplete="off"
                  maxLength={120}
                  {...(manual ? {} : { role: "combobox", "aria-expanded": suggestions.length > 0, "aria-controls": "co-street-list", "aria-autocomplete": "list" as const })}
                  placeholder={manual ? "" : "Search and select an address"}
                  value={!manual && pickedText ? pickedText : street}
                  onChange={(e) => (manual ? setStreet(e.target.value) : searchAddress(e.target.value))}
                  onBlur={() => { searchSeq.current++; clearTimeout(searchTimer.current); setSuggestions([]); }}
                  onKeyDown={(e) => {
                    if (!suggestions.length) return;
                    if (e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % suggestions.length); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + suggestions.length) % suggestions.length); }
                    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pickAddress(suggestions[active]); }
                    else if (e.key === "Escape") setSuggestions([]);
                  }}
                />
                {!manual && suggestions.length > 0 && (
                  <ul id="co-street-list" role="listbox" className="co-suggest-list">
                    {suggestions.map((item, index) => (
                      <li key={item.placeId} role="option" aria-selected={index === active} className={index === active ? "is-active" : undefined} onMouseDown={(e) => { e.preventDefault(); pickAddress(item); }}>{item.text}</li>
                    ))}
                  </ul>
                )}
              </div>
              {submitted && invalid.has("street") && <p className="field-error" role="alert">{manual ? "Enter the street address" : "Select an address from the suggestions, or enter it manually"}</p>}
            </div>
            {manual && (
              <div className="admin-create-order-wide co-manual-grid">
                <div className={fc("suburb")}>
                  <label htmlFor="co-suburb">Suburb</label>
                  <input id="co-suburb" value={suburb} onChange={(e) => setSuburb(e.target.value)} autoComplete="off" maxLength={60} />
                  {submitted && invalid.has("suburb") && <p className="field-error" role="alert">Enter the suburb</p>}
                </div>
                <div className="field">
                  <label htmlFor="co-state">State</label>
                  <div className="co-state">
                    <input id="co-state" value="VIC" readOnly tabIndex={-1} />
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 7.5 5 5 5-5" /></svg>
                  </div>
                </div>
                <div className={fc("postcode")}>
                  <label htmlFor="co-postcode">Postcode</label>
                  <input id="co-postcode" inputMode="numeric" maxLength={4} value={postcode} onChange={(e) => setPostcode(e.target.value.replace(/\D/g, ""))} autoComplete="off" />
                  {submitted && invalid.has("postcode") && <p className="field-error" role="alert">Enter the postcode</p>}
                </div>
              </div>
            )}
            <div className="admin-create-order-wide">
              <button type="button" className="co-address-toggle" onClick={toggleManual}>{manual ? "Search for address instead" : "Enter address manually"}</button>
            </div>
            {fulfilment === "postage" && (
              <div className={fc("postdate")}>
                <label htmlFor="co-postdate">Postage date</label>
                <DatePicker id="co-postdate" value={postageDate} onChange={setPostageDate} />
                {submitted && invalid.has("postdate") && <p className="field-error" role="alert">Choose a postage date</p>}
              </div>
            )}
            {fulfilment === "delivery" && (
            <>
            <div className={fc("ddate-select")}>
              <label id="co-delivery-date-label">Delivery date</label>
              <PremiumSelect
                labelId="co-delivery-date-label"
                value={deliveryDateId}
                options={[...deliveryDates.filter(notPast).map((d) => ({ value: d.id, label: dateLabel(d) })), { value: CUSTOM, label: "Custom date…" }]}
                placeholder="Choose a delivery date"
                onChange={setDeliveryDateId}
              />
            {submitted && invalid.has("ddate-select") && <p className="field-error" role="alert">Choose a delivery date</p>}
</div>
            {deliveryDateId === CUSTOM && (
              <>
                <div className={fc("ddate")}>
                  <label htmlFor="co-ddate">Custom date</label>
                  <DatePicker id="co-ddate" min={todayIso()} value={deliveryCustomDate} onChange={setDeliveryCustomDate} />
                {submitted && invalid.has("ddate") && <p className="field-error" role="alert">Enter a date</p>}
</div>
                <div className={fc("dwin")}>
                  <label htmlFor="co-dwin">Time window</label>
                  <input id="co-dwin" value={deliveryCustomWindow} maxLength={60} placeholder="e.g. 10am – 12pm" onChange={(e) => setDeliveryCustomWindow(e.target.value)} autoComplete="off" />
                {submitted && invalid.has("dwin") && <p className="field-error" role="alert">Enter a time window</p>}
</div>
              </>
            )}
            </>
            )}
            <div className="field">
              <label htmlFor="co-fee">{fulfilment === "postage" ? "Postage fee ($)" : "Delivery fee ($)"}</label>
              <NumberInput id="co-fee" min={0} step={0.01} value={deliveryFee} onChange={setDeliveryFee} />
            </div>
            </>
          )}
        </div>

        <div className="admin-create-order-items">
          {lines.map((line, index) => {
            const product = selectable.find((p) => p.id === line.productId);
            return (
              <div className="admin-create-order-line" key={index}>
                <div className={fc(`product-${index}`)}>
                  <label id={`co-product-${index}`}>Product</label>
                  <PremiumSelect
                    labelId={`co-product-${index}`}
                    value={line.productId}
                    options={[...selectable.map((p) => ({ value: p.id, label: archivedProducts.some((a) => a.id === p.id) ? `${p.name} (archived)` : p.name })), { value: CUSTOM, label: "Custom product…" }]}
                    placeholder="Choose a product"
                    onChange={(value) => patchLine(index, { productId: value, variantId: "" })}
                  />
                {submitted && invalid.has(`product-${index}`) && <p className="field-error" role="alert">Choose a product</p>}
</div>
                {line.productId === CUSTOM ? (
                  <div className={fc(`cprice-${index}`)}>
                    <label htmlFor={`co-cprice-${index}`}>Price each ($)</label>
                    <NumberInput id={`co-cprice-${index}`} min={0} step={0.01} value={line.customPrice} onChange={(v) => patchLine(index, { customPrice: v })} />
                    {submitted && invalid.has(`cprice-${index}`) && <p className="field-error" role="alert">Enter a price</p>}
                  </div>
                ) : (
                <div className={fc(`variant-${index}`)}>
                  <label id={`co-variant-${index}`}>Size</label>
                  <PremiumSelect
                    labelId={`co-variant-${index}`}
                    value={line.variantId}
                    disabled={!product}
                    options={(product?.variants ?? []).map((v) => ({ value: v.id, label: `${v.label} · ${money(v.price)}` }))}
                    placeholder="Choose a size"
                    onChange={(value) => patchLine(index, { variantId: value })}
                  />
                {submitted && invalid.has(`variant-${index}`) && <p className="field-error" role="alert">Choose a size</p>}
</div>
                )}
                <div className={fc(`qty-${index}`, "admin-create-order-qty")}>
                  <label htmlFor={`co-qty-${index}`}>Qty</label>
                  <NumberInput id={`co-qty-${index}`} min={1} max={100} value={line.quantity} onChange={(v) => patchLine(index, { quantity: v })} />
                {submitted && invalid.has(`qty-${index}`) && <p className="field-error" role="alert">Enter a quantity</p>}
</div>
                {line.productId === CUSTOM && (
                  <div className={fc(`cname-${index}`, "admin-create-order-date")}>
                    <label htmlFor={`co-cname-${index}`}>Product name</label>
                    <input id={`co-cname-${index}`} value={line.customName} onChange={(e) => patchLine(index, { customName: e.target.value })} autoComplete="off" />
                    {submitted && invalid.has(`cname-${index}`) && <p className="field-error" role="alert">Enter a product name</p>}
                  </div>
                )}
                {line.productId === CUSTOM && (
                  <div className="field admin-create-order-date">
                    <label id={`co-box-${index}`}>Box size (optional)</label>
                    <PremiumSelect
                      labelId={`co-box-${index}`}
                      value={line.boxSize}
                      options={[{ value: "", label: "No box" }, ...boxSizes.map((n) => ({ value: String(n), label: `Box of ${n}` }))]}
                      placeholder="No box"
                      onChange={(value) => patchLine(index, withAutoName(line, value, {}))}
                    />
                  </div>
                )}
                {line.productId === CUSTOM && line.boxSize && (
                  <div className={fc(`contents-${index}`, "admin-create-order-date admin-box-contents")}>
                    {Object.keys(line.contents).map((recipe) => (
                      <div className="admin-box-contents-row" key={recipe}>
                        <span>{recipe}</span>
                        <div className="field"><NumberInput id={`co-contents-${index}-${recipe}`} min={1} max={Number(line.boxSize)} value={line.contents[recipe]} onChange={(v) => patchLine(index, withAutoName(line, line.boxSize, { ...line.contents, [recipe]: v }))} /></div>
                        <button type="button" className="admin-box-contents-delete" aria-label={`Remove ${recipe}`} title="Delete" onClick={() => patchLine(index, withAutoName(line, line.boxSize, Object.fromEntries(Object.entries(line.contents).filter(([n]) => n !== recipe))))}><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.7 10a1.5 1.5 0 0 0 1.5 1.4h4.6a1.5 1.5 0 0 0 1.5-1.4l.7-10M8.5 9v5M11.5 9v5" /></svg></button>
                      </div>
                    ))}
                    {addingRecipe === index ? (
                      <div className="field">
                        <label id={`co-addrecipe-${index}`}>Recipe</label>
                        <PremiumSelect
                          searchable
                          defaultOpen
                          onClose={() => setAddingRecipe(null)}
                          labelId={`co-addrecipe-${index}`}
                          value=""
                          placeholder="Search for a recipe"
                          options={recipeNames.filter((n) => !(n in line.contents)).map((n) => ({ value: n, label: n }))}
                          onChange={(value) => { if (value) patchLine(index, withAutoName(line, line.boxSize, { ...line.contents, [value]: "1" })); setAddingRecipe(null); }}
                        />
                      </div>
                    ) : (
                      <button type="button" className="admin-text-button admin-create-order-add" onClick={() => setAddingRecipe(index)}>
                        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M10 6.75v6.5M6.75 10h6.5" /></svg>
                        Add recipe
                      </button>
                    )}
                    {submitted && invalid.has(`contents-${index}`) && <p className="field-error" role="alert">Choose exactly {line.boxSize} recipes</p>}
                  </div>
                )}
                {lines.length > 1 && (
                  <button type="button" className="admin-text-button admin-create-order-remove" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M6.75 10h6.5" /></svg>
                    Remove
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="admin-text-button admin-create-order-add" onClick={() => setLines((current) => [...current, emptyLine()])}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M10 6.75v6.5M6.75 10h6.5" /></svg>
            Add another item
          </button>
        </div>

        <div className="field admin-create-order-notes">
          <label htmlFor="co-notes">Notes (optional)</label>
          <textarea id="co-notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {error && <p className="admin-reply-error" role="alert">{error}</p>}
        </div>
        <div className="admin-confirm-actions admin-create-order-footer">
          <span className="admin-create-order-total">Total {money(subtotal + fee)}</span>
          {Boolean(order?.original) && (
            <button className="btn btn-light" type="button" onClick={() => void restore()} disabled={saving || restoring}>{restoring ? "Restoring..." : "Restore to default"}</button>
          )}
          <button className="btn btn-light" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} type="submit" disabled={saving}>{saving && <span className="btn-spinner" aria-hidden="true" />}{editing ? "Save changes" : "Create order"}</button>
        </div>
      </form>
    </div>
  );
}
