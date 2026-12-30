"use client";

import Link from "next/link";
import { motionDuration } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";
import { GiftCardArt } from "@/components/gift-card-buy";
import { giftLineTotal, useCart, type CartLine, type GiftLine } from "@/components/cart-context";
import PremiumSelect from "@/components/premium-select";
import QuantityControl from "@/components/quantity-control";
import { cardForProduct, type CardOption, type Promo } from "@/lib/card";
import { isDateClosed, productSlugFromName } from "@/lib/catalog";
import { formatPickupDate } from "@/lib/format-date";
import { addressShapeOk, manualAddressOk, streetOk, suburbOk } from "@/lib/address";
import { deliveryFeeFor, postcodeAllowed, type DeliveryOption } from "@/lib/delivery";

type Mode = "pickup" | "delivery";
type Suggestion = { placeId: string; text: string; street: string; suburb: string; postcode: string; state?: string };
const empty = { name: "", street: "", suburb: "", postcode: "", state: "VIC" };

export default function CheckoutView({ delivery, card, promo, images, giftImage }: { delivery: DeliveryOption; card: CardOption; promo: Promo | null; images: Record<string, string>; giftImage?: string }) {
  const { lines, gifts, removeGift, ready, remove, clear, setQuantity, setLineCard } = useCart();
  const itemCount = lines.length + gifts.length;
  const [form, setForm] = useState(empty);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [giftInput, setGiftInput] = useState("");
  const [gift, setGift] = useState<{ code: string; balance: number } | null>(null);
  const [giftMessage, setGiftMessage] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  const [addressFailure, setAddressFailure] = useState<{ message: string; key: string } | null>(null);
  const [removingLast, setRemovingLast] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [alertLeaving, setAlertLeaving] = useState(false);
  const [emptyAppearing, setEmptyAppearing] = useState(false);
  const removeTimeout = useRef<number | null>(null);

  useEffect(() => () => {
    if (removeTimeout.current !== null) window.clearTimeout(removeTimeout.current);
  }, []);

  useEffect(() => {
    if (!emptyAppearing || itemCount > 0) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [emptyAppearing, itemCount]);

  const [pendingRemoval, setPendingRemoval] = useState<CartLine | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [modalLeaving, setModalLeaving] = useState(false);

  function closeModal(after?: () => void) {
    setModalLeaving(true);
    after?.();
    window.setTimeout(() => {
      setPendingRemoval(null);
      setConfirmClear(false);
      setModalLeaving(false);
    }, 200);
  }

  function removeLine(key: string | null) {
    if (removeTimeout.current !== null) return;
    const last = key === null || itemCount === 1;
    const drop = () => (key === null ? clear() : (remove(key), removeGift(key)));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      if (last) {
        setEmptyAppearing(true);
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      }
      return drop();
    }
    if (last) {
      setRemovingLast(true);
      window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    } else setRemovingKey(key);
    removeTimeout.current = window.setTimeout(() => {
      drop();
      setRemovingLast(false);
      setRemovingKey(null);
      if (last) setEmptyAppearing(true);
      removeTimeout.current = null;
    }, motionDuration(last ? "panel" : "exit", last ? 320 : 220));
  }
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [manual, setManual] = useState(false);
  const [pickedText, setPickedText] = useState<string | null>(null);
  const placesOff = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchSeq = useRef(0);

  useEffect(() => {
    if (!error) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAlertLeaving(false);
    const timer = setTimeout(dismissError, 8000);
    return () => clearTimeout(timer);
  }, [error]);

  function dismissError() {
    setAlertLeaving(true);
    window.setTimeout(() => {
      setError("");
      setAlertLeaving(false);
    }, motionDuration("exit", 220));
  }

  function searchAddress(value: string) {
    setPickedText(null);
    setForm((current) => ({ ...current, street: value, suburb: "", postcode: "", state: "VIC" }));
    clearTimeout(searchTimer.current);
    const seq = ++searchSeq.current;
    if (placesOff.current || value.trim().length < 3) return setSuggestions([]);
    searchTimer.current = setTimeout(async () => {
      try {
        const response = await fetch(`/api/places?${delivery.mode === "postage" ? "any=1&" : ""}input=${encodeURIComponent(value.trim())}`);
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
    setForm((current) => ({ ...current, street: item.street || current.street, suburb: item.suburb || current.suburb, postcode: /^\d{4}$/.test(item.postcode) ? item.postcode : "", state: item.state || "VIC" }));
  }

  const prettyDate = (date: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? formatPickupDate(date) : date);
  const openSlot = delivery.slots.find((slot) => !isDateClosed(slot));
  const modeOf = (line: CartLine): Mode => line.fulfilment ?? "pickup";
  const whenOf = (line: CartLine, option: Mode) => (option === "delivery" ? (delivery.mode === "postage" ? undefined : line.deliverySlot ?? openSlot) : { date: line.pickupDate, window: line.pickupWindow });
  const cardFor = (line: CartLine) => cardForProduct(card, promo, line.productId);
  const cardsOf = (line: CartLine) => (card.enabled ? line.cardMessages?.length ?? 0 : 0);
  const amountOf = (line: CartLine) => line.unitPrice * line.quantity + cardsOf(line) * cardFor(line).price;

  const groupOf = (option: Mode) => {
    const group = lines.filter((line) => modeOf(line) === option);
    const sum = group.reduce((acc, line) => acc + amountOf(line), 0);
    const slots = new Map<string, { label: string; sort: string; lines: CartLine[] }>();
    for (const line of group) {
      const when = whenOf(line, option);
      const key = when ? `${when.date}|${when.window}` : "";
      const entry = slots.get(key) ?? { label: when ? `${prettyDate(when.date)}${when.window ? `, ${when.window}` : ""}` : "Australia Post", sort: key, lines: [] };
      entry.lines.push(line);
      slots.set(key, entry);
    }
    const whens = Array.from(slots.values()).sort((x, y) => x.sort.localeCompare(y.sort));
    return { option, lines: group, sum, whens };
  };
  const groups = { pickup: groupOf("pickup"), delivery: groupOf("delivery") };
  const giftsSum = gifts.reduce((acc, item) => acc + giftLineTotal(item), 0);
  const subtotal = groups.pickup.sum + groups.delivery.sum;
  const hasDelivery = groups.delivery.lines.length > 0;
  const pickupFee = groups.pickup.lines.length ? delivery.pickupFee : 0;
  const deliveryFee = hasDelivery ? deliveryFeeFor(delivery, groups.delivery.sum) : 0;
  const postcodeFilled = /^\d{4}$/.test(form.postcode.trim());
  const postcodeOk = postcodeAllowed(form.postcode, delivery.postcodes);
  const outOfRange = hasDelivery && postcodeFilled && !postcodeOk;
  const missing = hasDelivery && Object.values(form).some((value) => !value.trim());
  const shapeOk = manual ? manualAddressOk(form.street, form.suburb) : addressShapeOk(form.street, form.suburb);
  const blocked = hasDelivery && (missing || !postcodeOk || !shapeOk);
  const preGiftTotal = subtotal + pickupFee + deliveryFee;
  const giftApplied = gift ? Math.min(gift.balance, preGiftTotal) : 0;
  const total = preGiftTotal - giftApplied + giftsSum;
  async function applyGift() {
    if (!giftInput.trim() || giftBusy) return;
    setGiftBusy(true);
    setGiftMessage("");
    const response = await fetch("/api/gift-cards/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: giftInput }) }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setGiftBusy(false);
    if (!response?.ok) {
      setGift(null);
      setGiftMessage(data?.error || "Unable to check that code");
      return;
    }
    setGift({ code: data.code, balance: data.balance });
    setGiftInput("");
  }
  const set = (key: keyof typeof empty) => (event: React.ChangeEvent<HTMLInputElement>) => { const value = event.target.value; setForm((current) => ({ ...current, [key]: value })); };
  const money = (value: number) => (value === 0 ? "Free" : `$${value.toFixed(2)}`);
  const optionTitle = (option: Mode) => (option === "pickup" ? delivery.pickupTitle : delivery.deliveryTitle === "Postage" ? "Delivery" : delivery.deliveryTitle);

  const addressKey = `${form.street}|${form.suburb}|${form.postcode}`;
  const addressNotFound = addressFailure && addressFailure.key === addressKey ? addressFailure.message : "";

  async function pay() {
    setTouched(true);
    if (blocked) {
      const target = ["name", "street", "suburb", "postcode"].find((key) => key === "postcode" ? !postcodeOk : key === "street" ? !(manual ? form.street.trim().length >= 3 : streetOk(form.street)) : key === "suburb" ? !suburbOk(form.suburb) : !form[key as keyof typeof form].trim());
      const input = target && (document.getElementById(`delivery-${target}`) ?? document.getElementById("delivery-street"));
      if (input) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        input.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        input.focus({ preventScroll: true });
      }
      return;
    }
    setBusy(true);
    setError("");
    setAddressFailure(null);
    const slot = hasDelivery ? whenOf(groups.delivery.lines[0], "delivery") : undefined;
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gifts: gifts.map(({ key, fee, ...item }) => { void key; void fee; return item; }),
          lines: lines.map((line) => ({ ...line, fulfilment: modeOf(line), ...(modeOf(line) === "delivery" ? { deliverySlot: whenOf(line, "delivery") } : {}) })),
          fulfilment: hasDelivery ? "delivery" : "pickup",
          ...(hasDelivery && slot ? { deliverySlot: slot } : {}),
          ...(hasDelivery ? { delivery: { ...form, source: manual ? "manual" : "autofill" } } : {}),
          ...(gift ? { giftCode: gift.code } : {}),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.url !== "string") {
        setBusy(false);
        if (data.field !== "street") {
          setError(data.error || "Checkout could not be started");
          return;
        }
        setAddressFailure({ message: data.error, key: addressKey });
        const input = document.getElementById("delivery-street");
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        input?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        input?.focus({ preventScroll: true });
        return;
      }
      window.location.assign(data.url);
    } catch {
      setError("Checkout could not be started. Please check your connection and try again.");
      setBusy(false);
    }
  }

  const emptyView = (
    <div className={`cart-empty${emptyAppearing ? " is-appearing" : ""}`}>
      <h2>No crumbs left</h2>
      <Link className="btn btn-dark btn-arrow" href="/crumbs">
        Explore crumbs
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <path d="m7 4.5 5.5 5.5L7 15.5" />
        </svg>
      </Link>
    </div>
  );

  if (!ready || itemCount === 0) {
    return (
      <>
        <section className="page-hero"><div className="shell"><h1 className="page-title">Your order</h1></div></section>
        <section className="section cart-section"><div className="shell">{ready ? emptyView : null}</div></section>
      </>
    );
  }

  const cross = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m7 7 6 6M13 7l-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
  const check = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

  const deliveryForm = (
    <div className="checkout-stack">
      <div className={`field${touched && !form.name.trim() ? " has-error" : ""}`}>
        <label htmlFor="delivery-name">Full name</label>
        <input id="delivery-name" autoComplete="name" maxLength={80} placeholder={`Name for the ${delivery.noun.toLowerCase()}`} value={form.name} onChange={set("name")} />
        {touched && !form.name.trim() && <p className="field-error" role="alert">Enter full name</p>}
      </div>
      <div className="co-address-swap" key={manual ? "manual" : "search"}>
      <div className={`field${touched && (manual ? form.street.trim().length < 3 : !pickedText) ? " has-error" : ""}`}>
        <label htmlFor="delivery-street">{manual ? "Street address" : `${delivery.noun} address`}</label>
        <div className="co-suggest">
          <input
            id="delivery-street"
            autoComplete={manual ? "street-address" : "off"}
            maxLength={120}
            {...(manual ? {} : { role: "combobox", "aria-expanded": suggestions.length > 0, "aria-controls": "delivery-street-list", "aria-autocomplete": "list" as const, "aria-activedescendant": active >= 0 && suggestions[active] ? `delivery-street-opt-${active}` : undefined })}
            placeholder={manual ? "" : "Search and select your address"}
            value={!manual && pickedText ? pickedText : form.street}
            onChange={(event) => (manual ? set("street")(event) : searchAddress(event.target.value))}
            onBlur={() => { searchSeq.current++; clearTimeout(searchTimer.current); setSuggestions([]); }}
            onKeyDown={(event) => {
              if (!suggestions.length) return;
              if (event.key === "ArrowDown") { event.preventDefault(); setActive((active + 1) % suggestions.length); }
              else if (event.key === "ArrowUp") { event.preventDefault(); setActive((active - 1 + suggestions.length) % suggestions.length); }
              else if (event.key === "Enter" && active >= 0) { event.preventDefault(); pickAddress(suggestions[active]); }
              else if (event.key === "Escape") setSuggestions([]);
            }}
          />
          {!manual && suggestions.length > 0 && (
            <ul id="delivery-street-list" role="listbox" className="co-suggest-list">
              {suggestions.map((item, index) => (
                <li key={item.placeId} id={`delivery-street-opt-${index}`} role="option" aria-selected={index === active} className={index === active ? "is-active" : undefined} onMouseDown={(event) => { event.preventDefault(); pickAddress(item); }}>{item.text}</li>
              ))}
            </ul>
          )}
        </div>
        {touched && !manual && !pickedText && <p className="field-error" role="alert">{form.street.trim() ? "Select your address from the suggestions, or enter it manually" : "Enter your delivery address"}</p>}
        {touched && manual && form.street.trim().length < 3 && <p className="field-error" role="alert">Enter your street address</p>}
      </div>
      {manual && (
      <div className="checkout-grid">
        <div className={`field${touched && !suburbOk(form.suburb) ? " has-error" : ""}`}>
          <label htmlFor="delivery-suburb">Suburb</label>
          <input id="delivery-suburb" autoComplete="address-level2" maxLength={60} value={form.suburb} onChange={set("suburb")} />
          {touched && !suburbOk(form.suburb) && <p className="field-error" role="alert">Enter suburb</p>}
        </div>
        <div className="field">
          <label htmlFor="delivery-state" id="delivery-state-label">State</label>
          {delivery.mode === "postage" ? (
            <PremiumSelect labelId="delivery-state-label" value={form.state} options={["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"].map((code) => ({ value: code, label: code }))} placeholder="State" onChange={(state) => setForm((current) => ({ ...current, state }))} />
          ) : <input id="delivery-state" value="VIC" readOnly tabIndex={-1} />}
        </div>
        <div className={`field${outOfRange || (touched && !postcodeOk) ? " has-error" : ""}`}>
          <label htmlFor="delivery-postcode">Postcode</label>
          <input id="delivery-postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} value={form.postcode} onChange={(event) => { const value = event.target.value.replace(/\D/g, ""); setForm((current) => ({ ...current, postcode: value })); }} />
          {touched && !postcodeOk && <p className="field-error" role="alert">{postcodeFilled ? `Sorry, we don't ${delivery.verb} to this postcode` : "Enter postcode"}</p>}
        </div>
      </div>
      )}
      </div>
      <button type="button" className="co-address-toggle" onClick={() => { setManual(!manual); setPickedText(null); setSuggestions([]); setForm((current) => ({ ...current, street: "", suburb: "", postcode: "" })); }}>{manual ? "Search for address instead" : "Enter address manually"}</button>
      {postcodeOk && !addressNotFound && !busy && <p className="checkout-status" role="status">{check}<span>{delivery.deliverableMessage.replaceAll("{postcode}", form.postcode.trim())}</span></p>}
      {addressNotFound && <p className="checkout-status is-error" role="alert">{cross}<span>{addressNotFound} Still having issues? <Link href="/contact-us" className="co-alert-link">Send us an enquiry</Link></span></p>}
      {outOfRange && <p className="checkout-status is-error" role="alert">{cross}<span>{delivery.undeliverableMessage.replaceAll("{postcode}", form.postcode.trim())}</span></p>}
    </div>
  );

  const dateParts = (label: string) => {
    const i = label.lastIndexOf(", ");
    if (i < 0) return label;
    return <><span>{label.slice(0, i + 1)}</span> <span>{label.slice(i + 2)}</span></>;
  };
  const plural = (count: number) => `${count} ${count === 1 ? "order" : "orders"}`;

  const lineItem = (line: CartLine) => {
    const lineCards = card.enabled ? line.cardMessages ?? [] : [];
    const href = `/crumbs/${productSlugFromName(line.productName)}`;
    return (
      <li key={line.key} className={`co-item-wrap${removingKey === line.key ? " is-removing" : ""}`}>
        <div className="co-item">
          <Link href={href} aria-label={`View ${line.productName}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {(images[line.productId] ?? line.image) ? <img className="checkout-thumb" src={images[line.productId] ?? line.image} alt="" /> : <i className="checkout-thumb" />}
          </Link>
          <div className="co-item-body">
            <strong><Link href={href}>{line.productName}</Link></strong>
            <p className="co-price">${(line.unitPrice * line.quantity).toFixed(2)} AUD</p>
            <small>{line.variantLabel}</small>
            {line.picks?.map((p) => <small key={p.productId}>{p.quantity} × {p.name}</small>)}
            <button type="button" className="co-link co-remove" aria-label={`Remove ${line.productName}`} disabled={removingLast} onClick={() => (cardsOf(line) > 0 ? setPendingRemoval(line) : removeLine(line.key))}>Remove</button>
          </div>
          <div className="co-actions">
            <QuantityControl value={line.quantity} inputId={`quantity-${line.key}`} inputAriaLabel={`Quantity for ${line.productName}`} onChange={(value) => setQuantity(line.key, value)} />
          </div>
        </div>
        {lineCards.length > 0 && (
          <div className="co-card-line">
            <div>
              <strong>{cardFor(line).label} × {lineCards.length}</strong>
              <p className="co-price">{cardFor(line).price > 0 ? `$${(cardFor(line).price * lineCards.length).toFixed(2)} AUD` : "Free"}</p>
              {lineCards.map((message, i) => (
                <small key={i}>{[line.cardNames?.[i]?.trim(), message.trim() ? `“${message.trim()}”` : "Blank Card"].filter(Boolean).join(" - ")}</small>
              ))}
              <button type="button" className="co-link co-remove" onClick={() => setLineCard(line.key, [], [])}>Remove</button>
            </div>
          </div>
        )}
      </li>
    );
  };

  const giftItem = (item: GiftLine, first = false) => (
    <li key={item.key} className={`co-item-wrap${removingKey === item.key ? " is-removing" : ""}`}>
      <div className="co-item">
        {first && <div className="co-group-head co-gift-tag"><div className="co-title"><h2>Gift cards</h2></div></div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Link href="/crumbs/gift-card" aria-label="View gift card">{giftImage ? <img className="checkout-thumb" src={giftImage} alt="" /> : <GiftCardArt amount={item.amount} compact />}</Link>
        <div className="co-item-body">
          <strong><Link href="/crumbs/gift-card">Gift card</Link></strong>
          <p className="co-price">${giftLineTotal(item).toFixed(2)} AUD</p>
          <small>Gift card type: {item.physical ? "Physical" : "Email"}</small>
          {!item.forSelf && item.recipientName && <small>Recipient name: {item.recipientName}</small>}
          {!item.forSelf && item.recipientEmail && <small>Recipient email: {item.recipientEmail}</small>}
          {item.message && <small>Message: {item.message.split(/(\S{12})(?=\S)/).map((part, i) => (i % 2 ? <span key={i}>{part}<wbr /></span> : part))}</small>}
          {!item.forSelf && item.senderName && <small>From: {item.senderName}</small>}
          {item.physical && item.address && <small>{item.forSelf ? "Your address" : "Recipient address"}: {[item.address.street, item.address.suburb, item.address.state, item.address.postcode].filter(Boolean).join(", ")}</small>}
          <button type="button" className="co-link co-remove" aria-label="Remove gift card" disabled={removingLast} onClick={() => removeLine(item.key)}>Remove</button>
        </div>
      </div>
    </li>
  );

  const deliveryAddress = [form.name.trim(), form.street.trim(), [form.suburb.trim(), form.suburb.trim() || form.postcode ? form.state : "", form.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  const totals = (
    <div className="co-totals">
      {(["pickup", "delivery"] as const).map((option) =>
        groups[option].lines.length > 0 ? (
          <p key={option}><span>{optionTitle(option)} · {plural(groups[option].lines.length)}</span><span>${groups[option].sum.toFixed(2)}</span></p>
        ) : null,
      )}
      {groups.pickup.lines.length > 0 && pickupFee > 0 && <p><span>Pickup fee</span><span>{money(pickupFee)}</span></p>}
      {gifts.length > 0 && <p><span>Gift cards · {gifts.length}</span><span>${giftsSum.toFixed(2)}</span></p>}
      {hasDelivery && <p><span>{delivery.noun} fee</span><span>{money(deliveryFee)}</span></p>}
      {hasDelivery && deliveryAddress && (manual || pickedText) && <p className="co-totals-note">{deliveryAddress}</p>}
      {gift ? (
        <p className="co-gift-applied">
          <span>Gift card {gift.code} <button type="button" className="co-link" onClick={() => setGift(null)}>Remove</button></span>
          <span>−${giftApplied.toFixed(2)}</span>
        </p>
      ) : (
        <form className="co-gift" onSubmit={(event) => { event.preventDefault(); void applyGift(); }}>
          <label htmlFor="gift-code">Gift card code</label>
          <div>
            <input id="gift-code" value={giftInput} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(event) => { setGiftInput(event.target.value); setGiftMessage(""); }} />
            <button type="submit" className="btn btn-light" disabled={giftBusy || !giftInput.trim()}>Apply</button>
          </div>
          {giftMessage && <small role="alert">{giftMessage}</small>}
        </form>
      )}
    </div>
  );

  const payRow = (
    <div className="co-pay-row">
      <div className="co-total" aria-live="polite">
        <span>Total</span>
        <strong>${total.toFixed(2)}<small>AUD</small></strong>
      </div>
      <div className="co-pay-action">
        <button className={`btn btn-dark co-pay${busy ? " btn-loading" : ""}`} disabled={busy} onClick={pay}>{busy && <span className="btn-spinner" aria-hidden="true" />}Confirm and pay</button>
        <div className="checkout-fine">
        <button type="button" className="co-link co-clear" disabled={removingLast} onClick={() => setConfirmClear(true)}>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 5.5h13M7.5 5.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M5 5.5l.7 10a1.5 1.5 0 0 0 1.5 1.4h5.6a1.5 1.5 0 0 0 1.5-1.4l.7-10M8.3 9v4.5M11.7 9v4.5" /></svg>
          Clear cart
        </button>
        </div>
      </div>
    </div>
  );

  const deliverPanel = hasDelivery && (
    <section className="co-deliver">
      <h2>{delivery.noun} information</h2>
      {delivery.info && <p className="co-deliver-info">{delivery.info}</p>}
      {deliveryForm}
    </section>
  );

  const original = (
    <div className="checkout-cols">
      <div className="co-stack">
        {(["pickup", "delivery"] as const).map((option) =>
          groups[option].lines.length > 0 ? (
            <section key={option} className="co-group">
              <div className="co-dates">
                {groups[option].whens.map((when) => (
                  <div key={when.sort} className="co-date">
                    <div className="co-group-head">
                      <div className="co-title">
                        <strong>{dateParts(when.label)}</strong>
                        <h2>{optionTitle(option)}</h2>
                      </div>
                    </div>
                    <ul className="co-items">{when.lines.map((line) => lineItem(line))}</ul>
                  </div>
                ))}
              </div>
            </section>
          ) : null,
        )}
        {gifts.length > 0 && (
          <section className="co-group co-gift-group">
            <div className="co-dates">
              <div className="co-date">
                <ul className="co-items">{gifts.map((item, index) => giftItem(item, index === 0))}</ul>
              </div>
            </div>
          </section>
        )}
        {deliverPanel}
      </div>
      <aside className="checkout-aside">
        <h2>Order summary</h2>
        {totals}
        {payRow}
      </aside>
    </div>
  );

  return (
    <>
      {error && (
        <div className={`co-alert${alertLeaving ? " is-leaving" : ""}`} role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-light co-alert-close" aria-label="Close" title="Close" onClick={dismissError}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        </div>
      )}
      <section className="page-hero"><div className="shell"><h1 className="page-title">Your order</h1></div></section>
      <section className="section cart-section">
        <div className="shell">
          {!ready ? null : itemCount === 0 ? (
            <div className={`cart-empty${emptyAppearing ? " is-appearing" : ""}`}>
              <h2>No crumbs left</h2>
              <Link className="btn btn-dark btn-arrow" href="/crumbs">
                Explore crumbs
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                  <path d="m7 4.5 5.5 5.5L7 15.5" />
                </svg>
              </Link>
            </div>
          ) : (
            <div className={`checkout-a${removingLast ? " is-last-removing" : ""}`}>{original}</div>
          )}
        </div>
      </section>
      {pendingRemoval && (
        <div className={`admin-confirm-overlay cart-modal-overlay${modalLeaving ? " is-leaving" : ""}`} role="presentation">
          <div className="admin-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cart-remove-title" aria-describedby="cart-remove-copy">
            <h2 id="cart-remove-title">Remove this item?</h2>
            <p id="cart-remove-copy">Removing this will also remove {cardsOf(pendingRemoval) === 1 ? "the card" : `the ${cardsOf(pendingRemoval)} cards`} attached to it.</p>
            <div className="admin-confirm-actions">
              <button className="btn btn-light" type="button" autoFocus onClick={() => closeModal()}>Keep item</button>
              <button className="btn btn-dark admin-confirm-danger" type="button" onClick={() => { const key = pendingRemoval.key; closeModal(() => removeLine(key)); }}>Remove item</button>
            </div>
          </div>
        </div>
      )}
      {confirmClear && (
        <div className={`admin-confirm-overlay cart-modal-overlay${modalLeaving ? " is-leaving" : ""}`} role="presentation">
          <div className="admin-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cart-clear-title" aria-describedby="cart-clear-copy">
            <h2 id="cart-clear-title">Clear your cart?</h2>
            <p id="cart-clear-copy">This will remove everything from your cart. This can&apos;t be undone.</p>
            <div className="admin-confirm-actions">
              <button className="btn btn-light" type="button" autoFocus onClick={() => closeModal()}>Keep cart</button>
              <button className="btn btn-dark admin-confirm-danger" type="button" onClick={() => closeModal(() => removeLine(null))}>Clear cart</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
