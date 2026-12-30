"use client";

import { motionDuration } from "@/lib/motion";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { isDateClosed, productCardImage, type PickupDate, type Product } from "@/lib/catalog";
import { formatPickupDate } from "@/lib/format-date";
import { postcodeAllowed, type DeliveryOption } from "@/lib/delivery";
import type { CardOption } from "@/lib/card";
import { cardCountFor, useCart, type CardChoice } from "./cart-context";
import PremiumSelect from "./premium-select";
import QuantityControl from "./quantity-control";

const check = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const cross = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m7 7 6 6M13 7l-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

function optionText(description: string, fee: number) {
  const price = fee === 0 ? "Free" : `$${fee.toFixed(fee % 1 ? 2 : 0)}`;
  const rest = description.replace(/^\s*(free|\$\s*\d+(\.\d+)?)\s*[•·\-–—:]?\s*/i, "").trim();
  return rest ? `${price} • ${rest}` : price;
}

export type Flavour = { id: string; name: string; image: string; soldOut: boolean; soldOutDates: string[] };

export default function ProductOrder({ product, pickupDates, card, delivery, flavours }: { flavours?: Flavour[]; product: Product; pickupDates: PickupDate[]; card: CardOption; delivery: DeliveryOption }) {
  const { add, total: cartTotal, count: cartCount } = useCart();
  const [cardSelected, setCard] = useState<CardChoice>(0);
  const [cardMessages, setCardMessages] = useState<string[]>([]);
  const [cardNames, setCardNames] = useState<string[]>([]);
  const [showNameErrors, setShowNameErrors] = useState(false);
  const available = pickupDates
    .filter((date) => !isDateClosed(date) && !product.soldOutDates?.includes(date.id))
    .sort((a, b) => a.date.localeCompare(b.date));
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const [dateId, setDateId] = useState(() => available[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [fulfilment, setFulfilment] = useState<"pickup" | "delivery">("pickup");
  const postageOnly = delivery.enabled && delivery.mode === "postage" && available.length === 0;
  const delivering = delivery.enabled && (postageOnly || fulfilment === "delivery");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ label: string; postcode: string } | null>(null);
  const [suburbs, setSuburbs] = useState<[string, string, string?][]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const postcode = /^\d{4}$/.test(query.trim()) ? query.trim() : picked && picked.label === query ? picked.postcode : "";
  const term = query.trim().toLowerCase();
  const matches = term.length < 2
    ? []
    : /^\d+$/.test(term)
      ? suburbs.filter(([, code]) => code.startsWith(term)).slice(0, 8)
      : [...suburbs.filter(([name]) => name.toLowerCase().startsWith(term)), ...suburbs.filter(([name]) => !name.toLowerCase().startsWith(term) && name.toLowerCase().includes(term))].slice(0, 8);
  const postcodeFilled = postcode.length === 4;
  const postcodeOk = postcodeFilled && (delivery.mode === "postage" || postcodeAllowed(postcode, delivery.postcodes));
  const [showPostcodeError, setShowPostcodeError] = useState(false);

  function loadSuburbs() {
    if (suburbs.length === 0) (postage ? import("@/lib/au-suburbs").then((module) => setSuburbs(module.AU_SUBURBS)) : import("@/lib/vic-suburbs").then((module) => setSuburbs(module.VIC_SUBURBS)));
  }

  function pickSuburb([name, code, state]: [string, string, string?]) {
    const label = `${name}${state ? ` ${state}` : ""} ${code}`;
    setPicked({ label, postcode: code });
    setQuery(label);
    setListOpen(false);
    setActiveIndex(-1);
    setShowPostcodeError(false);
  }
  const [slotId, setSlotId] = useState("");
  const slotOptions = delivery.slots.filter((slot) => !isDateClosed(slot));
  const postage = delivery.mode === "postage";
  const chosenSlot = delivering && !postage ? slotOptions.find((slot) => slot.id === slotId) ?? slotOptions[0] : undefined;
  const [confirmation, setConfirmation] = useState<{ quantity: number; variant: string; image: string; detail: string } | null>(null);
  const [confirmationClosing, setConfirmationClosing] = useState(false);
  const selectedVariant = product.variants.find((item) => item.id === variantId) ?? product.variants[0];
  const boxes = quantity || 1;
  const cardCount = card.enabled ? cardCountFor(cardSelected, boxes) : 0;
  const subtotal = selectedVariant.price * boxes + cardCount * card.price;
  const orderTotal = subtotal + (delivering ? 0 : delivery.pickupFee);
  const updateMessage = (index: number, value: string) => {
    const next = Array.from({ length: Math.max(cardMessages.length, index + 1) }, (_, i) => cardMessages[i] ?? "");
    next[index] = value;
    setCardMessages(next);
  };
  const updateName = (index: number, value: string) => {
    const next = Array.from({ length: Math.max(cardNames.length, index + 1) }, (_, i) => cardNames[i] ?? "");
    next[index] = value;
    setCardNames(next);
  };
  useEffect(() => {
    const fit = () => {
      document.querySelectorAll<HTMLTextAreaElement>("textarea.card-addon-input").forEach((el) => {
        el.style.height = "auto";
        let needed = el.scrollHeight;
        if (el.placeholder) {
          // Always reserve room for the wrapped placeholder so the field keeps one height while typing.
          const style = getComputedStyle(el);
          const mirror = document.createElement("div");
          mirror.textContent = el.placeholder;
          mirror.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:border-box;width:${el.clientWidth}px;padding:${style.padding};font:${style.font};line-height:${style.lineHeight};letter-spacing:${style.letterSpacing}`;
          el.parentElement?.appendChild(mirror);
          needed = Math.max(needed, mirror.offsetHeight);
          mirror.remove();
        }
        el.style.height = `${needed + el.offsetHeight - el.clientHeight}px`;
      });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [cardNames, cardCount]);
  const missingName = (index: number) => !(cardNames[index] ?? "").trim();
  const mode = cardCount === 0 ? "none" : cardCount >= boxes ? "all" : "some";
  const formatPrice = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));
  const soldOut = product.soldOut || (available.length === 0 && !postageOnly);

  useEffect(() => {
    if (!confirmation || confirmationClosing) return;
    const timeoutId = window.setTimeout(() => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setConfirmation(null);
        setConfirmationClosing(false);
      } else {
        setConfirmationClosing(true);
      }
    }, 5000);
    return () => window.clearTimeout(timeoutId);
  }, [confirmation, confirmationClosing]);

  // Also dismiss if animations are disabled or motion preferences change mid-exit.
  useEffect(() => {
    if (!confirmationClosing) return;
    const timeout = window.setTimeout(() => {
      setConfirmation(null);
      setConfirmationClosing(false);
    }, motionDuration("exit", 320) + 40);
    return () => window.clearTimeout(timeout);
  }, [confirmationClosing]);

  const isCustom = !!product.customBox && !!flavours;
  const boxSize = product.variants.find((item) => item.id === variantId)?.quantity ?? 0;
  const pickedCount = Object.values(picks).reduce((total, n) => total + n, 0);
  const flavourSoldOut = (f: Flavour) => f.soldOut || f.soldOutDates.includes(dateId);
  const visibleFlavours = (flavours ?? []).filter((f) => !(product.customBox?.soldOut === "hide" && flavourSoldOut(f)));

  function submit() {
    const date = pickupDates.find((item) => item.id === dateId) ?? (postageOnly ? { id: "", date: "", window: "" } : undefined);
    if (!date) return;
    if (delivering && !postcodeOk) {
      setShowPostcodeError(true);
      document.getElementById("delivery-postcode-check")?.focus();
      return;
    }
    if (Array.from({ length: cardCount }, (_, i) => i).some(missingName)) {
      setShowNameErrors(true);
      const first = Array.from({ length: cardCount }, (_, i) => i).find(missingName);
      document.getElementById(`card-name-${first}`)?.focus();
      return;
    }
    if (isCustom && pickedCount !== boxSize) return;
    const addedQuantity = isCustom ? 1 : quantity;
    add({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      image: productCardImage(product) || product.images[0] || "",
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      unitPrice: selectedVariant.price,
      quantity: addedQuantity,
      pickupDateId: date.id,
      pickupDate: date.date,
      pickupWindow: date.window,
      fulfilment: delivering ? "delivery" : "pickup",
      ...(chosenSlot ? { deliverySlot: { date: chosenSlot.date, window: chosenSlot.window } } : {}),
      cardMessages: Array.from({ length: cardCount }, (_, i) => (cardMessages[i] ?? "").trim()),
      cardNames: Array.from({ length: cardCount }, (_, i) => (cardNames[i] ?? "").trim()),
      ...(isCustom ? { picks: (flavours ?? []).filter((f) => (picks[f.id] ?? 0) > 0).map((f) => ({ productId: f.id, name: f.name, quantity: picks[f.id] })) } : {}),
    });
    setPicks({});
    setCard(0);
    setCardMessages([]);
    setCardNames([]);
    setShowNameErrors(false);
    setConfirmationClosing(false);
    const when = chosenSlot ?? { date: date.date, window: date.window };
    const detailDate = delivering && postage ? "" : ` · ${formatPickupDate(when.date)}`;
    setConfirmation({
      quantity: addedQuantity,
      variant: selectedVariant.label,
      image: productCardImage(product) || product.images[0] || "",
      detail: `${delivering ? delivery.noun : "Pickup"}${detailDate}`,
    });
  }

  function closeConfirmation() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setConfirmation(null);
      setConfirmationClosing(false);
      return;
    }
    setConfirmationClosing(true);
  }

  return (
    <div className="product-order">
      <div className="product-order-fields">
        <div className="field">
          <span className="field-label" id="variant-label">Size</span>
          <PremiumSelect
            labelId="variant-label"
            value={variantId}
            options={product.variants.map((item) => ({ value: item.id, label: item.label, detail: `$${item.price}` }))}
            placeholder="Select a box size"
            onChange={(id) => { setVariantId(id); setPicks({}); }}
          />
        </div>
        {isCustom ? (
          <div className="field custom-box-picker">
            <div className="custom-box-head">
              <span className="field-label">Choose your flavours</span>
              <span className="custom-box-count" data-full={pickedCount >= boxSize || undefined}>{pickedCount} / {boxSize} selected</span>
            </div>
            {visibleFlavours.map((f) => {
              const blocked = flavourSoldOut(f) && product.customBox?.soldOut !== "allow";
              const n = picks[f.id] ?? 0;
              return (
                <div className="custom-box-row" key={f.id} data-blocked={blocked || undefined}>
                  <span>{f.name}{blocked ? " — sold out" : ""}</span>
                  <div className="custom-box-stepper">
                    <button type="button" aria-label={`Fewer ${f.name}`} disabled={n <= 0} onClick={() => setPicks({ ...picks, [f.id]: n - 1 })}>−</button>
                    <output>{n}</output>
                    <button type="button" aria-label={`More ${f.name}`} disabled={blocked || pickedCount >= boxSize} onClick={() => setPicks({ ...picks, [f.id]: n + 1 })}>+</button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <QuantityControl value={quantity} inputId="quantity" onChange={setQuantity} />
        )}
        {delivery.enabled && (
          <div className="fulfil-toggle" role="radiogroup" aria-label={`Pickup or ${delivery.noun.toLowerCase()}`}>
            {(postageOnly ? (["delivery"] as const) : (["pickup", "delivery"] as const)).map((option) => (
              <button key={option} type="button" role="radio" aria-checked={delivering ? option === "delivery" : option === "pickup"} className={(delivering ? option === "delivery" : option === "pickup") ? "is-active" : ""} onClick={() => !postageOnly && setFulfilment(option)} tabIndex={postageOnly ? -1 : undefined}>
                <strong>{option === "pickup" ? delivery.pickupTitle : delivery.deliveryTitle}</strong>
                <small>{option === "pickup" ? optionText(delivery.pickupDescription, delivery.pickupFee) : optionText(delivery.deliveryDescription, delivery.fee)}</small>
              </button>
            ))}
          </div>
        )}
        {delivering && (
          <div className={`field product-postcode${(postcodeFilled && !postcodeOk) || (showPostcodeError && !postcodeOk) ? " has-error" : ""}`}>
            <label htmlFor="delivery-postcode-check">{delivery.noun} postcode / suburb</label>
            <div className="co-suggest">
              <input
                id="delivery-postcode-check"
                autoComplete="off"
                role="combobox"
                aria-expanded={listOpen && matches.length > 0}
                aria-controls="delivery-suburb-list"
                aria-autocomplete="list"
                maxLength={40}
                placeholder="Enter your postcode or suburb"
                value={query}
                onFocus={() => { loadSuburbs(); setListOpen(true); }}
                onBlur={() => setListOpen(false)}
                onChange={(event) => { loadSuburbs(); setQuery(event.target.value); setListOpen(true); setActiveIndex(-1); setShowPostcodeError(false); }}
                onKeyDown={(event) => {
                  if (!listOpen || matches.length === 0) return;
                  if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((index) => (index + 1) % matches.length); }
                  else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => (index <= 0 ? matches.length - 1 : index - 1)); }
                  else if (event.key === "Enter" && activeIndex >= 0) { event.preventDefault(); pickSuburb(matches[activeIndex]); }
                  else if (event.key === "Escape") setListOpen(false);
                }}
              />
              {listOpen && matches.length > 0 && (
                <ul className="co-suggest-list" id="delivery-suburb-list" role="listbox">
                  {matches.map((item, index) => (
                    <li key={`${item[0]}-${item[2] ?? ""}-${item[1]}`} role="option" aria-selected={index === activeIndex} className={index === activeIndex ? "is-active" : ""} onMouseDown={(event) => { event.preventDefault(); pickSuburb(item); }}>
                      {item[0]}{item[2] ? `, ${item[2]}` : ""} <span className="co-suggest-code">{item[1]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {postcodeOk && <p className="checkout-status" role="status">{check}<span>{delivery.deliverableMessage.replaceAll("{postcode}", postcode)}</span></p>}
            {postcodeFilled && !postcodeOk && <p className="checkout-status is-error" role="alert">{cross}<span>{delivery.undeliverableMessage.replaceAll("{postcode}", postcode)}</span></p>}
            {showPostcodeError && !postcodeFilled && <p className="field-error" role="alert">Enter your suburb or postcode to check we {delivery.verb} to you</p>}
          </div>
        )}
        {!(delivering && postage) && <div className="field product-date" key={delivering ? "delivery" : "pickup"}>
          <span className="field-label" id="date-label">{delivering ? `${delivery.noun} window` : "Pickup window"}</span>
          {delivering ? (
            <PremiumSelect
              labelId="date-label"
              value={chosenSlot?.id ?? ""}
              options={slotOptions.map((slot) => ({ value: slot.id, label: formatPickupDate(slot.date), detail: slot.window }))}
              placeholder={slotOptions.length ? `Select a ${delivery.noun.toLowerCase()} window` : `No ${delivery.noun.toLowerCase()} windows currently available`}
              disabled={slotOptions.length === 0}
              onChange={setSlotId}
            />
          ) : (
          <PremiumSelect
            labelId="date-label"
            value={dateId}
            options={available.map((date) => ({
              value: date.id,
              label: formatPickupDate(date.date),
              detail: date.window,
            }))}
            placeholder={soldOut ? "No windows currently available" : "Select an available window"}
            disabled={soldOut}
            onChange={setDateId}
          />
          )}
        </div>}
      </div>
      {card.enabled && !soldOut && (
        <div className={`card-addon${cardCount > 0 ? " is-on" : ""}`}>
          <button
            type="button"
            id="card-addon"
            role="switch"
            aria-checked={cardCount > 0}
            className="card-addon-toggle"
            onClick={() => setCard(cardCount > 0 ? 0 : "all")}
          >
            <span className="card-addon-text">
              <strong>{card.label}</strong>
              {card.description && <small>{card.description}</small>}
            </span>
            <span className="card-addon-meta">
              <em>{card.price <= 0 ? "Free" : cardCount > 0 ? `+$${formatPrice(cardCount * card.price)}` : `+$${formatPrice(card.price)} each`}</em>
              <span className="card-addon-check" aria-hidden="true">
                <svg viewBox="0 0 20 20"><path d="m5 10.5 3.2 3.2L15 6.8" /></svg>
              </span>
            </span>
          </button>
          <div className={`card-addon-reveal${cardCount > 0 ? " is-open" : ""}`} aria-hidden={cardCount === 0}>
            <div>
              <div className="card-addon-options">
                {boxes > 1 && (
                  <>
                <div className="card-addon-seg" role="group" aria-label="Boxes with a card">
                  <button type="button" aria-pressed={mode === "all"} className={mode === "all" ? "is-on" : ""} onClick={() => setCard("all")}>Every box</button>
                  <button type="button" aria-pressed={mode === "some"} className={mode === "some" ? "is-on" : ""} onClick={() => setCard(mode === "some" ? cardCount : Math.max(1, Math.round(boxes / 2)))}>Some boxes</button>
                </div>
                  </>
                )}
                {boxes > 1 && (
                <div className="card-addon-count-row">
                <p className="card-addon-count">{cardCount} of {boxes} · {card.price > 0 ? `$${formatPrice(card.price)} each` : "Free"}</p>
                <div className={`card-addon-reveal${mode === "some" ? " is-open" : ""}`} aria-hidden={mode !== "some"}>
                  <div>
                    <div className="card-addon-step">
                      <button type="button" aria-label="Fewer cards" tabIndex={mode === "some" ? 0 : -1} disabled={cardCount <= 1} onClick={() => setCard(Math.max(1, cardCount - 1))}>−</button>
                      <output aria-label="Number of cards" aria-live="polite">{cardCount}</output>
                      <button type="button" aria-label="More cards" tabIndex={mode === "some" ? 0 : -1} disabled={cardCount >= boxes - 1} onClick={() => setCard(Math.min(boxes - 1, cardCount + 1))}>+</button>
                    </div>
                  </div>
                </div>
                </div>
                )}
                <div className="card-addon-messages">
                  {Array.from({ length: cardCount }, (_, index) => (
                    <div className="card-addon-message" key={index}>
                      {cardCount > 1 && <label className="card-addon-message-title" htmlFor={`card-name-${index}`}>{`Card ${index + 1}`}</label>}
                      <div className="card-addon-field card-addon-field-name">
                        <textarea
                          id={`card-name-${index}`}
                          className={`card-addon-input${showNameErrors && missingName(index) ? " has-error" : ""}`}
                          rows={1}
                          maxLength={card.nameMaxLength}
                          autoComplete="off"
                          required
                          placeholder={card.namePlaceholder}
                          aria-label={cardCount === 1 ? "Card recipient name" : `Card ${index + 1} recipient name`}
                          aria-invalid={showNameErrors && missingName(index)}
                          value={cardNames[index] ?? ""}
                          onChange={(event) => updateName(index, event.target.value.replace(/\n/g, " "))}
                          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                        />
                        <small className="card-addon-count">{(cardNames[index] ?? "").length}/{card.nameMaxLength}</small>
                      </div>
                      {showNameErrors && missingName(index) && <small className="card-addon-error" role="alert">Please add a name for this card</small>}
                      <div className="card-addon-field">
                        <textarea
                          id={`card-message-${index}`}
                          rows={5}
                          maxLength={card.messageMaxLength}
                          aria-label={cardCount === 1 ? "Card message" : `Card ${index + 1} message`}
                          placeholder={card.messagePlaceholder}
                          value={cardMessages[index] ?? ""}
                          onChange={(event) => updateMessage(index, event.target.value)}
                        />
                        <small className="card-addon-count">{(cardMessages[index] ?? "").length}/{card.messageMaxLength}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="product-order-total" aria-live="polite">
        <strong>${Number.isInteger(orderTotal) ? orderTotal : orderTotal.toFixed(2)} <span>AUD</span></strong>
        <button type="button" className="btn btn-dark" onClick={submit} disabled={soldOut || (isCustom && pickedCount !== boxSize) || (!dateId && !postageOnly) || (delivering && !postage && !chosenSlot)}>
          {soldOut ? "Sold out" : "Add to cart"}
        </button>
      </div>
      {confirmation && typeof document !== "undefined" && createPortal(
        <div className="cart-toast-layer">
          <div className={`cart-drawer-scrim${confirmationClosing ? " is-closing" : ""}`} onClick={closeConfirmation} />
          <aside className={`cart-card${confirmationClosing ? " is-closing" : ""}`} role="dialog" aria-live="polite" aria-label="Added to your cart">
            <div className="cart-card-head">
              <span className="cart-card-title">
                <span className="cart-card-check" aria-hidden="true">
                  <svg viewBox="0 0 20 20"><path d="m5 10.5 3.2 3.2L15 6.8" pathLength="1" /></svg>
                </span>
                Added to your cart
              </span>
              <button className="cart-card-close" type="button" onClick={closeConfirmation} aria-label="Close">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 5.5 9 9M14.5 5.5l-9 9" /></svg>
              </button>
            </div>
            <div className="cart-card-item">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {confirmation.image && <img src={confirmation.image} alt="" />}
              <div>
                <strong>{product.name}</strong>
                <p>{confirmation.variant} · Qty {confirmation.quantity}</p>
                <p>{confirmation.detail}</p>
              </div>
            </div>
            <div className="cart-card-total">
              <span>Cart subtotal ({cartCount} {cartCount === 1 ? "item" : "items"})</span>
              <strong>${formatPrice(cartTotal)}</strong>
            </div>
            <div className="cart-card-actions">
              <Link className="cart-card-view" href="/cart">
                View cart
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4.5 5.5 5.5L7 15.5" /></svg>
              </Link>
              <button className="cart-card-keep" type="button" onClick={closeConfirmation}>Keep shopping</button>
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </div>
  );
}
