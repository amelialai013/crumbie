"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCart } from "./cart-context";
const STATES = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];
import { manualAddressOk, streetOk, suburbOk } from "@/lib/address";
import ProductCookieImage from "./product-cookie-image";
import PremiumSelect from "./premium-select";

const presets = [25, 50, 75, 100];

export function GiftCardArt({ amount, compact = false }: { amount: number | null; compact?: boolean }) {
	return (
		<div className={`gift-art${compact ? " gift-art-compact" : ""}`} aria-hidden="true">
			<Image src="/email/club-crumbie-logo-light.png" alt="" width={400} height={38} className="gift-art-logo" />
			<div className="gift-art-amount">{amount ? `$${amount}` : "Gift card"}</div>
			<div className="gift-art-row">
				<span>Gift card</span>
				<span>CRUMBIE · XXXX · XXXX</span>
			</div>
		</div>
	);
}

export function GiftCardTile({ image }: { image?: string }) {
	return (
		<Link className="product-card gift-card-tile" href="/crumbs/gift-card">
			<div className="relative product-card-render">
				{image ? <ProductCookieImage eager photo image={image} name="Gift card" variant="signature" /> : <GiftCardArt amount={null} compact />}
			</div>
			<div className="product-card-body">
				<div className="product-card-heading">
					<h2>Gift card</h2>
				</div>
				<div className="product-card-footer">
					<span className="price">From $10</span>
					<span className="product-card-action">
						Order now
						<svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
							<path d="m7 4.5 5.5 5.5L7 15.5" />
						</svg>
					</span>
				</div>
			</div>
		</Link>
	);
}

