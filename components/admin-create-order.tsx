"use client";

import { DatePicker } from "./date-picker";
import { useState } from "react";
import PremiumSelect from "./premium-select";

type Variant = { id: string; label: string; price: number };
type ProductOption = { id: string; name: string; variants: Variant[] };
type DateOption = { id: string; date: string; window: string };
type Line = { productId: string; variantId: string; quantity: string; pickupDateId: string; customDate: string; customWindow: string; customName: string; customPrice: string };
const CUSTOM = "custom";

const emptyLine = (): Line => ({ productId: "", variantId: "", quantity: "1", pickupDateId: "", customDate: "", customWindow: "", customName: "", customPrice: "" });
const money = (value: number) => `$${value.toFixed(2).replace(/\.00$/, "")}`;
const dateLabel = (item: DateOption) => `${item.date} · ${item.window}`;

function initialFromOrder(order: Record<string, any>, pickupDates: DateOption[], deliveryDates: DateOption[]) {
  const isDelivery = order.fulfilment === "delivery";
  const lines: Line[] = (order.lines ?? []).map((line: Record<string, any>) => {
    const base = emptyLine();
    base.quantity = String(line.quantity ?? 1);
    if (line.productId === CUSTOM) {
      base.productId = CUSTOM;
      base.customName = line.productName ?? "";
      base.customPrice = String(line.unitPrice ?? "");
    } else {
      base.productId = line.productId ?? "";
      base.variantId = line.variantId ?? "";
    }
    if (!isDelivery) {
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
    fulfilment: (isDelivery ? "delivery" : "pickup") as "pickup" | "delivery",
    lines,
    street: order.delivery?.street ?? "",
    suburb: order.delivery?.suburb ?? "",
    postcode: order.delivery?.postcode ?? "",
    deliveryDateId: isDelivery && slot ? (match ? match.id : CUSTOM) : "",
    deliveryCustomDate: isDelivery && slot && !match ? slot.date ?? "" : "",
    deliveryCustomWindow: isDelivery && slot && !match ? slot.window ?? "" : "",
    deliveryFee: String(order.deliveryFee ?? 0),
  };
}

export default function AdminCreateOrder({
  products,
  pickupDates,
  deliveryDates,
  order,
  onClose,
  onCreated,
}: {
  products: ProductOption[];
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
  const [fulfilment, setFulfilment] = useState<"pickup" | "delivery">(initial?.fulfilment ?? "pickup");
  const [lines, setLines] = useState<Line[]>(initial?.lines.length ? initial.lines : [emptyLine()]);
  const [street, setStreet] = useState(initial?.street ?? "");
  const [suburb, setSuburb] = useState(initial?.suburb ?? "");
  const [postcode, setPostcode] = useState(initial?.postcode ?? "");
  const [deliveryDateId, setDeliveryDateId] = useState(initial?.deliveryDateId ?? "");
  const [deliveryFee, setDeliveryFee] = useState(initial?.deliveryFee ?? "0");
  const [deliveryCustomDate, setDeliveryCustomDate] = useState(initial?.deliveryCustomDate ?? "");
  const [deliveryCustomWindow, setDeliveryCustomWindow] = useState(initial?.deliveryCustomWindow ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const patchLine = (index: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const subtotal = lines.reduce((sum, line) => {
    if (line.productId === CUSTOM) return sum + Math.max(0, Number(line.customPrice) || 0) * (Number(line.quantity) || 0);
    const variant = products.find((p) => p.id === line.productId)?.variants.find((v) => v.id === line.variantId);
    return sum + (variant ? variant.price * (Number(line.quantity) || 0) : 0);
  }, 0);
  const fee = Math.max(0, Number(fulfilment === "delivery" ? deliveryFee : 0) || 0);

  const invalid = new Set<string>();
  if (!name.trim()) invalid.add("name");
  lines.forEach((line, i) => {
    if (!line.productId) invalid.add(`product-${i}`);
    if (line.productId === CUSTOM) {
      if (!line.customName.trim()) invalid.add(`cname-${i}`);
      if (!(Number(line.customPrice) >= 0) || line.customPrice.trim() === "") invalid.add(`cprice-${i}`);
    } else if (!line.variantId) invalid.add(`variant-${i}`);
    if (!(Number(line.quantity) >= 1)) invalid.add(`qty-${i}`);
    if (fulfilment === "pickup") {
      if (!line.pickupDateId) invalid.add(`pickup-${i}`);
      if (line.pickupDateId === CUSTOM) {
        if (!line.customDate) invalid.add(`cdate-${i}`);
        if (!line.customWindow.trim()) invalid.add(`cwin-${i}`);
      }
    }
  });
  if (fulfilment === "delivery") {
    if (!street.trim()) invalid.add("street");
    if (!suburb.trim()) invalid.add("suburb");
    if (!postcode.trim()) invalid.add("postcode");
    if (!deliveryDateId) invalid.add("ddate-select");
    if (deliveryDateId === CUSTOM) {
      if (!deliveryCustomDate) invalid.add("ddate");
      if (!deliveryCustomWindow.trim()) invalid.add("dwin");
    }
  }
  const fc = (key: string, extra = "") => `field${extra ? ` ${extra}` : ""}${submitted && invalid.has(key) ? " has-error" : ""}`;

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
          customProduct: line.productId === CUSTOM ? { name: line.customName.trim(), price: Number(line.customPrice) } : undefined,
          quantity: Math.floor(Number(line.quantity)),
          pickupDateId: fulfilment === "pickup" && line.pickupDateId !== CUSTOM ? line.pickupDateId : undefined,
          customPickup: fulfilment === "pickup" && line.pickupDateId === CUSTOM ? { date: line.customDate, window: line.customWindow.trim() } : undefined,
        })),
        delivery: fulfilment === "delivery" ? { name, street, suburb, postcode } : undefined,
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
        <p className="admin-create-order-note">{editing ? "Updates this order. No emails are sent." : "Adds an order without taking payment. No emails are sent."}</p>

        <div className="admin-create-order-grid">
          <div className={fc("name")}>
            <label htmlFor="co-name">Name</label>
            <input id="co-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          {submitted && invalid.has("name") && <p className="field-error" role="alert">Enter the customer's name</p>}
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
              options={[{ value: "pickup", label: "Pickup" }, { value: "delivery", label: "Delivery" }]}
              placeholder="Collection"
              onChange={(value) => setFulfilment(value as "pickup" | "delivery")}
            />
          </div>
        </div>

        <div className="admin-create-order-items">
          {lines.map((line, index) => {
            const product = products.find((p) => p.id === line.productId);
            return (
              <div className="admin-create-order-line" key={index}>
                <div className={fc(`product-${index}`)}>
                  <label id={`co-product-${index}`}>Product</label>
                  <PremiumSelect
                    labelId={`co-product-${index}`}
                    value={line.productId}
                    options={[...products.map((p) => ({ value: p.id, label: p.name })), { value: CUSTOM, label: "Custom product…" }]}
                    placeholder="Choose a product"
                    onChange={(value) => patchLine(index, { productId: value, variantId: "" })}
                  />
                {submitted && invalid.has(`product-${index}`) && <p className="field-error" role="alert">Choose a product</p>}
</div>
                {line.productId === CUSTOM ? (
                  <div className={fc(`cprice-${index}`)}>
                    <label htmlFor={`co-cprice-${index}`}>Price each ($)</label>
                    <input id={`co-cprice-${index}`} type="number" min={0} step="0.01" value={line.customPrice} onChange={(e) => patchLine(index, { customPrice: e.target.value })} />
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
                  <input id={`co-qty-${index}`} type="number" min={1} max={100} value={line.quantity} onChange={(e) => patchLine(index, { quantity: e.target.value })} />
                {submitted && invalid.has(`qty-${index}`) && <p className="field-error" role="alert">Enter a quantity</p>}
</div>
                {line.productId === CUSTOM && (
                  <div className={fc(`cname-${index}`, "admin-create-order-date")}>
                    <label htmlFor={`co-cname-${index}`}>Product name</label>
                    <input id={`co-cname-${index}`} value={line.customName} maxLength={120} onChange={(e) => patchLine(index, { customName: e.target.value })} autoComplete="off" />
                    {submitted && invalid.has(`cname-${index}`) && <p className="field-error" role="alert">Enter a product name</p>}
                  </div>
                )}
                {fulfilment === "pickup" && (
                  <div className={fc(`pickup-${index}`, "admin-create-order-date")}>
                    <label id={`co-pickup-${index}`}>Pickup date</label>
                    <PremiumSelect
                      labelId={`co-pickup-${index}`}
                      value={line.pickupDateId}
                      options={[...pickupDates.map((d) => ({ value: d.id, label: dateLabel(d) })), { value: CUSTOM, label: "Custom date…" }]}
                      placeholder="Choose a pickup date"
                      onChange={(value) => patchLine(index, { pickupDateId: value })}
                    />
                  {submitted && invalid.has(`pickup-${index}`) && <p className="field-error" role="alert">Choose a pickup date</p>}
</div>
                )}
                {fulfilment === "pickup" && line.pickupDateId === CUSTOM && (
                  <>
                    <div className={fc(`cdate-${index}`)}>
                      <label htmlFor={`co-cdate-${index}`}>Custom date</label>
                      <DatePicker id={`co-cdate-${index}`} value={line.customDate} onChange={(v) => patchLine(index, { customDate: v })} />
                    {submitted && invalid.has(`cdate-${index}`) && <p className="field-error" role="alert">Enter a date</p>}
</div>
                    <div className={fc(`cwin-${index}`)}>
                      <label htmlFor={`co-cwin-${index}`}>Time window</label>
                      <input id={`co-cwin-${index}`} value={line.customWindow} maxLength={60} placeholder="e.g. 10am – 12pm" onChange={(e) => patchLine(index, { customWindow: e.target.value })} autoComplete="off" />
                    {submitted && invalid.has(`cwin-${index}`) && <p className="field-error" role="alert">Enter a time window</p>}
</div>
                  </>
                )}
                {lines.length > 1 && (
                  <button type="button" className="admin-text-button admin-create-order-remove" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>
                    Remove
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="admin-text-button" onClick={() => setLines((current) => [...current, emptyLine()])}>
            Add another item
          </button>
        </div>

        {fulfilment === "delivery" && (
          <div className="admin-create-order-grid">
            <div className={fc("street", "admin-create-order-wide")}>
              <label htmlFor="co-street">Street address</label>
              <input id="co-street" value={street} onChange={(e) => setStreet(e.target.value)} autoComplete="off" />
            {submitted && invalid.has("street") && <p className="field-error" role="alert">Enter the street address</p>}
</div>
            <div className={fc("suburb")}>
              <label htmlFor="co-suburb">Suburb</label>
              <input id="co-suburb" value={suburb} onChange={(e) => setSuburb(e.target.value)} autoComplete="off" />
            {submitted && invalid.has("suburb") && <p className="field-error" role="alert">Enter the suburb</p>}
</div>
            <div className={fc("postcode")}>
              <label htmlFor="co-postcode">Postcode</label>
              <input id="co-postcode" inputMode="numeric" value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="off" />
            {submitted && invalid.has("postcode") && <p className="field-error" role="alert">Enter the postcode</p>}
</div>
            <div className={fc("ddate-select")}>
              <label id="co-delivery-date-label">Delivery date</label>
              <PremiumSelect
                labelId="co-delivery-date-label"
                value={deliveryDateId}
                options={[...deliveryDates.map((d) => ({ value: d.id, label: dateLabel(d) })), { value: CUSTOM, label: "Custom date…" }]}
                placeholder="Choose a delivery date"
                onChange={setDeliveryDateId}
              />
            {submitted && invalid.has("ddate-select") && <p className="field-error" role="alert">Choose a delivery date</p>}
</div>
            {deliveryDateId === CUSTOM && (
              <>
                <div className={fc("ddate")}>
                  <label htmlFor="co-ddate">Custom date</label>
                  <DatePicker id="co-ddate" value={deliveryCustomDate} onChange={setDeliveryCustomDate} />
                {submitted && invalid.has("ddate") && <p className="field-error" role="alert">Enter a date</p>}
</div>
                <div className={fc("dwin")}>
                  <label htmlFor="co-dwin">Time window</label>
                  <input id="co-dwin" value={deliveryCustomWindow} maxLength={60} placeholder="e.g. 10am – 12pm" onChange={(e) => setDeliveryCustomWindow(e.target.value)} autoComplete="off" />
                {submitted && invalid.has("dwin") && <p className="field-error" role="alert">Enter a time window</p>}
</div>
              </>
            )}
            <div className="field">
              <label htmlFor="co-fee">Delivery fee ($)</label>
              <input id="co-fee" type="number" min={0} step="0.01" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} />
            </div>
          </div>
        )}

        <div className="field admin-create-order-notes">
          <label htmlFor="co-notes">Notes (optional)</label>
          <textarea id="co-notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {error && <p className="admin-reply-error" role="alert">{error}</p>}
        </div>
        <div className="admin-confirm-actions admin-create-order-footer">
          <span className="admin-create-order-total">Total {money(subtotal + fee)}</span>
          <button className="btn btn-light" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className={`btn btn-dark${saving ? " btn-loading" : ""}`} type="submit" disabled={saving}>{saving && <span className="btn-spinner" aria-hidden="true" />}{editing ? "Save changes" : "Create order"}</button>
        </div>
      </form>
    </div>
  );
}