export default function GiftCardBuy({ intro, physicalFee }: { intro: string; physicalFee: number }) {
	const [amount, setAmount] = useState(100);
	const [isOther, setIsOther] = useState(false);
	const [custom, setCustom] = useState("");
	const [physical, setPhysical] = useState(false);
	const [forSelf, setForSelf] = useState(false);
	const [recipientName, setRecipientName] = useState("");
	const [recipientEmail, setRecipientEmail] = useState("");
	const [senderName, setSenderName] = useState("");
	const [message, setMessage] = useState("");
	const [addr, setAddr] = useState({ street: "", suburb: "", state: "VIC", postcode: "" });
	const [manual, setManual] = useState(false);
	const [pickedText, setPickedText] = useState<string | null>(null);
	const [suggestions, setSuggestions] = useState<{ placeId: string; text: string; street: string; suburb: string; postcode: string; state: string }[]>([]);
	const [active, setActive] = useState(-1);
	const placesOff = useRef(false);
	const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const searchSeq = useRef(0);
	const [touched, setTouched] = useState(false);
	const { addGift, total: cartTotal, count: cartCount } = useCart();
	const [added, setAdded] = useState<{ amount: number; detail: string } | null>(null);
	const [addedClosing, setAddedClosing] = useState(false);

	useEffect(() => {
		if (!added) return;
		const timeout = window.setTimeout(() => setAddedClosing(true), 5000);
		return () => window.clearTimeout(timeout);
	}, [added]);
	useEffect(() => {
		if (!addedClosing) return;
		const timeout = window.setTimeout(() => { setAdded(null); setAddedClosing(false); }, 260);
		return () => window.clearTimeout(timeout);
	}, [addedClosing]);

	const value = isOther ? Number(custom) : amount;
	const valid = Number.isInteger(value) && value >= 10 && value <= 500;
	const emailBad = !forSelf && !/^\S+@\S+\.\S+$/.test(recipientEmail.trim());
	const postcodeOk = /^\d{4}$/.test(addr.postcode.trim());
	const streetBad = manual ? addr.street.trim().length < 3 : !pickedText;
	const addressBad = physical && (streetBad || !suburbOk(addr.suburb) || !postcodeOk || (manual ? !manualAddressOk(addr.street, addr.suburb) : !streetOk(addr.street)));
	const amountError = touched && !valid ? (isOther && !custom ? "Enter an amount" : "Choose an amount between $10 and $500") : "";
	const emailError = touched && emailBad ? (recipientEmail.trim() ? "Enter a valid email address" : "Enter the recipient's email") : "";

	function searchAddress(value: string) {
		setPickedText(null);
		setAddr({ street: value, suburb: "", state: "VIC", postcode: "" });
		clearTimeout(searchTimer.current);
		const seq = ++searchSeq.current;
		if (placesOff.current || value.trim().length < 3) return setSuggestions([]);
		searchTimer.current = setTimeout(async () => {
			try {
				const response = await fetch(`/api/places?any=1&input=${encodeURIComponent(value.trim())}`);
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

	function pickAddress(item: (typeof suggestions)[number]) {
		clearTimeout(searchTimer.current);
		searchSeq.current++;
		setSuggestions([]);
		setActive(-1);
		setPickedText(item.text);
		setAddr({ street: item.street, suburb: item.suburb, state: STATES.includes(item.state) ? item.state : "VIC", postcode: /^\d{4}$/.test(item.postcode) ? item.postcode : "" });
	}

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		setTouched(true);
		if (!valid || emailBad || addressBad) {
			const form = event.currentTarget as HTMLElement;
			requestAnimationFrame(() => {
				const first = form.querySelector<HTMLElement>(".has-error");
				if (!first) return;
				const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
				first.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
				first.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
			});
			return;
		}
		addGift({
			amount: value,
			physical,
			fee: physicalFee,
			forSelf,
			recipientName: forSelf ? "" : recipientName.trim(),
			recipientEmail: forSelf ? "" : recipientEmail.trim(),
			address: physical ? { ...addr, street: addr.street.trim(), suburb: addr.suburb.trim(), postcode: addr.postcode.trim() } : null,
			message: forSelf || physical ? "" : message.trim(),
			senderName: forSelf ? "" : senderName.trim(),
		});
		setAddedClosing(false);
		setAdded({ amount: value, detail: `${physical ? "Physical" : "Email"} gift card · ${forSelf ? "For you" : recipientName.trim() || recipientEmail.trim()}` });
		setTouched(false);
		setRecipientName("");
		setRecipientEmail("");
		setSenderName("");
		setMessage("");
	}

	return (
		<>
			<div className="product-detail-copy">
				<header className="product-detail-hero">
					<div className="product-detail-heading">
						<h1 className="page-title">Gift card</h1>
						<div>
							<p>{intro}</p>
						</div>
					</div>
				</header>
				<form className="gift-form gift-panel" onSubmit={submit} noValidate>
<div className={`product-order gift-amount-order${isOther ? " is-other" : ""}`}>
					<div className="product-order-fields">
						<div className={`field${amountError && !isOther ? " has-error" : ""}`}>
							<span className="field-label" id="gift-amount-label">Amount</span>
							<PremiumSelect
								labelId="gift-amount-label"
								value={isOther ? "other" : String(amount)}
								options={[...presets.map((preset) => ({ value: String(preset), label: `$${preset}` })), { value: "other", label: "Other" }]}
								placeholder="Select amount"
								onChange={(next) => {
									if (next === "other") {
										setIsOther(true);
										setTimeout(() => document.getElementById("gift-amount-other")?.focus(), 260);
										return;
									}
									setIsOther(false);
									setAmount(Number(next));
								}}
							/>
						</div>
						<div className="field">
							<span className="field-label" id="gift-format-label">Gift card type</span>
							<PremiumSelect
								labelId="gift-format-label"
								value={physical ? "physical" : "email"}
								options={[{ value: "email", label: "Email gift card", detail: "Free" }, { value: "physical", label: "Physical gift card", detail: `$${Number.isInteger(physicalFee) ? physicalFee : physicalFee.toFixed(2)}` }]}
								placeholder="Select type"
								onChange={(next) => setPhysical(next === "physical")}
							/>
						</div>
						<div className={`field gift-other-field${amountError && isOther ? " has-error" : ""}`} aria-hidden={!isOther}>
							<label className="field-label" htmlFor="gift-amount-other">Other amount</label>
							<div className="gift-other-wrap">
								{custom && <span aria-hidden="true">$</span>}
								<input
									id="gift-amount-other"
									aria-invalid={!!amountError && isOther}
									className="gift-other-input"
									type="text"
									inputMode="numeric"
									autoComplete="off"
									tabIndex={isOther ? 0 : -1}
									placeholder="Enter amount"
									value={custom}
									onChange={(event) => {
										setCustom(event.target.value.replace(/\D/g, "").slice(0, 3));
										setIsOther(true);
									}}
								/>
							</div>
							{amountError && isOther && <p className="field-error" role="alert">{amountError}</p>}
						</div>
					</div>
				</div>
				<div className="fulfil-toggle" role="radiogroup" aria-label="Who is it for">
					<button type="button" role="radio" aria-checked={!forSelf} className={!forSelf ? "is-active" : ""} onClick={() => setForSelf(false)}>
						<strong>Send to recipient</strong>
						<small>Recipient receives gift card directly</small>
					</button>
					<button type="button" role="radio" aria-checked={forSelf} className={forSelf ? "is-active" : ""} onClick={() => setForSelf(true)}>
						<strong>Send to me</strong>
						<small>Gift card sent to you for personal use</small>
					</button>
				</div>
				{physical && (
					<div className="gift-address">
						<div className="co-address-swap" key={manual ? "manual" : "search"}>
							<div className={`gift-field${touched && streetBad ? " has-error" : ""}`}>
								<label className="gift-label" htmlFor="gift-street">{manual ? "Street address" : forSelf ? "Your address" : "Recipient address"}</label>
								<div className="co-suggest">
									<input
										id="gift-street"
										autoComplete={manual ? "street-address" : "off"}
										maxLength={120}
										{...(manual ? {} : { role: "combobox", "aria-expanded": suggestions.length > 0, "aria-controls": "gift-street-list", "aria-autocomplete": "list" as const, "aria-activedescendant": active >= 0 && suggestions[active] ? `gift-street-opt-${active}` : undefined })}
										placeholder={manual ? "" : "Search and select the address"}
										value={!manual && pickedText ? pickedText : addr.street}
										onChange={(event) => (manual ? setAddr({ ...addr, street: event.target.value }) : searchAddress(event.target.value))}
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
										<ul id="gift-street-list" role="listbox" className="co-suggest-list">
											{suggestions.map((item, index) => (
												<li key={item.placeId} id={`gift-street-opt-${index}`} role="option" aria-selected={index === active} className={index === active ? "is-active" : undefined} onMouseDown={(event) => { event.preventDefault(); pickAddress(item); }}>{item.text}</li>
											))}
										</ul>
									)}
								</div>
								{touched && !manual && !pickedText && <p className="field-error" role="alert">{addr.street.trim() ? "Select the address from the suggestions, or enter it manually" : "Enter an address"}</p>}
								{touched && manual && addr.street.trim().length < 3 && <p className="field-error" role="alert">Enter the street address</p>}
							</div>
							{manual && (
								<div className="gift-address-grid">
									<div className={`gift-field${touched && !suburbOk(addr.suburb) ? " has-error" : ""}`}>
										<label className="gift-label" htmlFor="gift-suburb">Suburb</label>
										<input id="gift-suburb" autoComplete="address-level2" maxLength={60} value={addr.suburb} onChange={(event) => setAddr({ ...addr, suburb: event.target.value })} />
										{touched && !suburbOk(addr.suburb) && <p className="field-error" role="alert">Enter suburb</p>}
									</div>
									<div className="gift-field">
										<span className="gift-label" id="gift-state-label">State</span>
										<PremiumSelect labelId="gift-state-label" value={addr.state} options={STATES.map((code) => ({ value: code, label: code }))} placeholder="State" onChange={(state) => setAddr({ ...addr, state })} />
									</div>
									<div className={`gift-field${touched && !postcodeOk ? " has-error" : ""}`}>
										<label className="gift-label" htmlFor="gift-postcode">Postcode</label>
										<input id="gift-postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} value={addr.postcode} onChange={(event) => setAddr({ ...addr, postcode: event.target.value.replace(/\D/g, "") })} />
										{touched && !postcodeOk && <p className="field-error" role="alert">Enter postcode</p>}
									</div>
								</div>
							)}
						</div>
						<button type="button" className="co-address-toggle" onClick={() => { setManual(!manual); setPickedText(null); setSuggestions([]); setAddr({ street: "", suburb: "", state: "VIC", postcode: "" }); }}>{manual ? "Search for address instead" : "Enter address manually"}</button>
					</div>
				)}
				{!forSelf && (
					<div className="gift-grid">
						<label className="gift-field">
							<span className="gift-label">Recipient name</span>
							<input value={recipientName} maxLength={60} onChange={(event) => setRecipientName(event.target.value)} autoComplete="off" />
						</label>
						<label className={`gift-field${emailError ? " has-error" : ""}`}>
							<span className="gift-label">Recipient email</span>
							<input type="email" aria-invalid={!!emailError} value={recipientEmail} maxLength={120} placeholder="name@email.com" onChange={(event) => setRecipientEmail(event.target.value)} autoComplete="off" />
							{emailError && <p className="field-error" role="alert">{emailError}</p>}
						</label>
					</div>
				)}
				{!forSelf && (
					<>
						{!physical && <label className="gift-field">
							<span className="gift-label">Message (optional)</span>
							<span className="gift-textarea-wrap">
								<textarea value={message} maxLength={400} rows={3} onChange={(event) => setMessage(event.target.value)} />
								<small className="gift-char-count">{message.length}/400</small>
							</span>
						</label>}
						<label className="gift-field">
							<span className="gift-label">From (optional)</span>
							<input value={senderName} maxLength={60} onChange={(event) => setSenderName(event.target.value)} autoComplete="off" />
						</label>
					</>
				)}
				<div className="product-order-total" aria-live="polite">
					<strong>${(Number.isFinite(value) ? value : 0) + (physical && value > 0 ? physicalFee : 0)} <span>AUD</span></strong>
					<button className="btn btn-dark" type="submit">Add to cart</button>
				</div>
				</form>
			</div>
			{added && typeof document !== "undefined" && createPortal(
				<div className="cart-toast-layer">
					<div className={`cart-drawer-scrim${addedClosing ? " is-closing" : ""}`} onClick={() => setAddedClosing(true)} />
					<aside className={`cart-card${addedClosing ? " is-closing" : ""}`} role="dialog" aria-live="polite" aria-label="Added to your cart">
						<div className="cart-card-head">
							<span className="cart-card-title">
								<span className="cart-card-check" aria-hidden="true">
									<svg viewBox="0 0 20 20"><path d="m5 10.5 3.2 3.2L15 6.8" pathLength="1" /></svg>
								</span>
								Added to your cart
							</span>
							<button className="cart-card-close" type="button" onClick={() => setAddedClosing(true)} aria-label="Close">
								<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 5.5 9 9M14.5 5.5l-9 9" /></svg>
							</button>
						</div>
						<div className="cart-card-item">
							<div>
								<strong>Gift card</strong>
								<p>${added.amount} · Qty 1</p>
								<p>{added.detail}</p>
							</div>
						</div>
						<div className="cart-card-total">
							<span>Cart subtotal ({cartCount} {cartCount === 1 ? "item" : "items"})</span>
							<strong>${Number.isInteger(cartTotal) ? cartTotal : cartTotal.toFixed(2)}</strong>
						</div>
						<div className="cart-card-actions">
							<Link className="cart-card-view" href="/cart">
								View cart
								<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4.5 5.5 5.5L7 15.5" /></svg>
							</Link>
							<button className="cart-card-keep" type="button" onClick={() => setAddedClosing(true)}>Keep shopping</button>
						</div>
					</aside>
				</div>,
				document.body,
			)}
		</>
	);
}
