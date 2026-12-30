"use client";

import NewsletterAdmin from "./newsletter-admin";
import SubscribersAdmin from "./subscribers-admin";
import GiftCardsAdmin from "./gift-cards-admin";
import DiscountsAdmin from "./discounts-admin";
import RecipesAdmin from "./recipes-admin";
import IngredientsAdmin from "./ingredients-admin";
import DropsAdmin from "./drops-admin";
import ReceiptsAdmin from "./receipts-admin";
import AdminFinance, { FinanceSettings } from "./admin-finance";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { TimePicker } from "./time-picker";
import { DatePicker } from "./date-picker";
import { CalendarPopover } from "./calendar-popover";
import CrumbLoader from "./crumb-loader";
import AdminCreateOrder from "./admin-create-order";
import PremiumSelect from "./premium-select";
import SearchInput from "./search-input";
import { enquiryMessageDisplay } from "@/lib/enquiry-display";
import { formatPickupDateYear as formatPickupDate } from "@/lib/format-date";
import AdminSwitch from "@/components/admin-switch";
import { deliveryFrom, postcodesWithinKm } from "@/lib/delivery";
import { routeFromIvanhoe } from "@/lib/delivery-route";
import switchStyles from "@/components/admin-switch.module.css";
import { policyBodyMaxChars } from "@/lib/text-limits";
import { privacyBodyMaxChars, privacyDefaultTitle, privacyDefaults } from "@/lib/privacy";
import { termsBodyMaxChars, termsDefaultTitle, termsDefaults, termsDisplayOrder } from "@/lib/terms";
import { defaultCardOption, defaultGiftFeature, defaultGiftImages, defaultGiftIntro, defaultProductAllergenInfo, defaultProductOrderInfo, defaultGiftInvalidMessage, defaultUnavailableMessage } from "@/lib/card";
import { defaultAddressErrorMessage, defaultDeliverableMessage, defaultDeliveryInfo, defaultPostageInfo, defaultUndeliverableMessage } from "@/lib/delivery";
import { subscribeConfirmDefaults, welcomeDefaults, giftDefaults, defaultEnquiryTypes, enquiryTypeLabels, enquiryTypeMaxLength, pickupAddressToken, withEnquiryType, withPickupAddress } from "@/lib/email-templates";

const usesPickupAddress = (field: string) => field === "confirmationBody" || field === "pickupReminderBody";
import {
  defaultProductAllergens,
  defaultProductIngredients,
  GENERATED_IMAGE_COUNTS,
  dateCloseTime,
  windowStartTime,
  isDateClosed,
  RECOMMENDED_IMAGE_COUNT,
  ROTATION_FRAME_PLANS,
  pickupDates as catalogPickupDates,
  productSlugFromName,
  products,
  type Product,
} from "@/lib/catalog";

type Data = {
  orders: Array<Record<string, unknown>>;
  enquiries: Array<Record<string, unknown>>;
};
type Order = {
  id?: string;
  manual?: boolean;
  createdAt?: string;
  customer?: { name?: string; email?: string; phone?: string };
  fulfilment?: "pickup" | "delivery" | "postage";
  deliverySlot?: { date?: string; window?: string };
  delivery?: { name?: string; street?: string; suburb?: string; postcode?: string; state?: string; source?: "autofill" | "manual" };
  paymentStatus?: string;
  paidAt?: string | null;
  notes?: string;
  completedAt?: string | null;
  amountTotal?: number | null;
  deliveryFee?: number | null;
  pickupFee?: number | null;
  stopOrder?: number | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  postageDate?: string;
  postageFee?: number;
  fulfilledEmailSentAt?: string;
  trackingNumber?: string;
  invoice?: { number: string; to: string; sentAt: string; due?: string };
  invoices?: { number: string; to: string; sentAt: string }[];
  emails?: Array<{ subject: string; message: string; sentAt: string }>;
  card?: { label?: string; price?: number; quantity?: number; names?: string[]; messages?: string[]; products?: string[] } | null;
  lines?: Array<{
    productName?: string;
    variantLabel?: string;
    quantity?: number;
    unitPrice?: number;
    pickupDateId?: string;
    pickupDate?: string;
    pickupWindow?: string;
    fulfilment?: "pickup" | "delivery" | "postage";
    giftPhysical?: boolean;
    status?: string;
    boxSize?: number;
    contents?: { name: string; quantity: number }[];
  }>;
};
const orderTotalLabel = (order: Order) => {
  const cents = typeof order.amountTotal === "number" ? order.amountTotal : Math.round(((order.lines || []).reduce((sum, line) => sum + (line.unitPrice ?? 0) * (line.quantity ?? 1), 0) + (order.card?.price ?? 0) * (order.card?.quantity ?? 0) + (order.deliveryFee ?? 0)) * 100);
  return `$${(cents / 100).toFixed(2)}`;
};
const isPickupLine = (order: Order, line: NonNullable<Order["lines"]>[number]) => !["delivery", "postage"].includes(line.fulfilment ?? order.fulfilment ?? "pickup");
const orderCollection = (order: Order) => {
  const lines = order.lines ?? [];
  const isGift = (line: (typeof lines)[number]) => line.fulfilment === ("gift" as string);
  const labels: string[] = [];
  const modes = new Set(lines.filter((line) => !isGift(line)).map((line) => line.fulfilment ?? order.fulfilment ?? "pickup"));
  if (!lines.length) modes.add(order.fulfilment ?? "pickup");
  if (modes.has("pickup")) labels.push("Pickup");
  if (modes.has("delivery")) labels.push("Delivery");
  if (modes.has("postage")) labels.push("Postage");
  if (lines.some((line) => isGift(line) && line.giftPhysical)) labels.push("Postage");
  if (lines.some((line) => isGift(line) && !line.giftPhysical)) labels.push("Digital");
  return labels.join(", ");
};
type Enquiry = {
  gmailThreaded?: boolean;
  gmailSubject?: string;
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  request?: string;
  status?: string;
  enquiryType?: string;
  createdAt?: string;
  repliedAt?: string;
  readAt?: string;
  replies?: Array<{ subject: string; message: string; sentAt: string; source?: "gmail"; direction?: "incoming" | "outgoing"; externalId?: string }>;
};
const DISMISSED_ENQUIRY_ALERTS_KEY = "crumbie-dismissed-enquiry-alerts";

function readDismissedEnquiryIds(): Set<string> | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = JSON.parse(localStorage.getItem(DISMISSED_ENQUIRY_ALERTS_KEY) || "[]");
    return new Set(Array.isArray(stored) ? stored : []);
  } catch {
    return new Set();
  }
}

// Vercel rejects request bodies over 4.5MB, so shrink phone photos before upload.
const REFERENCE_UPLOAD_BUDGET = 3.5 * 1024 * 1024;
const REFERENCE_COMPRESSION_STEPS = [
  { maxSide: 1536, quality: 0.85 },
  { maxSide: 1280, quality: 0.8 },
  { maxSide: 1024, quality: 0.75 },
  { maxSide: 768, quality: 0.7 },
];

async function compressReferenceImage(file: File, maxSide: number, quality: number): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return file;
  }
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

async function compressReferenceImages(files: File[]): Promise<File[]> {
  let result = files;
  for (const { maxSide, quality } of REFERENCE_COMPRESSION_STEPS) {
    result = await Promise.all(files.map((file) => compressReferenceImage(file, maxSide, quality)));
    if (result.reduce((total, file) => total + file.size, 0) <= REFERENCE_UPLOAD_BUDGET) break;
  }
  return result;
}

const previewUrls = new WeakMap<File, string>();

function PendingPhotoPreview({ file }: { file: File }) {
  let url = previewUrls.get(file);
  if (!url) {
    url = URL.createObjectURL(file);
    previewUrls.set(file, url);
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" width={56} height={44} />;
}

function PhotoReorderList({
  images,
  files,
  label,
  onImagesChange,
  onFilesChange,
}: {
  images: string[];
  files: File[];
  label: (index: number) => string;
  onImagesChange: (images: string[]) => void;
  onFilesChange: (files: File[]) => void;
}) {
  const [dragged, setDragged] = useState<number | null>(null);

  function move(from: number, to: number) {
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onImagesChange(next);
  }

  return (
    <ol className="admin-product-images">
      {images.map((image, index) => (
        <li
          key={image}
          className={dragged === index ? "is-dragging" : undefined}
          onDragOver={(event) => {
            if (dragged === null) return;
            event.preventDefault();
            if (dragged !== index) {
              move(dragged, index);
              setDragged(index);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragged(null);
          }}
        >
          <button
            className="admin-drag-handle"
            type="button"
            draggable
            aria-label={`Reorder ${label(index)}. Use arrow keys to move.`}
            disabled={images.length <= 1}
            onDragStart={(event) => {
              const row = event.currentTarget.closest("li");
              if (row) event.dataTransfer.setDragImage(row, 24, row.offsetHeight / 2);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", String(index));
              setDragged(index);
            }}
            onDragEnd={() => setDragged(null)}
            onKeyDown={(event) => {
              const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
              if (!offset) return;
              event.preventDefault();
              const target = index + offset;
              if (target < 0 || target >= images.length) return;
              const list = event.currentTarget.closest("ol");
              move(index, target);
              requestAnimationFrame(() =>
                list?.querySelectorAll<HTMLButtonElement>(".admin-drag-handle")[target]?.focus(),
              );
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="6" cy="4" r="1.1" />
              <circle cx="10" cy="4" r="1.1" />
              <circle cx="6" cy="8" r="1.1" />
              <circle cx="10" cy="8" r="1.1" />
              <circle cx="6" cy="12" r="1.1" />
              <circle cx="10" cy="12" r="1.1" />
            </svg>
          </button>
          <Image src={image} alt="" width={56} height={44} unoptimized />
          <div>
            <strong>{label(index)}</strong>
            <span>{image.split("/").pop()}</span>
          </div>
          <div className="admin-product-image-actions">
            <button className="text-button" type="button" onClick={() => onImagesChange(images.filter((_, i) => i !== index))}>
              Remove
            </button>
          </div>
        </li>
      ))}
      {files.map((file, index) => (
        <li key={`${file.name}-${file.size}-${index}`}>
          <div aria-hidden="true" />
          <PendingPhotoPreview file={file} />
          <div>
            <strong>New photo (saved on save)</strong>
            <span>{file.name}</span>
          </div>
          <div className="admin-product-image-actions">
            <button className="text-button" type="button" onClick={() => onFilesChange(files.filter((_, i) => i !== index))}>
              Remove
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}

function isUnreplied(enquiry: Enquiry) {
  return Boolean(enquiry.id) && enquiry.status !== "replied";
}

function isUnread(enquiry: Enquiry) {
  return isUnreplied(enquiry) && !enquiry.readAt;
}

function enquiryDisplayStatus(enquiry: Enquiry) {
  if (enquiry.status === "replied") return { key: "replied", label: "Replied" };
  if (!enquiry.readAt) return { key: "new", label: "New" };
  return { key: "pending", label: "Pending" };
}

function enquiryTypeLabel(enquiry: Enquiry) {
  return enquiryTypeLabels[enquiry.enquiryType || ""] || enquiry.enquiryType || "General enquiry";
}

function EnquiryStatus({ enquiry }: { enquiry: Enquiry }) {
  const { key, label } = enquiryDisplayStatus(enquiry);
  return (
    <span className="status admin-enquiry-status">
      <span className={`admin-status-dot is-${key}`} aria-hidden="true" />
      {label}
    </span>
  );
}
const DEFAULT_REPLY_SUBJECT = "Re: your Club Crumbie enquiry";
type PolicySection = { heading: string; body: string };
type Content = {
  fields: Record<string, string>;
  sections?: PolicySection[];
  removedFields?: string[];
};
type Config = {
  store: boolean;
  stripe: boolean;
  resend: boolean;
  openai: boolean;
  square: boolean;
  google: boolean;
  r2: boolean;
  session: boolean;
};
const configLabels: Record<keyof Config, string> = {
  store: "Store",
  stripe: "Stripe",
  resend: "Resend",
  openai: "OpenAI",
  square: "Square",
  google: "Google Drive",
  r2: "R2",
  session: "Session",
};
type ContentField = {
  key: string;
  label: string;
  maxLength: number;
  body?: boolean;
  multiline?: boolean;
  rows?: number;
  image?: boolean;
  options?: { value: string; label: string }[];
};
type ContentModule = { fields: ContentField[]; defaults?: Content };
type PickupDate = {
  id: string;
  date: string;
  window: string;
  soldOut?: boolean;
};
type PickupFilter = "all" | "closed" | "open";
type EmailTemplate = { key: string; name: string; description: string; subjectField: string; bodyField: string };

const LAST_TAB_KEY = "admin-last-tab";
const adminTabs = [
  "dashboard",
  "receipts",
  "drops",
  "orders",
  "production",
  "pickup schedule",
  "delivery schedule",
  "postage schedule",
  "enquiries",
  "products",
  "pickup windows",
  "delivery windows",
  "page content",
  "email templates",
  "newsletter",
  "subscribers",
  "gift cards",
  "discounts",
  "recipes",
  "ingredients",
  "settings",
];
const adminNavGroups: { label: string; items: string[] }[] = [
  { label: "Sales", items: ["orders", "production", "receipts", "drops", "pickup schedule", "delivery schedule", "postage schedule", "enquiries"] },
  { label: "Catalogue", items: ["products", "pickup windows", "delivery windows", "gift cards", "discounts", "recipes", "ingredients"] },
  { label: "Marketing", items: ["email templates", "newsletter", "subscribers"] },
  { label: "Site", items: ["page content", "settings"] },
];
const navLabel = (item: string) => (item === "page content" ? "page settings" : item === "settings" ? "global settings" : item === "drops" ? "sales events" : item);
const pageContentModules: [string, string][] = [
  ["homepage", "Homepage"],
  ["about", "About"],
  ["contact us", "Contact us"],
  ["faqs", "FAQs"],
  ["terms of service", "Terms of service"],
  ["privacy policy", "Privacy policy"],
  ["order confirmation", "Order confirmation"],
  ["newsletter confirmed", "Subscription confirmation"],
];
const emailTemplates: EmailTemplate[] = [
  { key: "confirmation", name: "Order confirmation", description: "Sent immediately after a successful order.", subjectField: "confirmationSubject", bodyField: "confirmationBody" },
  { key: "pickupReminder", name: "Pickup reminder", description: "Sent automatically 48 hours before the pickup window, with date, time, and collection information.", subjectField: "pickupReminderSubject", bodyField: "pickupReminderBody" },
  { key: "fulfilled", name: "Order fulfillment", description: "Sent manually from an order\u2019s menu (Send order fulfillment) to let the customer know their order is done. Use {{customerName}} and {{orderNumber}}. Write [text](link) to add a link.", subjectField: "fulfilledSubject", bodyField: "fulfilledBody" },
  { key: "postageFulfilled", name: "Postage fulfillment", description: "Sent instead of Order fulfillment for postage orders, with the shipping tracking number. Use {{customerName}}, {{orderNumber}} and {{trackingNumber}}. Write [text](link) to add a link.", subjectField: "postageFulfilledSubject", bodyField: "postageFulfilledBody" },
  { key: "enquiryNotification", name: "Enquiry notification", description: "Sent when a customer submits the Contact Us form.", subjectField: "enquirySubject", bodyField: "enquiryBody" },
  { key: "invoice", name: "Invoice email", description: "Sent with the PDF invoice when you send an invoice from an order. Use {{customerName}}, {{invoiceNumber}}, {{orderTotal}} and {{dueDate}}.", subjectField: "invoiceSubject", bodyField: "invoiceBody" },
  { key: "gift", name: "Gift card email", description: "Sent when someone buys a gift card. Use {{senderName}}, {{recipientName}}, {{amount}} and {{greeting}}. The photo, code and message are added automatically.", subjectField: "giftSubject", bodyField: "giftBody" },
  { key: "subscribeConfirm", name: "Subscription confirmation", description: "Sent when someone signs up to the newsletter, asking them to confirm their email address.", subjectField: "subscribeSubject", bodyField: "subscribeBody" },
  { key: "welcome", name: "Welcome email", description: "Sent to a subscriber as soon as they confirm their email address.", subjectField: "welcomeSubject", bodyField: "welcomeBody" },
];

const contentModules: Record<string, ContentModule> = {
  homepage: {
    fields: [
      { key: "heroPrimaryLabel", label: "Primary button label", maxLength: 40 },
      {
        key: "heroSecondaryLabel",
        label: "Secondary button label",
        maxLength: 40,
      },
      {
        key: "homeSection",
        label: "Section below the hero",
        maxLength: 10,
        options: [
          { value: "steps", label: "How it works" },
          { value: "dimensions", label: "Cookie dimensions" },
        ],
      },
      { key: "howTitle", label: "Secondary heading", maxLength: 40 },
      { key: "stepOneTitle", label: "Step 1 heading", maxLength: 60 },
      {
        key: "stepOneBody",
        label: "Step 1 body copy",
        maxLength: 80,
        multiline: true,
        rows: 1,
      },
      { key: "stepTwoTitle", label: "Step 2 heading", maxLength: 60 },
      {
        key: "stepTwoBody",
        label: "Step 2 body copy",
        maxLength: 80,
        multiline: true,
        rows: 1,
      },
      { key: "stepThreeTitle", label: "Step 3 heading", maxLength: 60 },
      {
        key: "stepThreeBody",
        label: "Step 3 body copy",
        maxLength: 80,
        multiline: true,
        rows: 1,
      },
      { key: "dimHeading", label: "Cookie dimensions heading", maxLength: 60 },
      { key: "dimBody", label: "Cookie dimensions body copy", maxLength: 120 },
      { key: "dimWide", label: "Cookie width (e.g. 10 cm)", maxLength: 12 },
      { key: "dimThick", label: "Cookie thickness (e.g. 2 cm)", maxLength: 12 },
      { key: "dimWeight", label: "Cookie weight (e.g. 150 g)", maxLength: 12 },
      {
        key: "catalogHeading",
        label: "Product section heading",
        maxLength: 80,
      },
      { key: "newsletterHeading", label: "Newsletter heading", maxLength: 60 },
      { key: "newsletterBody", label: "Newsletter body copy", maxLength: 120, multiline: true, rows: 2 },
      { key: "newsletterButton", label: "Newsletter button label", maxLength: 24 },
      { key: "newsletterWordTwo", label: "Newsletter scrolling sentence 2", maxLength: 30 },
      { key: "newsletterWordThree", label: "Newsletter scrolling sentence 3", maxLength: 30 },
      { key: "newsletterWordFour", label: "Newsletter scrolling sentence 4", maxLength: 30 },
      { key: "newsletterNote", label: "Newsletter small print", maxLength: 80 },
      { key: "newsletterDoneTitle", label: "Newsletter after-signup heading", maxLength: 40 },
      { key: "newsletterDoneBody", label: "Newsletter after-signup message", maxLength: 120, multiline: true, rows: 2 },
      { key: "popupImage", label: "Pop-up image", maxLength: 600, image: true },
      { key: "popupHeading", label: "Pop-up heading", maxLength: 60, multiline: true, rows: 2 },
      { key: "popupBody", label: "Pop-up body copy", maxLength: 200, multiline: true, rows: 3 },
      { key: "popupPlaceholder", label: "Pop-up email placeholder", maxLength: 40 },
      { key: "popupButton", label: "Pop-up button label", maxLength: 30 },
      { key: "popupDismiss", label: "Pop-up dismiss link", maxLength: 30 },
      { key: "popupDoneTitle", label: "Pop-up after-signup heading", maxLength: 40 },
      { key: "popupDoneBody", label: "Pop-up after-signup message", maxLength: 160, multiline: true, rows: 2 },
    ],
    defaults: {
      fields: {
        heroPrimaryLabel: "Explore crumbs",
        heroSecondaryLabel: "Make an enquiry",
        howTitle: "How it works",
        stepOneTitle: "Choose your box",
        stepOneBody: "Pick a curated collection in a box of four, six or twelve.",
        stepTwoTitle: "Select pickup",
        stepTwoBody:
          "Choose an available pickup window in Ivanhoe, Victoria.",
        stepThreeTitle: "Pay securely",
        stepThreeBody: "Complete payment and receive immediate confirmation.",
        catalogHeading: "Crumbs for every craving",
        newsletterHeading: "Join the Club",
        newsletterBody: "New boxes, seasonal flavours and the odd treat, straight to your inbox.",
        newsletterButton: "Subscribe",
        newsletterWordTwo: "New boxes",
        newsletterWordThree: "Seasonal flavours",
        newsletterWordFour: "Early access",
        newsletterNote: "No spam. Unsubscribe any time.",
        newsletterDoneTitle: "Almost there",
        newsletterDoneBody: "Check your inbox and confirm your email to join.",
        popupHeading: "Warm from the oven,\nstraight to you.",
        popupBody: "Be first to know about new flavours, limited drops and pickup windows. Plus 10% off your first order.",
        popupPlaceholder: "Your email address",
        popupButton: "Join the club",
        popupDismiss: "No thanks",
        popupDoneTitle: "Almost there",
        popupDoneBody: "Check your inbox and confirm your email to join.",
      },
    },
  },
  about: {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      { key: "storyHeading", label: "Heading 1", maxLength: 80 },
      {
        key: "storyCopy",
        label: "Body copy 1",
        maxLength: 1200,
        multiline: true,
      },
      { key: "batchHeading", label: "Heading 2", maxLength: 80 },
      { key: "batchCopy", label: "Body copy 2", maxLength: 800, multiline: true },
    ],
    defaults: {
      fields: {
        pageTitle: "Crumbie beginnings",
        storyHeading: "Our story",
        storyCopy:
          "Club Crumbie began with two girls who love baking and have a shared belief that the best things are made with patience and care. We make considered drops that give each collection room to explore depth, richness and quality. The result is familiar, but made with a little more intention.",
        batchHeading: "Small batch by design",
        batchCopy:
          "Each release is made in small quantities, giving us room to refine every detail and share something fresh, thoughtful and worth returning to.",
      },
    },
  },
  faqs: {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      { key: "pickupHeading", label: "Question 1", maxLength: 80 },
      { key: "pickupCopy", label: "Answer 1", maxLength: policyBodyMaxChars, body: true, multiline: true },
      { key: "deadlineHeading", label: "Question 2", maxLength: 80 },
      { key: "deadlineCopy", label: "Answer 2", maxLength: policyBodyMaxChars, body: true, multiline: true },
      { key: "paymentHeading", label: "Question 3", maxLength: 80 },
      { key: "paymentCopy", label: "Answer 3", maxLength: policyBodyMaxChars, body: true, multiline: true },
      { key: "cancellationHeading", label: "Question 4", maxLength: 80 },
      { key: "cancellationCopy", label: "Answer 4", maxLength: policyBodyMaxChars, body: true, multiline: true },
      { key: "allergenHeading", label: "Question 5", maxLength: 80 },
      { key: "allergenCopy", label: "Answer 5", maxLength: policyBodyMaxChars, body: true, multiline: true },
      { key: "enquiryHeading", label: "Question 6", maxLength: 80 },
      { key: "enquiryCopy", label: "Answer 6", maxLength: policyBodyMaxChars, body: true, multiline: true },
    ],
    defaults: {
      fields: {
        pageTitle: "FAQs",
        pickupHeading: "How does postage work?",
        pickupCopy:
          "Club Crumbie currently offers postage only. Choose a postage window at checkout and enter your postage address. Your postage details are sent in your confirmation email after payment.",
        deadlineHeading: "When do orders close?",
        deadlineCopy:
          "Standard box orders close 72 hours before their postage window. A window or individual product may sell out earlier.",
        paymentHeading: "How do I pay?",
        paymentCopy:
          "Payment is taken securely by Stripe at checkout and your order is confirmed straight away. Prices are in Australian dollars and include GST where applicable.",
        cancellationHeading: "Can I cancel or get a refund?",
        cancellationCopy:
          "Every order is made for its scheduled postage, so change-of-mind cancellations aren't accepted. If something is wrong with your order, get in touch. Nothing here limits your rights under Australian Consumer Law.",
        allergenHeading: "Do your products contain allergens?",
        allergenCopy:
          "Yes. Club Crumbie handles gluten, dairy, eggs, soy, peanuts and tree nuts, and cross-contact is possible. We can't accommodate allergy requests for standard boxes.",
        enquiryHeading: "Does a custom enquiry confirm my order?",
        enquiryCopy:
          "No. Submitting the custom-order form is an enquiry only. It doesn't confirm availability, pricing or an order until we reply.",
      },
      sections: [],
      removedFields: [],
    },
  },
  "contact us": {
    fields: [
      { key: "pageTitle", label: "Heading", maxLength: 80 },
      {
        key: "messagePrompt",
        label: "Message prompt",
        maxLength: 180,
        multiline: true,
      },
    ],
    defaults: {
      fields: {
        pageTitle: "Get in touch",
        messagePrompt:
          "Tell us how we can help. For custom orders, include the occasion, quantity and timing you have in mind.",
        enquiryTypes: defaultEnquiryTypes.join("\n"),
      },
    },
  },
  "email templates": {
    fields: [
      { key: "confirmationSubject", label: "Subject", maxLength: 140 },
      { key: "confirmationBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "pickupReminderSubject", label: "Subject", maxLength: 140 },
      { key: "pickupReminderBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "fulfilledSubject", label: "Subject", maxLength: 140 },
      { key: "fulfilledBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "postageFulfilledSubject", label: "Subject", maxLength: 140 },
      { key: "postageFulfilledBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "enquirySubject", label: "Subject", maxLength: 140 },
      { key: "enquiryBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "invoiceSubject", label: "Subject", maxLength: 140 },
      { key: "invoiceBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "giftSubject", label: "Subject", maxLength: 140 },
      { key: "giftHeadline", label: "Headline", maxLength: 140 },
      { key: "giftBody", label: "Body copy", maxLength: 400, multiline: true },
      { key: "giftSelfSubject", label: "Subject", maxLength: 140 },
      { key: "giftSelfHeadline", label: "Headline", maxLength: 140 },
      { key: "giftSelfBody", label: "Body copy", maxLength: 400, multiline: true },
      { key: "giftSteps", label: "Steps", maxLength: 400, multiline: true },
      { key: "giftButtonLabel", label: "Button text", maxLength: 40 },
      { key: "subscribeSubject", label: "Subject", maxLength: 140 },
      { key: "subscribeHeading", label: "Heading", maxLength: 100 },
      { key: "subscribeBody", label: "Body copy", maxLength: 600, multiline: true },
      { key: "subscribeButtonLabel", label: "Button text", maxLength: 40 },
      { key: "subscribeFooter", label: "Footer note", maxLength: 200 },
      { key: "welcomeSubject", label: "Subject", maxLength: 140 },
      { key: "welcomeBody", label: "Body copy", maxLength: 3000, multiline: true },
      { key: "welcomeButtonLabel", label: "Button text", maxLength: 60 },
      { key: "welcomeButtonUrl", label: "Button link", maxLength: 300 },
      { key: "welcomeDiscountEnabled", label: "Welcome discount on", maxLength: 5 },
      { key: "welcomeDiscountType", label: "Welcome discount type", maxLength: 10 },
      { key: "welcomeDiscountValue", label: "Welcome discount amount", maxLength: 8 },
    ],
    defaults: {
      fields: {
        confirmationSubject: "Your Club Crumbie order is confirmed",
        confirmationBody: `Hi {{customerName}},

Thanks for your order with Club Crumbie. We have received your payment and your box is confirmed.

Order number: {{orderNumber}}
Pickup window: {{pickupDate}}
Pickup window: {{pickupWindow}}
Order total: {{orderTotal}}
Pickup address: {{pickupAddress}}

Please keep this email for your records. We look forward to sharing your crumbs with you.

Club Crumbie`,
        pickupReminderSubject: "Your Club Crumbie pickup is coming up",
        pickupReminderBody: `Hi {{customerName}},

Just a reminder that your Club Crumbie order is ready for pickup soon.

Pickup window: {{pickupDate}}
Pickup window: {{pickupWindow}}
Order number: {{orderNumber}}
Pickup address: {{pickupAddress}}

Please arrive during your pickup window so we can hand over your box while it is fresh.

See you soon,
Club Crumbie`,
        fulfilledSubject: "Your Club Crumbie order has been fulfilled",
        fulfilledBody: `Hi {{customerName}},

Your Club Crumbie order {{orderNumber}} has been fulfilled. Thank you so much for ordering with us, we hope you love every crumb.

Craving more? Subscribe to our newsletter and you'll be first in line when the next batch comes out of the oven. Join the club [here]({{newsletterUrl}}).

We truly appreciate you supporting our small business. It means the world to us.

Thanks,
Club Crumbie`,
        postageFulfilledSubject: "Your Club Crumbie order is on its way",
        postageFulfilledBody: `Hi {{customerName}},

Your Club Crumbie order {{orderNumber}} has been posted. Thank you so much for ordering with us, we hope you love every crumb.

Tracking number: {{trackingNumber}}

Craving more? Subscribe to our newsletter and you'll be first in line when the next batch comes out of the oven. Join the club [here]({{newsletterUrl}}).

We truly appreciate you supporting our small business. It means the world to us.

Thanks,
Club Crumbie`,
        enquirySubject: "New Club Crumbie enquiry from {{customerName}}",
        enquiryBody: `A new enquiry has been submitted through the Club Crumbie Contact Us form.

Name: {{customerName}}
Email: {{customerEmail}}
Phone: {{customerPhone}}
Enquiry type: {{enquiryType}}

Message:
{{customerMessage}}

Please reply to the customer directly when you are ready to follow up.

Club Crumbie`,
        invoiceSubject: "Your Club Crumbie invoice {{invoiceNumber}}",
        invoiceBody: `Hi {{customerName}},

Thanks for your order with Club Crumbie. Your invoice for {{orderTotal}} is attached. Payment is due by {{dueDate}} by bank transfer, with the details and reference on the invoice.

If you have any questions, just reply to this email.`,
        ...subscribeConfirmDefaults,
        ...welcomeDefaults,
        ...giftDefaults,
      },
    },
  },
  settings: {
    fields: [
      { key: "pickupAddress", label: "Pickup address", maxLength: 240 },
      { key: "notificationEmail", label: "Email address", maxLength: 200 },
      { key: "businessName", label: "Business name", maxLength: 100 },
      { key: "cardEnabled", label: "Card add-on enabled", maxLength: 5 },
      { key: "cardPrice", label: "Card price (AUD)", maxLength: 8 },
    ],
  },
  "terms of service": {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      ...termsDisplayOrder.flatMap((i, n) => [
        { key: `s${i + 1}Heading`, label: `Section ${n + 1} heading`, maxLength: 80 },
        { key: `s${i + 1}Copy`, label: `Section ${n + 1} body copy`, maxLength: termsBodyMaxChars, multiline: true },
      ]),
    ],
    defaults: {
      fields: {
        pageTitle: termsDefaultTitle,
        ...Object.fromEntries(termsDefaults.flatMap((section, i) => [[`s${i + 1}Heading`, section.heading], [`s${i + 1}Copy`, section.body]])),
      },
    },
  },
  "privacy policy": {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      ...privacyDefaults.flatMap((_, i) => [
        { key: `s${i + 1}Heading`, label: `Section ${i + 1} heading`, maxLength: 80 },
        { key: `s${i + 1}Copy`, label: `Section ${i + 1} body copy`, maxLength: privacyBodyMaxChars, multiline: true },
      ]),
    ],
    defaults: {
      fields: {
        pageTitle: privacyDefaultTitle,
        ...Object.fromEntries(privacyDefaults.flatMap((section, i) => [[`s${i + 1}Heading`, section.heading], [`s${i + 1}Copy`, section.body]])),
      },
    },
  },
  "order confirmation": {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      { key: "message", label: "Message", maxLength: 600, multiline: true },
      { key: "buttonLabel", label: "Button label", maxLength: 40 },
    ],
    defaults: {
      fields: {
        pageTitle: "Your cookie order is received.",
        message:
          "We’ll send confirmation to the email used at checkout once payment is complete. Pickup is in Ivanhoe; until the final address is configured, exact pickup details will be provided separately.",
        buttonLabel: "Back to crumbs",
      },
    },
  },
  "newsletter confirmed": {
    fields: [
      { key: "pageTitle", label: "Page heading", maxLength: 80 },
      { key: "message", label: "Message", maxLength: 300, multiline: true },
      { key: "buttonLabel", label: "Button label", maxLength: 40 },
    ],
    defaults: {
      fields: {
        pageTitle: "You're in",
        message: "Welcome to the Club. We'll let you know when a fresh box is out of the oven, along with seasonal flavours and the odd sweet surprise.",
        buttonLabel: "Explore Crumbs",
      },
    },
  },
};

function emptyContent(moduleName: string): Content {
  return (
    contentModules[moduleName]?.defaults || {
      fields: Object.fromEntries(
        (contentModules[moduleName]?.fields || []).map((field) => [
          field.key,
          "",
        ]),
      ),
    }
  );
}

function mergeContent(
  moduleName: string,
  fields: Record<string, string>,
): Content {
  return { fields: { ...emptyContent(moduleName).fields, ...fields } };
}


const DEFAULT_PICKUP_START = "10:00";
const DEFAULT_PICKUP_END = "12:00";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function formatPickupTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  const period = hours >= 12 ? "pm" : "am";
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")}${period}`;
}

function firstSaturdayOfNextMonth() {
  const now = new Date();
  const firstOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const dayOffset = (6 - firstOfNextMonth.getDay() + 7) % 7;
  firstOfNextMonth.setDate(firstOfNextMonth.getDate() + dayOffset);
  const year = firstOfNextMonth.getFullYear();
  const month = String(firstOfNextMonth.getMonth() + 1).padStart(2, "0");
  const day = String(firstOfNextMonth.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function cleanPriceInput(value: string) {
  const [whole, ...rest] = value.replace(/[^0-9.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

function formatPriceInput(value: string) {
  const amount = Number(value);
  return value.trim() && Number.isFinite(amount) ? amount.toFixed(2) : "";
}

function normalizeCardSettings(data: { fields?: Record<string, string> } | null) {
  const next = { ...(data?.fields ?? {}) };
  next.cardPrice = next.cardPrice === undefined ? "3.00" : Number.isFinite(Number(next.cardPrice)) && next.cardPrice.trim() ? Number(next.cardPrice).toFixed(2) : "";
  return next;
}

const CARD_KEYS = ["cardEnabled", "cardPrice", "cardLabel", "cardDescription", "cardNamePlaceholder", "cardNameMaxLength", "cardMessagePlaceholder", "cardMessageMaxLength"];
const PAGE_KEYS = ["productOrderInfo", "productAllergens", "galleryTitle", "galleryBody", "galleryImages"];
const GIFT_KEYS = ["giftIntro", "giftPhysicalFee", "giftImages", "giftFeatureTitle", "giftFeatureBody", "giftFeatureTag", "giftFeatureButton", "giftFeatureImage", "giftFeatureAmount1", "giftFeatureAmount2", "giftFeatureAmount3", "giftFeatureNote1", "giftFeatureNote2", "giftFeatureNote3"];
const BANNER_KEYS = ["exploreTitle", "exploreSubtext"];
const CUSTOM_KEYS = ["customTitle", "customSubtext", "customButton", "customLink"];
const SEARCH_KEYS = ["searchImage"];

function CardSettings({
  part,
  begin,
  finish,
  initial,
}: {
  part: "card" | "page" | "banner" | "custom" | "search" | "gift";
  begin: (message: string) => void;
  finish: (message?: string) => void;
  initial: Record<string, string>;
}) {
  const keys = part === "card" ? CARD_KEYS : part === "banner" ? BANNER_KEYS : part === "custom" ? CUSTOM_KEYS : part === "search" ? SEARCH_KEYS : part === "gift" ? GIFT_KEYS : PAGE_KEYS;
  const imagesKey = part === "gift" ? "giftImages" : "galleryImages";
  const [fields, setFields] = useState<Record<string, string> | null>(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(keys.map((key) => initial[key])));
  const [status, setStatus] = useState("");
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const [galleryDragActive, setGalleryDragActive] = useState(false);
  const [searchFile, setSearchFile] = useState<File | null>(null);
  const searchPreview = useMemo(() => (searchFile ? URL.createObjectURL(searchFile) : ""), [searchFile]);
  const addGalleryFiles = (picked: File[]) =>
    setGalleryFiles((current) => [...current, ...picked.filter((file) => file.type.startsWith("image/"))]);

  if (!fields) return null;
  const galleryImages: string[] = (() => {
    try {
      const parsed = JSON.parse(fields[imagesKey] || "[]");
      return Array.isArray(parsed) ? parsed.filter((image): image is string => typeof image === "string") : [];
    } catch {
      return [];
    }
  })();
  const setGalleryImages = (next: string[]) => setFields({ ...fields, [imagesKey]: JSON.stringify(next) });
  const changed = JSON.stringify(keys.map((key) => fields[key])) !== saved || galleryFiles.length > 0 || searchFile !== null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setStatus("Saving...");
    begin("Saving changes…");
    let nextFields = fields!;
    if (galleryFiles.length > 0) {
      const upload = new FormData();
      for (const file of await compressReferenceImages(galleryFiles)) upload.append("files", file);
      const uploaded = await fetch("/api/admin/gallery", { method: "POST", body: upload });
      const result = await uploaded.json().catch(() => null);
      if (!uploaded.ok) {
        finish();
        setStatus(result?.error || "Unable to upload photos");
        return;
      }
      nextFields = { ...nextFields, [imagesKey]: JSON.stringify([...galleryImages, ...(result?.urls ?? [])]) };
    }
    if (searchFile) {
      const upload = new FormData();
      upload.append("files", (await compressReferenceImages([searchFile]))[0]);
      const uploaded = await fetch("/api/admin/gallery", { method: "POST", body: upload });
      const result = await uploaded.json().catch(() => null);
      if (!uploaded.ok || !result?.urls?.[0]) {
        finish();
        setStatus(result?.error || "Unable to upload photo");
        return;
      }
      nextFields = { ...nextFields, searchImage: result.urls[0] };
    }
    const latest = await fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "settings", fields: { ...(latest?.fields ?? {}), ...Object.fromEntries(keys.map((key) => [key, nextFields[key] ?? ""])) } }),
    });
    if (response.ok) {
      setFields(nextFields);
      setGalleryFiles([]);
      setSearchFile(null);
      setSaved(JSON.stringify(keys.map((key) => nextFields[key])));
      setStatus("");
      finish("Changes successfully saved");
      return;
    }
    finish();
    setStatus((await response.json().catch(() => null))?.error || "Unable to save");
  }

  return (
    <form className="enquiry-form admin-editor admin-card-settings" onSubmit={save}>
      <div className="admin-editor-fields">
        {part === "card" && (<>
        <div className="admin-card-pair">
          <div className="field admin-content-select">
            <label id="content-cardEnabled-label">Display card</label>
            <PremiumSelect
              labelId="content-cardEnabled-label"
              value={fields.cardEnabled === "false" ? "false" : "true"}
              options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]}
              placeholder="Display card"
              onChange={(value) => setFields({ ...fields, cardEnabled: value })}
            />
          </div>
          <div className={`field admin-card-price${fields.cardEnabled === "false" ? " is-disabled" : ""}`}>
            <label htmlFor="content-cardPrice">Card price (AUD)</label>
            <div className="admin-card-price-input">
              {fields.cardPrice?.trim() && <span aria-hidden="true">$</span>}
              <input
                id="content-cardPrice"
                inputMode="decimal"
                maxLength={8}
                disabled={fields.cardEnabled === "false"}
                placeholder="Free"
                value={fields.cardPrice ?? ""}
                onChange={(event) => {
                  const [whole, ...rest] = event.target.value.replace(/[^0-9.]/g, "").split(".");
                  const cleaned = rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
                  setFields({ ...fields, cardPrice: cleaned });
                }}
                onBlur={() => {
                  const amount = Number(fields.cardPrice);
                  setFields({ ...fields, cardPrice: Number.isFinite(amount) && fields.cardPrice?.trim() ? amount.toFixed(2) : "" });
                }}
              />
            </div>
          </div>
        </div>
        <fieldset className="admin-card-fields" disabled={fields.cardEnabled === "false"}>
        <div className="field">
          <label htmlFor="content-cardLabel">Card title</label>
          <input
            id="content-cardLabel"
            maxLength={60}
            placeholder="Card title"
            value={fields.cardLabel ?? ""}
            onChange={(event) => setFields({ ...fields, cardLabel: event.target.value })}
          />
          <small className="admin-editor-count">{(fields.cardLabel ?? "").length} / 60</small>
        </div>
        <div className="field">
          <label htmlFor="content-cardDescription">Card description</label>
          <textarea
            id="content-cardDescription"
            className="admin-textarea-lines"
            style={{ "--lines": 3 } as React.CSSProperties}
            maxLength={200}
            placeholder="Leave blank to hide the description"
            value={fields.cardDescription ?? defaultCardOption.description}
            onChange={(event) => setFields({ ...fields, cardDescription: event.target.value })}
          />
          <small className="admin-editor-count">{(fields.cardDescription ?? defaultCardOption.description).length} / 200</small>
        </div>
        <div className="field">
          <label htmlFor="content-cardNamePlaceholder">Name field placeholder</label>
          <textarea
            id="content-cardNamePlaceholder"
            className="admin-textarea-lines"
            style={{ "--lines": 2 } as React.CSSProperties}
            maxLength={120}
            placeholder="Leave blank to show no placeholder text"
            value={fields.cardNamePlaceholder ?? defaultCardOption.namePlaceholder}
            onChange={(event) => setFields({ ...fields, cardNamePlaceholder: event.target.value.replace(/\n/g, " ") })}
          />
          <small className="admin-editor-count">{(fields.cardNamePlaceholder ?? defaultCardOption.namePlaceholder).length} / 120</small>
        </div>
        <div className="field">
          <label htmlFor="content-cardNameMaxLength">Name character limit (5–60)</label>
          <input
            id="content-cardNameMaxLength"
            inputMode="numeric"
            maxLength={2}
            placeholder={String(defaultCardOption.nameMaxLength)}
            value={fields.cardNameMaxLength ?? ""}
            onChange={(event) => setFields({ ...fields, cardNameMaxLength: event.target.value.replace(/\D/g, "") })}
            onBlur={() => {
              if (fields.cardNameMaxLength?.trim()) setFields({ ...fields, cardNameMaxLength: String(Math.min(60, Math.max(5, Number(fields.cardNameMaxLength)))) });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="content-cardMessagePlaceholder">Card message placeholder</label>
          <textarea
            id="content-cardMessagePlaceholder"
            className="admin-textarea-lines"
            style={{ "--lines": 2 } as React.CSSProperties}
            maxLength={160}
            placeholder="Leave blank to show no placeholder text"
            value={fields.cardMessagePlaceholder ?? defaultCardOption.messagePlaceholder}
            onChange={(event) => setFields({ ...fields, cardMessagePlaceholder: event.target.value.replace(/\n/g, " ") })}
          />
          <small className="admin-editor-count">{(fields.cardMessagePlaceholder ?? defaultCardOption.messagePlaceholder).length} / 160</small>
        </div>
        <div className="field">
          <label htmlFor="content-cardMessageMaxLength">Message character limit (20–500)</label>
          <input
            id="content-cardMessageMaxLength"
            inputMode="numeric"
            maxLength={3}
            placeholder={String(defaultCardOption.messageMaxLength)}
            value={fields.cardMessageMaxLength ?? ""}
            onChange={(event) => setFields({ ...fields, cardMessageMaxLength: event.target.value.replace(/\D/g, "") })}
            onBlur={() => {
              if (fields.cardMessageMaxLength?.trim()) setFields({ ...fields, cardMessageMaxLength: String(Math.min(500, Math.max(20, Number(fields.cardMessageMaxLength)))) });
            }}
          />
        </div>
        </fieldset>
        </>)}
        {part === "page" && (<>
        <div className="field">
          <label htmlFor="content-productOrderInfo">Order information</label>
          <textarea
            id="content-productOrderInfo"
            className="admin-textarea-lines"
            style={{ "--lines": 4 } as React.CSSProperties}
            maxLength={1000}
            placeholder={defaultProductOrderInfo}
            value={fields.productOrderInfo ?? ""}
            onChange={(event) => setFields({ ...fields, productOrderInfo: event.target.value })}
          />
          <small className="admin-field-hint">Shown on every product page. Leave empty to use the default.</small>
        </div>
        <div className="field">
          <label htmlFor="content-productAllergens">Allergens</label>
          <textarea
            id="content-productAllergens"
            className="admin-textarea-lines"
            style={{ "--lines": 4 } as React.CSSProperties}
            maxLength={1000}
            placeholder={defaultProductAllergenInfo}
            value={fields.productAllergens ?? ""}
            onChange={(event) => setFields({ ...fields, productAllergens: event.target.value })}
          />
          <small className="admin-field-hint">Shown on every product page. Leave empty to use the default.</small>
        </div>
        <div className="field">
          <label htmlFor="content-galleryTitle">Gallery heading</label>
          <input
            id="content-galleryTitle"
            maxLength={80}
            value={fields.galleryTitle ?? ""}
            onChange={(event) => setFields({ ...fields, galleryTitle: event.target.value })}
          />
          <small className="admin-editor-count">{(fields.galleryTitle ?? "").length} / 80</small>
        </div>
        <div className="field">
          <label htmlFor="content-galleryBody">Gallery copy</label>
          <textarea
            id="content-galleryBody"
            className="admin-textarea-lines"
            style={{ "--lines": 4 } as React.CSSProperties}
            maxLength={300}
            value={fields.galleryBody ?? ""}
            onChange={(event) => setFields({ ...fields, galleryBody: event.target.value })}
          />
          <small className="admin-editor-count">{(fields.galleryBody ?? "").length} / 300</small>
        </div>
        </>)}
        {part === "gift" && (
        <div className="field">
          <label htmlFor="content-giftIntro">Copy under “Gift card”</label>
          <textarea
            id="content-giftIntro"
            className="admin-textarea-lines"
            style={{ "--lines": 3 } as React.CSSProperties}
            maxLength={300}
            placeholder={defaultGiftIntro}
            value={fields.giftIntro ?? ""}
            onChange={(event) => setFields({ ...fields, giftIntro: event.target.value })}
          />
          <small className="admin-editor-count">{(fields.giftIntro ?? "").length} / 300</small>
        </div>
        )}
        {part === "gift" && (
        <div className="field admin-card-price">
          <label htmlFor="content-giftPhysicalFee">Physical gift card cost (AUD)</label>
          <div className="admin-card-price-input">
            {fields.giftPhysicalFee?.trim() && <span aria-hidden="true">$</span>}
            <input
              id="content-giftPhysicalFee"
              inputMode="decimal"
              maxLength={8}
              placeholder="Blank uses $5.00"
              value={fields.giftPhysicalFee ?? ""}
              onChange={(event) => {
                const [whole, ...rest] = event.target.value.replace(/[^0-9.]/g, "").split(".");
                setFields({ ...fields, giftPhysicalFee: rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole });
              }}
              onBlur={() => {
                const amount = Number(fields.giftPhysicalFee);
                setFields({ ...fields, giftPhysicalFee: Number.isFinite(amount) && fields.giftPhysicalFee?.trim() ? amount.toFixed(2) : "" });
              }}
            />
          </div>
        </div>
        )}
        {part === "gift" && (<>
        <hr className="admin-accordion-divider" />
        <p className="admin-section-note">Feature shown on the Crumbs page, below the product list. Leave a field blank to use the default.</p>
        {([["giftFeatureTitle", "Feature headline", 80, defaultGiftFeature.title], ["giftFeatureBody", "Feature copy", 160, defaultGiftFeature.body], ["giftFeatureTag", "Photo tag", 30, defaultGiftFeature.tag], ["giftFeatureButton", "Button label", 30, defaultGiftFeature.button]] as [string, string, number, string][]).map(([key, label, max, placeholder]) => (
          <div className="field admin-gift-tight" key={key}>
            <label htmlFor={`content-${key}`}>{label}</label>
            <textarea id={`content-${key}`} className="admin-textarea-lines" style={{ "--lines": 1 } as React.CSSProperties} maxLength={max} placeholder={placeholder} value={fields[key] ?? ""} onChange={(event) => setFields({ ...fields, [key]: event.target.value.replace(/\n/g, " ") })} />
            <small className="admin-editor-count">{(fields[key] ?? "").length} / {max}</small>
          </div>
        ))}
        {[1, 2, 3].map((n) => (
          <div className="admin-card-pair admin-gift-amounts" key={n}>
            <div className="field admin-gift-tight">
              <label htmlFor={`content-giftFeatureAmount${n}`}>Amount {n}</label>
              <textarea id={`content-giftFeatureAmount${n}`} className="admin-textarea-lines" style={{ "--lines": 1 } as React.CSSProperties} maxLength={12} placeholder={defaultGiftFeature.amounts[n - 1][0]} value={fields[`giftFeatureAmount${n}`] ?? ""} onChange={(event) => setFields({ ...fields, [`giftFeatureAmount${n}`]: event.target.value.replace(/\n/g, " ") })} />
            </div>
            <div className="field admin-gift-tight">
              <label htmlFor={`content-giftFeatureNote${n}`}>Amount {n} note</label>
              <textarea id={`content-giftFeatureNote${n}`} className="admin-textarea-lines" style={{ "--lines": 1 } as React.CSSProperties} maxLength={40} placeholder={defaultGiftFeature.amounts[n - 1][1]} value={fields[`giftFeatureNote${n}`] ?? ""} onChange={(event) => setFields({ ...fields, [`giftFeatureNote${n}`]: event.target.value.replace(/\n/g, " ") })} />
            </div>
          </div>
        ))}
        <div className="field">
          <label>Feature photo</label>
          <p>Pick one of the gift card photos below. Save new uploads first to choose them.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "18px 0 24px" }}>
            {(galleryImages.length > 0 ? galleryImages : defaultGiftImages).map((src, index, all) => {
              const current = fields.giftFeatureImage && all.includes(fields.giftFeatureImage) ? fields.giftFeatureImage : all[2] ?? all[0];
              const active = src === current;
              return (
                <button key={src} type="button" aria-pressed={active} aria-label={`Use photo ${index + 1}`} onClick={() => setFields({ ...fields, giftFeatureImage: src })} style={{ padding: 0, width: 96, height: 72, borderRadius: 10, overflow: "hidden", cursor: "pointer", background: "none", border: `2px solid ${active ? "#efcdaa" : "#4a433a"}`, opacity: active ? 1 : 0.7 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                </button>
              );
            })}
          </div>
        </div>
        </>)}
        {(part === "page" || part === "gift") && (<>
        <div className="field admin-gallery-field">
          <label htmlFor="content-galleryPhotos">{part === "gift" ? "Gift card photos" : "Gallery photos"}</label>
          <p>{part === "gift" ? "Photos shown in the carousel on the gift card page. Leave empty to use the default photos." : "Photos shown in a gallery underneath the order information on every product page."}</p>
          <label
            className={`admin-reference-dropzone admin-gallery-dropzone${galleryDragActive ? " is-active" : ""}`}
            htmlFor="content-galleryPhotos"
            tabIndex={0}
            onDragEnter={(event) => {
              event.preventDefault();
              setGalleryDragActive(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              if (event.currentTarget === event.target) setGalleryDragActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setGalleryDragActive(false);
              addGalleryFiles(Array.from(event.dataTransfer.files));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.getElementById("content-galleryPhotos")?.click();
              }
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
            </svg>
            <span>Click to upload photos</span>
            <small>or drag and drop · JPG, PNG or WebP</small>
            <input
              id="content-galleryPhotos"
              type="file"
              accept="image/*"
              multiple
              onChange={(event) => {
                addGalleryFiles(Array.from(event.target.files || []));
                event.target.value = "";
              }}
            />
          </label>
          {(galleryImages.length > 0 || galleryFiles.length > 0) && (
            <PhotoReorderList
              images={galleryImages}
              files={galleryFiles}
              label={(index) => `Gallery photo ${index + 1}`}
              onImagesChange={setGalleryImages}
              onFilesChange={setGalleryFiles}
            />
          )}
        </div>
        </>)}
        {part === "search" && (<>
        <div className="field admin-gallery-field">
          <label htmlFor="content-searchImage">Search &amp; sharing image</label>
          <p>The thumbnail shown beside your site in Google results and when the link is shared. Google can take days or weeks to refresh it.</p>
          <label className="admin-reference-dropzone admin-gallery-dropzone" htmlFor="content-searchImage" tabIndex={0}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith("image/"));
              if (file) setSearchFile(file);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.getElementById("content-searchImage")?.click();
              }
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
            </svg>
            <span>Click to upload a photo</span>
            <small>or drag and drop · JPG, PNG or WebP</small>
            <input id="content-searchImage" type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) setSearchFile(file); event.target.value = ""; }} />
          </label>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={searchPreview || fields.searchImage || "/og-image.jpg"} alt="Search thumbnail" style={{ width: "100%", maxWidth: 320, aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 12, marginTop: 12 }} />
          {(fields.searchImage || searchFile) && (
            <button type="button" className="text-button" onClick={() => { setSearchFile(null); setFields({ ...fields, searchImage: "" }); }}>Reset to default</button>
          )}
        </div>
        </>)}
        {part === "custom" && (<>
        <p className="admin-section-note">This banner appears at the bottom of the Crumbs page, below the product list.</p>
        <div className="admin-explore-fields">
            <div className="field">
              <label htmlFor="custom-title">Title</label>
              <input id="custom-title" maxLength={80} placeholder="Need another quantity or something entirely your own?" value={fields.customTitle ?? ""} onChange={(event) => setFields({ ...fields, customTitle: event.target.value })} />
              <small className="admin-editor-count">{(fields.customTitle ?? "").length} / 80</small>
            </div>
            <div className="field">
              <label htmlFor="custom-subtext">Subtext (optional)</label>
              <textarea id="custom-subtext" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={160} value={fields.customSubtext ?? ""} onChange={(event) => setFields({ ...fields, customSubtext: event.target.value })} />
              <small className="admin-editor-count">{(fields.customSubtext ?? "").length} / 160</small>
            </div>
            <div className="field">
              <label htmlFor="custom-button">Button label</label>
              <input id="custom-button" maxLength={30} placeholder="Contact us" value={fields.customButton ?? ""} onChange={(event) => setFields({ ...fields, customButton: event.target.value })} />
              <small className="admin-editor-count">{(fields.customButton ?? "").length} / 30</small>
            </div>
            <div className="field">
              <label htmlFor="custom-link">Button link</label>
              <input id="custom-link" maxLength={200} placeholder="/contact-us" value={fields.customLink ?? ""} onChange={(event) => setFields({ ...fields, customLink: event.target.value })} />
            </div>
        </div>
        </>)}
        {part === "banner" && (<>
        <p className="admin-section-note">This banner appears at the bottom of every product page, below the product photos.</p>
        <div className="admin-explore-fields">
            <div className="field">
              <label htmlFor="explore-title">Title</label>
              <input id="explore-title" maxLength={60} placeholder="Find your next favourite crumb" value={(fields.exploreTitle ?? "")} onChange={(event) => setFields({ ...fields, exploreTitle: event.target.value })} />
              <small className="admin-editor-count">{(fields.exploreTitle ?? "").length} / 60</small>
            </div>
            <div className="field">
              <label htmlFor="explore-subtext">Subtext</label>
              <textarea id="explore-subtext" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={160} placeholder="Fresh batches, baked to order and ready for pickup. Browse every flavour." value={(fields.exploreSubtext ?? "")} onChange={(event) => setFields({ ...fields, exploreSubtext: event.target.value })} />
              <small className="admin-editor-count">{(fields.exploreSubtext ?? "").length} / 160</small>
            </div>
        </div>
        </>)}
      </div>
      <div className="admin-editor-actions">
        <button className={`btn btn-light${status === "Saving..." ? " btn-loading" : ""}`} disabled={status === "Saving..." || !changed}>
          {status === "Saving..." && <span className="btn-spinner" aria-hidden="true" />}
          Save changes
        </button>
        {status && status !== "Saving..." && <span>{status}</span>}
      </div>
    </form>
  );
}


function DeliverySettings({
  begin,
  finish,
  initial,
  onSaved,
}: {
  begin: (message: string) => void;
  finish: (message?: string) => void;
  initial: Record<string, string>;
  onSaved: (fields: { deliveryEnabled: string; deliveryMode: string }) => void;
}) {
  const pick = (source: Record<string, string>) => {
    const option = deliveryFrom(source);
    return {
      deliveryEnabled: option.enabled ? "true" : "false",
      deliveryMode: option.mode as string,
      deliveryFee: option.fee.toFixed(2),
      pickupFee: option.pickupFee ? option.pickupFee.toFixed(2) : "",
      deliveryFreeOver: option.freeOver === null ? "" : option.freeOver.toFixed(2),
      deliveryPostcodes: option.mode === "postage" && !initial.deliveryPostcodes?.trim() ? "" : option.postcodes,
      deliveryRadiusKm: option.radiusKm,
      pickupTitle: initial.pickupTitle ?? "",
      pickupDescription: option.pickupDescription.replace(/^\s*(free|\$\s*\d+(\.\d+)?)\s*[•·\-–—:]?\s*/i, "").trim(),
      deliveryTitle: initial.deliveryTitle ?? "",
      deliveryDescription: (initial.deliveryDescription ?? "").replace(/^\s*(free|\$\s*\d+(\.\d+)?)\s*[•·\-–—:]?\s*/i, "").trim(),
      deliveryInfo: initial.deliveryInfo ?? "",
    };
  };
  const [fields, setFields] = useState(() => pick(initial));
  const [radius, setRadius] = useState(() => pick(initial).deliveryRadiusKm);
  const [saved, setSaved] = useState(() => JSON.stringify(pick(initial)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const changed = JSON.stringify(fields) !== saved;
  const mode = fields.deliveryMode;
  const enabled = mode !== "off";
  const postage = mode === "postage";
  const noun = postage ? "postage" : "delivery";
  const Noun = postage ? "Postage" : "Delivery";
  const plain = (key: "deliveryFee" | "deliveryFreeOver" | "pickupFee", id: string, placeholder: string) => (
    <div className="admin-card-price-input">
      {fields[key] !== "" && <span aria-hidden="true">$</span>}
      <input
        id={id}
        inputMode="decimal"
        maxLength={8}
        placeholder={placeholder}
        value={fields[key]}
        onChange={(event) => {
          const [whole, ...rest] = event.target.value.replace(/[^0-9.]/g, "").split(".");
          setFields({ ...fields, [key]: rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole });
        }}
        onBlur={() => {
          const amount = Number(fields[key]);
          if (fields[key].trim() && Number.isFinite(amount)) setFields({ ...fields, [key]: amount.toFixed(2) });
        }}
      />
    </div>
  );

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    begin("Saving changes…");
    const latest = await fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "settings", fields: { ...Object.fromEntries(Object.entries(latest?.fields ?? {}).filter(([key]) => key !== "deliveryNote")), ...fields } }),
    });
    setSaving(false);
    if (response.ok) {
      setSaved(JSON.stringify(fields));
      onSaved({ deliveryEnabled: fields.deliveryEnabled, deliveryMode: fields.deliveryMode });
      finish("Changes successfully saved");
      return;
    }
    finish();
    setError((await response.json().catch(() => null))?.error || "Unable to save");
  }

  return (
    <form className="enquiry-form admin-editor admin-card-settings" onSubmit={save}>
      <div className="admin-promo-settings"><div className="admin-promo-fields"><div className="enquiry-form admin-editor"><div className="admin-editor-fields">
        <div className="field">
          <label id="delivery-mode-label">Delivery options</label>
          <PremiumSelect
            labelId="delivery-mode-label"
            placeholder="Select an option"
            value={mode}
            options={[
              { value: "off", label: "None" },
              { value: "delivery", label: "Delivery" },
              { value: "postage", label: "Postage" },
            ]}
            onChange={(value) => setFields({ ...fields, deliveryMode: value, deliveryEnabled: value === "off" ? "false" : "true" })}
          />
         </div>
        <p className="admin-field-note">{mode === "off" ? "Every order is pickup and customers only choose a pickup window when they add a product to the cart." : `Customers choose Pickup or ${Noun} when they add a product to the cart.`}</p>
      </div></div></div></div>
      <div className="admin-editor-fields">
        <div className={enabled ? undefined : "admin-section-disabled"} inert={!enabled}>
        {(
          <>
            <div className="admin-card-pair admin-card-stack">
              <div className="field admin-card-price">
                <label htmlFor="delivery-fee">{Noun} fee (AUD)</label>
                {plain("deliveryFee", "delivery-fee", "Leave blank to set default of $10")}
              </div>
              <div className="field admin-card-price">
                <label htmlFor="delivery-free-over">Free {noun} over (AUD)</label>
                {plain("deliveryFreeOver", "delivery-free-over", "Order total, or blank for none")}
              </div>
              <div className="field admin-card-price">
                <label htmlFor="pickup-fee">Pickup fee (AUD)</label>
                {plain("pickupFee", "pickup-fee", "Pickup fee, or blank for free")}
              </div>
            </div>
<div className="admin-card-pair admin-card-stack">
              <div className="field">
                <label htmlFor="opt-pickup-title">Pickup card title</label>
                <textarea className="admin-textarea-compact" rows={1} id="opt-pickup-title" placeholder="Leave blank to show Pickup" value={fields.pickupTitle} onChange={(event) => setFields({ ...fields, pickupTitle: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="opt-pickup-desc">Pickup card description</label>
                <textarea className="admin-textarea-compact" rows={1} id="opt-pickup-desc" placeholder="e.g. Ivanhoe (exact address provided after purchase)" value={fields.pickupDescription} onChange={(event) => setFields({ ...fields, pickupDescription: event.target.value })} />
                <small className="admin-card-hint">Always displays as [Price / Free] • your description</small>
              </div>
            </div>
            <div className="admin-card-pair admin-card-stack">
              <div className="field">
                <label htmlFor="opt-delivery-title">{Noun} card title</label>
                <textarea className="admin-textarea-compact" rows={1} id="opt-delivery-title" placeholder={`Leave blank to show ${Noun}`} value={fields.deliveryTitle} onChange={(event) => setFields({ ...fields, deliveryTitle: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="opt-delivery-desc">{Noun} card description</label>
                <textarea className="admin-textarea-compact" rows={1} id="opt-delivery-desc" placeholder={postage ? "e.g. Posted to your door" : "e.g. Delivered to your door"} value={fields.deliveryDescription} onChange={(event) => setFields({ ...fields, deliveryDescription: event.target.value })} />
                <small className="admin-card-hint">Always displays as [Price / Free] • your description</small>
              </div>
            </div>
            <div className="field">
              <label htmlFor="opt-delivery-info">{Noun} information text{postage ? "" : <> (use {"{km}"} for the radius)</>}</label>
              <textarea className="admin-textarea-compact" rows={1} id="opt-delivery-info" placeholder={postage ? defaultPostageInfo : defaultDeliveryInfo} value={fields.deliveryInfo} onChange={(event) => setFields({ ...fields, deliveryInfo: event.target.value })} />
            </div>
            {!postage && <div className="admin-card-pair admin-card-stack">
            <div className="field admin-card-price">
              <label htmlFor="delivery-radius">Delivery radius from Melbourne CBD (km)</label>
              <div className="admin-card-price-input"><input id="delivery-radius" inputMode="numeric" maxLength={3} placeholder="Radius in km, or blank for none" value={radius} onChange={(event) => {
                const value = event.target.value.replace(/\D/g, "");
                setRadius(value);
                setFields({ ...fields, deliveryRadiusKm: value, deliveryPostcodes: value ? postcodesWithinKm(Number(value)) : "" });
              }} /></div>
            </div>
            </div>}
            <div className="field">
              <label htmlFor="delivery-postcodes">{Noun} postcodes</label>
              <textarea id="delivery-postcodes" placeholder={postage ? "Leave blank to post anywhere in Australia, or enter postcodes or ranges (e.g. 3000-3099, 3121)" : "Enter postcodes or ranges, separated by commas (e.g. 3000-3099, 3121)"} className="admin-textarea-lines" style={{ "--lines": Math.max(2, Math.ceil(fields.deliveryPostcodes.length / 48)) } as React.CSSProperties} value={fields.deliveryPostcodes} onChange={(event) => { setRadius(""); setFields({ ...fields, deliveryRadiusKm: "", deliveryPostcodes: event.target.value }); }} />
            </div>
            
          </>
        )}
        </div>
      </div>
      <div className="admin-editor-actions">
        <button className={`btn btn-light${saving ? " btn-loading" : ""}`} disabled={saving || !changed}>
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          Save changes
        </button>
        {error && <span>{error}</span>}
      </div>
    </form>
  );
}

type SaveApi = { changed: boolean; save: () => Promise<void> };

function CustomBoxSettings({ recipes, products, onSaved, begin, finish, bind }: { bind?: (api: SaveApi) => void; recipes: { id: string; name: string }[]; products: Product[]; onSaved: (product: Product) => void; begin: (message: string) => void; finish: (message?: string) => void }) {
  const existing = products.find((item) => item.customBox);
  const init = () => ({
    enabled: !!existing && !existing.archived,
    name: existing?.name ?? "Build your own box",
    flavourIds: existing?.customBox?.flavourIds ?? [],
    soldOut: existing?.customBox?.soldOut ?? "disable",
    sizes: existing ? existing.variants.map((v) => ({ quantity: String(v.quantity), price: v.price.toFixed(2) })) : [] as { quantity: string; price: string }[],
  });
  const [values, setValues] = useState(init);
  const [saved, setSaved] = useState(() => JSON.stringify(init()));
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState({ quantity: "", price: "" });
  const [draftErrors, setDraftErrors] = useState<{ quantity?: string; price?: string }>({});
  const changed = JSON.stringify(values) !== saved;
  function addSize() {
    const quantity = Math.floor(Number(draft.quantity));
    const price = Number(draft.price);
    const found: { quantity?: string; price?: string } = {};
    if (!draft.quantity.trim()) found.quantity = "Enter the number of cookies";
    else if (!(quantity >= 1 && quantity <= 99)) found.quantity = "Enter a number from 1 to 99";
    else if (values.sizes.some((size) => Number(size.quantity) === quantity)) found.quantity = `A box of ${quantity} is already added`;
    if (!draft.price.trim()) found.price = "Enter a price";
    else if (!(price > 0)) found.price = "Enter a price above $0";
    setDraftErrors(found);
    if (found.quantity || found.price) return;
    setValues({ ...values, sizes: [...values.sizes, { quantity: String(quantity), price: price.toFixed(2) }] });
    setDraft({ quantity: "", price: "" });
    setStatus("");
  }
  const flavourOptions = products.filter((item) => !item.customBox && !item.archived);
  const tokenFor = (recipeId: string) => {
    const owner = flavourOptions.find((item) => (item.recipes ?? item.variants.flatMap((v) => v.recipes ?? [])).some((l) => l.recipeId === recipeId));
    return owner ? owner.id : `recipe:${recipeId}`;
  };
  const recipeName = (token: string) => {
    if (token.startsWith("recipe:")) return recipes.find((r) => r.id === token.slice(7))?.name ?? "Deleted recipe";
    const owner = products.find((p) => p.id === token);
    const linked = owner ? (owner.recipes ?? owner.variants.flatMap((v) => v.recipes ?? [])) : [];
    return recipes.find((r) => linked.some((l) => l.recipeId === r.id))?.name ?? owner?.name ?? token;
  };
  const recipeChoices = recipes
    .map((r) => ({ token: tokenFor(r.id), name: r.name }))
    .filter((o) => !values.flavourIds.includes(o.token))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragReady, setDragReady] = useState<string | null>(null);
  const moveFlavour = (from: number, to: number) =>
    setValues((current) => {
      const next = [...current.flavourIds];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...current, flavourIds: next };
    });
  useEffect(() => { bind?.({ changed, save: () => save() }); });

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    const sizes = values.sizes.map((size) => ({ quantity: Math.floor(Number(size.quantity)), price: Number(size.price) }));
    if (values.enabled) {
      if (!values.name.trim()) return setStatus("Enter a product name");
      if (values.flavourIds.length === 0) return setStatus("Choose at least one flavour");
      if (sizes.length === 0 || sizes.some((size) => !(size.quantity >= 1 && size.quantity <= 99) || !(size.price > 0))) return setStatus("Every size needs a cookie count (1–99) and a price");
      if (new Set(sizes.map((size) => size.quantity)).size !== sizes.length) return setStatus("Each cookie count can only be listed once");
    }
    setStatus("Saving...");
    begin("Saving custom box…");
    const base = existing ?? flavourOptions[0];
    const product = {
      ...(existing ?? {}),
      id: existing?.id ?? `product-custom-${Date.now()}`,
      slug: existing?.slug ?? "",
      name: values.name.trim() || "Build your own box",
      description: existing?.description ?? "Choose your own flavours and build a box that's exactly yours.",
      ingredients: existing?.ingredients ?? "",
      allergens: existing?.allergens ?? "",
      images: existing?.images ?? base?.images ?? [],
      cardImage: existing?.cardImage ?? base?.cardImage ?? base?.images?.[0],
      variants: [...sizes].sort((a, b) => a.quantity - b.quantity).map((size) => ({ id: `box-${size.quantity}`, label: `Box of ${size.quantity}`, quantity: size.quantity, price: size.price })),
      customBox: { flavourIds: values.flavourIds, soldOut: values.soldOut },
    };
    if (!values.enabled && !existing) { finish(); setStatus(""); return; }
    const form = new FormData();
    form.set("product", JSON.stringify(product));
    const response = await fetch("/api/admin/products", { method: "POST", body: form });
    if (!response.ok) {
      finish();
      setStatus((await response.json().catch(() => null))?.error || "Unable to save");
      return;
    }
    const savedProduct: Product = await response.json();
    if (!values.enabled) await fetch("/api/admin/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: savedProduct.id, archived: true }) });
    else if (existing?.archived) await fetch("/api/admin/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: savedProduct.id, archived: false }) });
    onSaved(savedProduct);
    setSaved(JSON.stringify(values));
    setStatus("");
    finish("Changes successfully saved");
  }

  return (
    <form className="admin-promo-settings" onSubmit={save}>
      <div className="admin-promo-fields">
        <label className={`${switchStyles.root} admin-promo-row`}>
          <span>
            <strong>Custom box</strong>
            <small>A product where customers choose their own flavours</small>
          </span>
          <input type="checkbox" role="switch" checked={values.enabled} onChange={(event) => setValues({ ...values, enabled: event.target.checked })} />
          <span className={switchStyles.track} aria-hidden="true" />
        </label>
        {values.enabled && (
          <div className="enquiry-form admin-editor">
            <div className="admin-editor-fields">
              <div className="field admin-custom-name">
                <label htmlFor="custom-box-name">Product name</label>
                <input id="custom-box-name" maxLength={60} value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} />
              </div>
              <>
                <div className="admin-card-pair admin-card-even">
                  <div className={`field${draftErrors.quantity ? " has-error" : ""}`}>
                    <label htmlFor="custom-size-qty">Cookies in box</label>
                    <input id="custom-size-qty" inputMode="numeric" maxLength={2} placeholder="e.g. 8" aria-invalid={!!draftErrors.quantity} value={draft.quantity} onChange={(event) => { setDraftErrors({ ...draftErrors, quantity: undefined }); setDraft({ ...draft, quantity: event.target.value.replace(/\D/g, "").slice(0, 2) }); }} />
                    {draftErrors.quantity && <p className="field-error" role="alert">{draftErrors.quantity}</p>}
                  </div>
                  <div className={`field admin-card-price${draftErrors.price ? " has-error" : ""}`}>
                    <label htmlFor="custom-size-price">Price (AUD)</label>
                    <div className="admin-card-price-input">
                      {draft.price.trim() && <span aria-hidden="true">$</span>}
                      <input id="custom-size-price" inputMode="decimal" maxLength={8} placeholder="0.00" aria-invalid={!!draftErrors.price} value={draft.price} onChange={(event) => {
                        setDraftErrors({ ...draftErrors, price: undefined });
                        const [whole, ...rest] = event.target.value.replace(/[^0-9.]/g, "").split(".");
                        setDraft({ ...draft, price: rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole });
                      }} />
                    </div>
                    {draftErrors.price && <p className="field-error" role="alert">{draftErrors.price}</p>}
                  </div>
                </div>
                {values.sizes.length > 0 && (
                  <ul className="admin-custom-size-list">
                    {[...values.sizes].sort((a, b) => Number(a.quantity) - Number(b.quantity)).map((size) => (
                      <li key={size.quantity}>
                        <strong>Box of {size.quantity}</strong>
                        <span>${Number(size.price).toFixed(2)}</span>
                        <button type="button" aria-label={`Remove box of ${size.quantity}`} onClick={() => setValues({ ...values, sizes: values.sizes.filter((item) => item.quantity !== size.quantity) })}>Remove</button>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="btn btn-light admin-custom-size-add" onClick={addSize}>Add size</button>
              </>
              <div className="field">
                <span id="custom-box-recipe-label">Available recipes</span>
                <PremiumSelect
                  labelId="custom-box-recipe-label"
                  placeholder={recipeChoices.length ? "Add a recipe" : "No more recipes to add"}
                  value=""
                  options={recipeChoices.map((o) => ({ value: o.token, label: o.name }))}
                  onChange={(value) => value && setValues({ ...values, flavourIds: [...values.flavourIds, value] })}
                />
              </div>
              {values.flavourIds.length > 0 && (
                <ul className="admin-custom-size-list">
                  {values.flavourIds.map((id, index) => (
                    <li
                      key={id}
                      className={dragFrom === index ? "is-dragging" : undefined}
                      draggable={dragReady === id}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(index));
                        setTimeout(() => setDragFrom(index), 0);
                      }}
                      onDragEnd={() => { setDragFrom(null); setDragReady(null); }}
                      onDragOver={(event) => {
                        if (dragFrom === null) return;
                        event.preventDefault();
                        if (dragFrom !== index) {
                          moveFlavour(dragFrom, index);
                          setDragFrom(index);
                        }
                      }}
                      onDrop={(event) => { event.preventDefault(); setDragFrom(null); setDragReady(null); }}
                    >
                      <button
                        className="admin-drag-handle"
                        type="button"
                        aria-label={`Reorder ${recipeName(id)}. Use arrow keys to move.`}
                        disabled={values.flavourIds.length <= 1}
                        onPointerDown={() => setDragReady(id)}
                        onPointerUp={() => setDragReady(null)}
                        onKeyDown={(event) => {
                          const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                          if (!offset) return;
                          event.preventDefault();
                          const target = index + offset;
                          if (target < 0 || target >= values.flavourIds.length) return;
                          const list = event.currentTarget.closest("ul");
                          moveFlavour(index, target);
                          requestAnimationFrame(() => list?.querySelectorAll<HTMLButtonElement>(".admin-drag-handle")[target]?.focus());
                        }}
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
                          <circle cx="6" cy="4" r="1.1" /><circle cx="10" cy="4" r="1.1" />
                          <circle cx="6" cy="8" r="1.1" /><circle cx="10" cy="8" r="1.1" />
                          <circle cx="6" cy="12" r="1.1" /><circle cx="10" cy="12" r="1.1" />
                        </svg>
                      </button>
                      <strong>{recipeName(id)}</strong>
                      <button className="admin-custom-remove" type="button" aria-label={`Remove ${recipeName(id)}`} onClick={() => setValues({ ...values, flavourIds: values.flavourIds.filter((item) => item !== id) })}>Remove</button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="field">
                <label id="custom-box-soldout-label">Sold-out flavours</label>
                <PremiumSelect
                  labelId="custom-box-soldout-label"
                  placeholder="Select"
                  value={values.soldOut}
                  options={[
                    { value: "disable", label: "Show as sold out" },
                    { value: "hide", label: "Hide" },
                    { value: "allow", label: "Still allow" },
                  ]}
                  onChange={(value) => setValues({ ...values, soldOut: value === "hide" || value === "allow" ? value : "disable" })}
                />
              </div>
            </div>
          </div>
        )}
      </div>
      {status && status !== "Saving..." && <div className="admin-promo-actions"><span>{status}</span></div>}
    </form>
  );
}

function PromoSettings({
  bind,
  products,
  initial,
  begin,
  finish,
  onSaved,
}: {
  bind?: (api: SaveApi) => void;
  products: Product[];
  initial: Record<string, string>;
  begin: (message: string) => void;
  finish: (message?: string) => void;
  onSaved?: (previous: Record<string, string>, next: Record<string, string>) => void;
}) {
  const pick = (source: Record<string, string>) => ({
    promoEnabled: source.promoEnabled === "true" ? "true" : "false",
    promoProductId: source.promoProductId ?? "",
    promoLabel: source.promoLabel ?? "Limited season",
    promoHeadline: source.promoHeadline ?? "",
    promoBlurb: source.promoBlurb ?? "",
    promoButton: source.promoButton ?? "Order now",
    promoCardLabel: source.promoCardLabel ?? "",
    promoCardDescription: source.promoCardDescription ?? "",
    promoCardPrice: source.promoCardPrice ?? "",
  });
  const [values, setValues] = useState(() => pick(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(pick(initial)));
  const [status, setStatus] = useState("");
  const enabled = values.promoEnabled === "true";
  const changed = JSON.stringify(values) !== saved;
  const set = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));
  useEffect(() => { bind?.({ changed, save: () => save() }); });

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    setStatus("Saving...");
    begin("Saving promo…");
    const next = { ...values, promoProductId: values.promoProductId || products[0]?.id || "" };
    const current = await fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "settings", fields: { ...(current?.fields ?? {}), ...next } }),
    });
    if (response.ok) {
      onSaved?.(JSON.parse(saved), next);
      setValues(next);
      setSaved(JSON.stringify(next));
      setStatus("");
      finish("Changes successfully saved");
      return;
    }
    finish();
    setStatus((await response.json().catch(() => null))?.error || "Unable to save");
  }

  return (
    <form className="admin-promo-settings" onSubmit={save}>
      <div className="admin-promo-fields">
        <label className={`${switchStyles.root} admin-promo-row`}>
          <span>
            <strong>Hero a product</strong>
            <small>Appears above all other products on Homepage and Crumbs listing</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={enabled}
            onChange={(event) =>
              setValues((current) => ({ ...current, promoEnabled: event.target.checked ? "true" : "false", promoProductId: current.promoProductId || products[0]?.id || "" }))
            }
          />
          <span className={switchStyles.track} aria-hidden="true" />
        </label>
        {enabled && (
          <>
            <div className="enquiry-form admin-editor">
              <div className="admin-editor-fields">
                <div className="admin-card-pair admin-card-even">
                <div className="field">
                  <label id="promo-product-label">Product</label>
                  <PremiumSelect
                    labelId="promo-product-label"
                    value={values.promoProductId}
                    options={products.map((product) => ({ value: product.id, label: product.name }))}
                    placeholder="Choose a product"
                    onChange={(value) => set("promoProductId", value)}
                  />
                </div>
                <div className="field admin-card-price">
                  <label htmlFor="promo-card-price">Card price (AUD)</label>
                  <div className="admin-card-price-input">
                    {values.promoCardPrice.trim() && <span aria-hidden="true">$</span>}
                    <input
                      id="promo-card-price"
                      inputMode="decimal"
                      maxLength={8}
                      placeholder="Free"
                      value={values.promoCardPrice}
                      onChange={(event) => {
                        const [whole, ...rest] = event.target.value.replace(/[^0-9.]/g, "").split(".");
                        set("promoCardPrice", rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole);
                      }}
                      onBlur={() => {
                        const amount = Number(values.promoCardPrice);
                        set("promoCardPrice", Number.isFinite(amount) && values.promoCardPrice.trim() ? amount.toFixed(2) : "");
                      }}
                    />
                  </div>
                </div>
                </div>
                <div className="field">
                  <label htmlFor="promo-label">Label</label>
                  <input id="promo-label" maxLength={40} placeholder="Leave blank to hide the label" value={values.promoLabel} onChange={(event) => set("promoLabel", event.target.value)} />
                  <small className="admin-editor-count">{values.promoLabel.length} / 40</small>
                </div>
                <div className="field">
                  <label htmlFor="promo-headline">Headline</label>
                  <input id="promo-headline" maxLength={60} placeholder="Defaults to the product name" value={values.promoHeadline} onChange={(event) => set("promoHeadline", event.target.value)} />
                  <small className="admin-editor-count">{values.promoHeadline.length} / 60</small>
                </div>
                <div className="field">
                  <label htmlFor="promo-blurb">Short description</label>
                  <textarea id="promo-blurb" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={120} placeholder="Leave blank to hide the description" value={values.promoBlurb} onChange={(event) => set("promoBlurb", event.target.value)} />
                  <small className="admin-editor-count">{values.promoBlurb.length} / 120</small>
                </div>
                <div className="field">
                  <label htmlFor="promo-button">Button label</label>
                  <input id="promo-button" maxLength={24} value={values.promoButton} onChange={(event) => set("promoButton", event.target.value)} />
                  <small className="admin-editor-count">{values.promoButton.length} / 24</small>
                </div>
                <div className="field">
                  <label htmlFor="promo-card-label">Card name (hero product only)</label>
                  <input id="promo-card-label" maxLength={60} placeholder="Defaults to Club Crumbie Card" value={values.promoCardLabel} onChange={(event) => set("promoCardLabel", event.target.value)} />
                  <small className="admin-editor-count">{values.promoCardLabel.length} / 60</small>
                </div>
                <div className="field">
                  <label htmlFor="promo-card-description">Card description (hero product only)</label>
                  <textarea id="promo-card-description" className="admin-textarea-lines" style={{ "--lines": 3 } as React.CSSProperties} maxLength={200} placeholder="Defaults to the standard card description" value={values.promoCardDescription} onChange={(event) => set("promoCardDescription", event.target.value)} />
                  <small className="admin-editor-count">{values.promoCardDescription.length} / 200</small>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      {status && status !== "Saving..." && <div className="admin-promo-actions"><span>{status}</span></div>}
    </form>
  );
}

function ProductLayoutSettings({ recipes, products, initial, begin, finish, onPromoSaved, onCustomSaved }: { recipes: { id: string; name: string }[]; products: Product[]; initial: Record<string, string>; begin: (message: string) => void; finish: (message?: string) => void; onPromoSaved: (previous: Record<string, string>, next: Record<string, string>) => void; onCustomSaved: (product: Product) => void }) {
  const promo = useRef<SaveApi | null>(null);
  const custom = useRef<SaveApi | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const sync = () => setDirty(!!(promo.current?.changed || custom.current?.changed));
  async function saveAll() {
    setSaving(true);
    if (promo.current?.changed) await promo.current.save();
    if (custom.current?.changed) await custom.current.save();
    setSaving(false);
  }
  return (
    <div className="admin-promo-settings admin-layout-stack">
      <PromoSettings bind={(api) => { promo.current = api; sync(); }} products={products} initial={initial} begin={begin} finish={finish} onSaved={onPromoSaved} />
      <CustomBoxSettings recipes={recipes} bind={(api) => { custom.current = api; sync(); }} products={products} begin={begin} finish={finish} onSaved={onCustomSaved} />
      <div className="admin-promo-actions">
        <button type="button" className={`btn btn-light${saving ? " btn-loading" : ""}`} disabled={saving || !dirty} onClick={saveAll}>
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          Save changes
        </button>
      </div>
    </div>
  );
}

function LandingHeroSettings({
  products,
  initial,
  begin,
  finish,
  onSaved,
}: {
  products: Product[];
  initial: Record<string, string>;
  begin: (message: string) => void;
  finish: (message?: string) => void;
  onSaved?: (next: Record<string, string>) => void;
}) {
  const pick = (source: Record<string, string>) => ({
    landingProductId: source.landingProductId || (source.promoEnabled === "true" ? source.promoProductId ?? "" : ""),
    promoLanding: source.promoLanding === "false" ? "false" : "true",
    promoPill: source.promoPill ?? "Pickup in Ivanhoe",
    promoLayout: source.promoLayout === "split" || source.promoLayout === "triptych" || source.promoLayout === "countdown" ? source.promoLayout : "collage",
    promoList: source.promoList ?? "",
    heroTimer: source.heroTimer === "false" ? "false" : "true",
    heroImage: source.heroImage ?? "",
    countdownEnabled: source.countdownEnabled === "true" ? "true" : "false",
    countdownDate: source.countdownDate ?? "",
    countdownTime: source.countdownTime ?? "09:00",
    countdownLabel: source.countdownLabel ?? "Next collection drops in",
    countdownNextProductId: source.countdownNextProductId ?? "",
  });
  const [heroFile, setHeroFile] = useState<File | null>(null);
  const heroPreview = useMemo(() => (heroFile ? URL.createObjectURL(heroFile) : ""), [heroFile]);
  const [values, setValues] = useState(() => pick(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(pick(initial)));
  const [status, setStatus] = useState("");
  const changed = JSON.stringify(values) !== saved || heroFile !== null;
  const set = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setStatus("Saving...");
    begin("Saving landing page…");
    const next = { ...values };
    if (heroFile) {
      const upload = new FormData();
      upload.append("files", (await compressReferenceImages([heroFile]))[0]);
      const uploaded = await fetch("/api/admin/gallery", { method: "POST", body: upload });
      const result = await uploaded.json().catch(() => null);
      if (!uploaded.ok || !result?.urls?.[0]) {
        finish();
        setStatus(result?.error || "Unable to upload photo");
        return;
      }
      next.heroImage = result.urls[0];
    }
    const current = await fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "settings", fields: { ...(current?.fields ?? {}), ...next } }),
    });
    if (response.ok) {
      onSaved?.(next);
      setValues(next);
      setHeroFile(null);
      setSaved(JSON.stringify(next));
      setStatus("");
      finish("Changes successfully saved");
      return;
    }
    finish();
    setStatus((await response.json().catch(() => null))?.error || "Unable to save");
  }

  return (
    <form className="admin-promo-settings" onSubmit={save}>
      <div className="admin-promo-fields">
        <div className="enquiry-form admin-editor">
          <div className="admin-editor-fields">
                <div className="admin-promo-group">
                <div className="field">
                  <label id="promo-layout-label">Landing page hero layout</label>
                  <PremiumSelect
                    labelId="promo-layout-label"
                    value={values.promoLanding === "false" ? (values.promoLayout === "countdown" ? "countdown" : "video") : values.promoLayout}
                    options={[
                      { value: "video", label: "Simple logo" },
                      { value: "countdown", label: "Countdown" },
                      { value: "collage", label: "Photo collage" },
                      { value: "split", label: "Split" },
                      { value: "triptych", label: "Centred triptych" },
                    ]}
                    placeholder="Choose a layout"
                    onChange={(layout) => setValues((current) => layout === "video" ? { ...current, promoLanding: "false", promoLayout: "collage" } : layout === "countdown" ? { ...current, promoLanding: "false", promoLayout: "countdown" } : { ...current, promoLanding: "true", promoLayout: layout })}
                  />
                </div>
            <div className="field">
              <label id="landing-product-label">Landing page product</label>
              <PremiumSelect
                labelId="landing-product-label"
                value={values.landingProductId}
                options={products.map((product) => ({ value: product.id, label: product.name }))}
                placeholder="Choose a product"
                disabled={!(values.promoLanding === "true")}
                onChange={(value) => set("landingProductId", value)}
              />
            </div>
            <p className="admin-field-note">Only used by the photo collage, split and triptych layouts. The product needs a photo carousel to appear.</p>
                {values.promoLanding === "true" && values.promoLayout === "collage" && (
                  <AdminSwitch
                    checked={values.heroTimer !== "false"}
                    onChange={(checked) => set("heroTimer", checked ? "true" : "false")}
                    label="Show countdown"
                  />
                )}
                {values.promoLanding === "false" && values.promoLayout === "countdown" && (
                <>
                {(
                  <>
                    <div className="field">
                      <label htmlFor="countdown-label">Countdown label</label>
                      <input id="countdown-label" maxLength={60} placeholder="Leave blank to hide the label" value={values.countdownLabel} onChange={(event) => set("countdownLabel", event.target.value)} />
                      <small className="admin-editor-count">{values.countdownLabel.length} / 60</small>
                    </div>
                    <div className="admin-card-pair admin-card-even">
                      <div className="field">
                        <label htmlFor="countdown-date">Next collection release date</label>
                        <DatePicker id="countdown-date" value={values.countdownDate} onChange={(value) => set("countdownDate", value)} />
                      </div>
                      <div className="field">
                        <label htmlFor="countdown-time">Release time (Melbourne)</label>
                        <TimePicker id="countdown-time" label="Release time" value={values.countdownTime} onChange={(value) => set("countdownTime", value)} />
                      </div>
                    </div>
                    <div className="field">
                      <label id="countdown-next-label">Landing page after countdown</label>
                      <PremiumSelect
                        labelId="countdown-next-label"
                        value={values.countdownNextProductId}
                        options={[{ value: "", label: "Stay on the countdown" }, ...products.map((product) => ({ value: product.id, label: product.name }))]}
                        placeholder="Choose a product"
                        onChange={(value) => set("countdownNextProductId", value)}
                      />
                    </div>
                  </>
                )}
                <div className="field admin-gallery-field">
                  <label htmlFor="promo-hero-image">Background image</label>
                  <p>The photo behind the logo on the landing page.</p>
                  <label className="admin-reference-dropzone admin-gallery-dropzone" htmlFor="promo-hero-image" tabIndex={0}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith("image/"));
                      if (file) setHeroFile(file);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        document.getElementById("promo-hero-image")?.click();
                      }
                    }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                    </svg>
                    <span>Click to upload a photo</span>
                    <small>or drag and drop · JPG, PNG or WebP</small>
                    <input id="promo-hero-image" type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) setHeroFile(file); event.target.value = ""; }} />
                  </label>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={heroPreview || values.heroImage || "/hero-default.jpg"} alt="Background preview" style={{ width: "100%", maxWidth: 320, aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 12, marginTop: 12 }} />
                  {(values.heroImage || heroFile) && (
                    <button type="button" className="text-button" onClick={() => { setHeroFile(null); set("heroImage", ""); }}>Reset to default</button>
                  )}
                </div>
                </>
                )}
                {values.promoLanding === "true" && (
                  <>
                {values.promoLayout === "triptych" && (
                <div className="field">
                  <label htmlFor="promo-pill">Photo label</label>
                  <input id="promo-pill" maxLength={40} placeholder="Leave blank to hide the label" value={values.promoPill} onChange={(event) => set("promoPill", event.target.value)} />
                  <small className="admin-editor-count">{values.promoPill.length} / 40</small>
                </div>
                )}
                {values.promoLayout !== "split" && (
                <div className="field">
                  <label htmlFor="promo-list">List items (one per line)</label>
                  <textarea id="promo-list" className="admin-textarea-lines" style={{ "--lines": 5 } as React.CSSProperties} maxLength={600} placeholder="Leave blank to list the product's box sizes" value={values.promoList} onChange={(event) => set("promoList", event.target.value)} />
                  <small className="admin-editor-count">{values.promoList.length} / 600</small>
                </div>
                )}
                  </>
                )}
                </div>
          </div>
        </div>
      </div>
      <div className="admin-promo-actions">
        <button className={`btn btn-light${status === "Saving..." ? " btn-loading" : ""}`} disabled={status === "Saving..." || !changed}>
          {status === "Saving..." && <span className="btn-spinner" aria-hidden="true" />}
          Save changes
        </button>
        {status && status !== "Saving..." && <span>{status}</span>}
      </div>
    </form>
  );
}

function MessageSettings({
  begin,
  finish,
  initial,
}: {
  begin: (message: string) => void;
  finish: (message?: string) => void;
  initial: Record<string, string>;
}) {
  const pick = (source: Record<string, string>) => ({
    deliverableMessage: source.deliverableMessage ?? "",
    undeliverableMessage: source.undeliverableMessage ?? "",
    addressErrorMessage: source.addressErrorMessage ?? "",
    unavailableMessage: source.unavailableMessage ?? "",
    giftInvalidMessage: source.giftInvalidMessage ?? "",
  });
  const [fields, setFields] = useState(() => pick(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(pick(initial)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const changed = JSON.stringify(fields) !== saved;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    begin("Saving changes…");
    const latest = await fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "settings", fields: { ...(latest?.fields ?? {}), ...fields } }),
    });
    setSaving(false);
    if (response.ok) {
      setSaved(JSON.stringify(fields));
      finish("Changes successfully saved");
      return;
    }
    finish();
    setError((await response.json().catch(() => null))?.error || "Unable to save");
  }

  return (
    <form className="enquiry-form admin-editor admin-card-settings" onSubmit={save}>
      <div className="admin-editor-fields">
        <div className="field">
          <label htmlFor="deliverable-message">Postcode is deliverable (use {"{postcode}"} to show it)</label>
          <textarea id="deliverable-message" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={200} placeholder={defaultDeliverableMessage} value={fields.deliverableMessage ?? ""} onChange={(event) => setFields({ ...fields, deliverableMessage: event.target.value })} />
          <small className="admin-editor-count">{(fields.deliverableMessage ?? "").length} / 200</small>
        </div>
        <div className="field">
          <label htmlFor="undeliverable-message">Postcode is outside the delivery area</label>
          <textarea id="undeliverable-message" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={200} placeholder={defaultUndeliverableMessage} value={fields.undeliverableMessage ?? ""} onChange={(event) => setFields({ ...fields, undeliverableMessage: event.target.value })} />
          <small className="admin-editor-count">{(fields.undeliverableMessage ?? "").length} / 200</small>
        </div>
        <div className="field">
          <label htmlFor="address-error-message">Delivery address not found</label>
          <textarea id="address-error-message" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={200} placeholder={defaultAddressErrorMessage} value={fields.addressErrorMessage ?? ""} onChange={(event) => setFields({ ...fields, addressErrorMessage: event.target.value })} />
          <small className="admin-editor-count">{(fields.addressErrorMessage ?? "").length} / 200</small>
        </div>
        <div className="field">
          <label htmlFor="unavailable-message">Product or box size unavailable</label>
          <textarea id="unavailable-message" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={200} placeholder={defaultUnavailableMessage} value={fields.unavailableMessage ?? ""} onChange={(event) => setFields({ ...fields, unavailableMessage: event.target.value })} />
          <small className="admin-editor-count">{(fields.unavailableMessage ?? "").length} / 200</small>
        </div>
        <div className="field">
          <label htmlFor="gift-invalid-message">Gift card code not valid</label>
          <textarea id="gift-invalid-message" className="admin-textarea-lines" style={{ "--lines": 2 } as React.CSSProperties} maxLength={200} placeholder={defaultGiftInvalidMessage} value={fields.giftInvalidMessage ?? ""} onChange={(event) => setFields({ ...fields, giftInvalidMessage: event.target.value })} />
          <small className="admin-editor-count">{(fields.giftInvalidMessage ?? "").length} / 200</small>
        </div>
      </div>
      <div className="admin-editor-actions">
        <button className={`btn btn-light${saving ? " btn-loading" : ""}`} disabled={saving || !changed}>
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          Save changes
        </button>
        {error && <span>{error}</span>}
      </div>
    </form>
  );
}

function AdminAccordion({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="admin-accordion">
      <summary>
        <h3>{title}</h3>
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" /></svg>
      </summary>
      <div className="admin-accordion-body">{children}</div>
    </details>
  );
}

function ContentEditor({
  moduleName,
  begin,
  finish,
}: {
  moduleName: string;
  begin: (message: string) => void;
  finish: (message?: string) => void;
}) {
  const [content, setContent] = useState<Content>(() => emptyContent(moduleName));
  const [savedContent, setSavedContent] = useState(() => JSON.stringify(emptyContent(moduleName)));
  const [contentStatus, setContentStatus] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [draggedEnquiryType, setDraggedEnquiryType] = useState<number | null>(null);
  const [popupFile, setPopupFile] = useState<File | null>(null);
  const popupPreview = useMemo(() => (popupFile ? URL.createObjectURL(popupFile) : ""), [popupFile]);
  const subSections = moduleName === "homepage"
    ? [
        { id: "newsletter", title: "Newsletter", prefix: "newsletter" },
        { id: "popup", title: "First-visit pop-up", prefix: "popup" },
      ].map((section) => ({ ...section, keys: contentModules.homepage.fields.filter((field) => field.key.startsWith(section.prefix)).map((field) => field.key) }))
    : [];
  const subKeys = subSections.flatMap((section) => section.keys);
  const savedFields: Record<string, string> = (JSON.parse(savedContent) as Content).fields || {};
  const pick = (fields: Record<string, string>, keys: string[]) => Object.fromEntries(keys.map((key) => [key, fields[key] ?? ""]));
  const mainKeys = (fields: Record<string, string>) => Object.keys(fields).filter((key) => !subKeys.includes(key));
  const sectionChanged = (keys: string[]) => (keys.includes("popupImage") && popupFile !== null) || JSON.stringify(pick(content.fields, keys)) !== JSON.stringify(pick(savedFields, keys));
  const contentChanged = subKeys.length
    ? JSON.stringify(pick(content.fields, mainKeys(content.fields))) !== JSON.stringify(pick(savedFields, mainKeys(savedFields))) || JSON.stringify({ ...content, fields: {} }) !== JSON.stringify({ ...JSON.parse(savedContent), fields: {} })
    : JSON.stringify(content) !== savedContent;

  useEffect(() => {
    let active = true;
    void (async () => {
      const response = await fetch(`/api/admin/content?module=${encodeURIComponent(moduleName)}`).catch(() => null);
      const saved = response?.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      const next: Content = saved?.fields
        ? {
            ...mergeContent(moduleName, saved.fields),
            sections: saved.sections || emptyContent(moduleName).sections,
            removedFields: saved.removedFields || emptyContent(moduleName).removedFields,
          }
        : emptyContent(moduleName);
      setContent(next);
      setSavedContent(JSON.stringify(next));
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [moduleName]);

  const optionalPolicySections = [
    { number: 5, headingKey: "allergenHeading", bodyKey: "allergenCopy" },
    { number: 6, headingKey: "enquiryHeading", bodyKey: "enquiryCopy" },
  ] as const;

  function renderContentField(field: ContentField) {
    const value = content.fields[field.key] || "";
    const id = `content-${moduleName.replace(/\s+/g, "-")}-${field.key}`;
    const update = (next: string) => setContent({ ...content, fields: { ...content.fields, [field.key]: next } });

    if (field.options) {
      return (
        <div className="field admin-content-select" key={field.key}>
          <label id={id}>{field.label}</label>
          <PremiumSelect
            labelId={id}
            value={value || field.options[0].value}
            options={field.options}
            placeholder="Choose a section"
            onChange={update}
          />
        </div>
      );
    }

    if (field.image) {
      return (
        <div className="field admin-gallery-field" key={field.key}>
          <label htmlFor={id}>{field.label}</label>
          <label className="admin-reference-dropzone admin-gallery-dropzone" htmlFor={id} tabIndex={0}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith("image/"));
              if (file) setPopupFile(file);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.getElementById(id)?.click();
              }
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
            </svg>
            <span>Click to upload a photo</span>
            <small>or drag and drop · JPG, PNG or WebP</small>
            <input id={id} type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) setPopupFile(file); event.target.value = ""; }} />
          </label>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={popupPreview || value || "/subscribe-popup.jpg"} alt="Pop-up preview" style={{ width: "100%", maxWidth: 320, aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 12, marginTop: 12 }} />
          {(value || popupFile) && (
            <button type="button" className="text-button" onClick={() => { setPopupFile(null); update(""); }}>Reset to default</button>
          )}
        </div>
      );
    }

    return (
      <div className={field.key === "heroSecondaryLabel" || field.key === "dimBody" || field.key === "dimWeight" || field.key === "stepThreeBody" ? "field admin-field-break" : "field"} key={field.key}>
        <label htmlFor={id}>{field.label}</label>
        {field.multiline || field.maxLength > 60 ? (
          <textarea
            id={id}
            onKeyDown={field.multiline ? undefined : (event) => { if (event.key === "Enter") event.preventDefault(); }}
            rows={field.multiline ? (field.rows ?? 5) : 2}
            className={field.rows || !field.multiline ? "admin-textarea-compact" : "admin-textarea-lines"}
            style={field.rows || !field.multiline ? undefined : ({ "--lines": Math.min(8, Math.max(2, Math.ceil(field.maxLength / 90))) } as React.CSSProperties)}
            maxLength={field.maxLength}
            value={value}
            onChange={(event) => update(event.target.value)}
          />
        ) : (
          <input id={id} maxLength={field.maxLength} value={value} onChange={(event) => update(event.target.value)} />
        )}
        <small className="admin-editor-count">{`${value.length} / ${field.maxLength}`}</small>
      </div>
    );
  }

  async function saveContent(event: React.FormEvent, sectionKeys?: string[]) {
    event.preventDefault();
    let pendingFields = content.fields;
    if (popupFile && sectionKeys?.includes("popupImage")) {
      setContentStatus("Saving...");
      begin("Saving changes…");
      const upload = new FormData();
      upload.append("files", (await compressReferenceImages([popupFile]))[0]);
      const uploaded = await fetch("/api/admin/gallery", { method: "POST", body: upload });
      const result = await uploaded.json().catch(() => null);
      if (!uploaded.ok || !result?.urls?.[0]) {
        finish();
        setContentStatus(result?.error || "Unable to upload photo");
        return;
      }
      pendingFields = { ...content.fields, popupImage: result.urls[0] };
      setContent({ ...content, fields: pendingFields });
    }
    const fieldsToSave = subKeys.length
      ? sectionKeys
        ? { ...savedFields, ...pick(pendingFields, sectionKeys) }
        : { ...content.fields, ...pick(savedFields, subKeys) }
      : content.fields;
    const contentModule = contentModules[moduleName];
    if (
      contentModule.fields.some((field) => (content.fields[field.key] || "").length > field.maxLength) ||
      (moduleName === "faqs" && (content.sections || []).some((section) => section.body.length > policyBodyMaxChars))
    ) {
      setContentStatus("Shorten the highlighted field before saving");
      return;
    }
    setContentStatus("Saving...");
    begin("Saving changes…");
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: moduleName,
        fields: fieldsToSave,
        sections: content.sections,
        removedFields: content.removedFields,
      }),
    });
    if (response.ok) {
      setSavedContent(JSON.stringify(subKeys.length ? { ...JSON.parse(savedContent), fields: fieldsToSave } : content));
      setPopupFile(null);
      setContentStatus("");
      finish("Changes successfully saved");
      return;
    }
    finish();
    setContentStatus((await response.json().catch(() => null))?.error || "Unable to save");
  }

  if (!loaded) return <CrumbLoader />;

  return (
        <>
          <form className="enquiry-form admin-editor" onSubmit={saveContent}>
            {subSections.length > 0 && <div className="admin-template-editor-heading admin-section-subheading"><h2>Content</h2></div>}
            <div className="admin-editor-fields">
              {contentModules[moduleName].fields
                .filter(
                  (field) =>
                    !subKeys.includes(field.key) &&
                    !(moduleName === "homepage" && (content.fields.homeSection || "steps") === "dimensions" && /^(howTitle|step(One|Two|Three)(Title|Body))$/.test(field.key)) &&
                    !(moduleName === "homepage" && (content.fields.homeSection || "steps") !== "dimensions" && /^dim(Heading|Body)$/.test(field.key)) &&
                    !(moduleName === "faqs" &&
                    (content.removedFields || []).includes(field.key)) &&
                    !(moduleName === "faqs" &&
                    optionalPolicySections.some(
                      (section) =>
                        field.key === section.headingKey ||
                        field.key === section.bodyKey,
                    )),
                )
                .map(renderContentField)}
              {moduleName === "contact us" && (() => {
                const types = (content.fields.enquiryTypes ?? defaultEnquiryTypes.join("\n")).split("\n");
                const setTypes = (next: string[]) =>
                  setContent({ ...content, fields: { ...content.fields, enquiryTypes: next.join("\n") } });
                const moveType = (from: number, to: number) => {
                  if (from === to || to < 0 || to >= types.length) return;
                  const next = [...types];
                  const [moved] = next.splice(from, 1);
                  next.splice(to, 0, moved);
                  setTypes(next);
                };
                return (
                  <div className="admin-enquiry-types">
                    <div className="admin-enquiry-types-heading">
                      <h3>Enquiry types</h3>
                      <button
                        className="text-button admin-add-text-button"
                        type="button"
                        onClick={(event) => {
                          const container = event.currentTarget.closest(".admin-enquiry-types");
                          setTypes([...types, ""]);
                          requestAnimationFrame(() => {
                            const inputs = container?.querySelectorAll<HTMLInputElement>("tbody input");
                            const input = inputs?.[inputs.length - 1];
                            if (!input) return;
                            input.scrollIntoView({ behavior: "smooth", block: "center" });
                            input.focus({ preventScroll: true });
                          });
                        }}
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" /></svg>
                        Add enquiry type
                      </button>
                    </div>
                    <table className="table admin-enquiry-table">
                      <tbody>
                        {types.map((type, index) => (
                          <tr
                            key={`enquiry-type-${index}`}
                            className={draggedEnquiryType === index ? "is-dragging" : undefined}
                            onDragOver={(event) => {
                              if (draggedEnquiryType === null) return;
                              event.preventDefault();
                              if (draggedEnquiryType !== index) {
                                moveType(draggedEnquiryType, index);
                                setDraggedEnquiryType(index);
                              }
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              setDraggedEnquiryType(null);
                            }}
                          >
                            <td className="admin-enquiry-handle-cell">
                              <button
                                className="admin-drag-handle"
                                type="button"
                                draggable
                                aria-label={`Reorder ${type || "enquiry type"}. Use arrow keys to move.`}
                                disabled={types.length <= 1}
                                onDragStart={(event) => {
                                  const row = event.currentTarget.closest("tr");
                                  if (row) event.dataTransfer.setDragImage(row, 24, row.offsetHeight / 2);
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", String(index));
                                  setDraggedEnquiryType(index);
                                }}
                                onDragEnd={() => setDraggedEnquiryType(null)}
                                onKeyDown={(event) => {
                                  const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                                  if (!offset) return;
                                  event.preventDefault();
                                  const target = index + offset;
                                  if (target < 0 || target >= types.length) return;
                                  const tbody = event.currentTarget.closest("tbody");
                                  moveType(index, target);
                                  requestAnimationFrame(() =>
                                    tbody?.querySelectorAll<HTMLButtonElement>(".admin-drag-handle")[target]?.focus(),
                                  );
                                }}
                              >
                                <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
                                  <circle cx="6" cy="4" r="1.1" />
                                  <circle cx="10" cy="4" r="1.1" />
                                  <circle cx="6" cy="8" r="1.1" />
                                  <circle cx="10" cy="8" r="1.1" />
                                  <circle cx="6" cy="12" r="1.1" />
                                  <circle cx="10" cy="12" r="1.1" />
                                </svg>
                              </button>
                            </td>
                            <td>
                              <input
                                aria-label={`Enquiry type ${index + 1}`}
                                maxLength={enquiryTypeMaxLength}
                                placeholder="Enquiry type name"
                                value={type}
                                onBlur={(event) => {
                                  if (!event.target.value.trim() && types.length > 1) {
                                    setTypes(types.filter((_, itemIndex) => itemIndex !== index));
                                  }
                                }}
                                onChange={(event) =>
                                  setTypes(types.map((item, itemIndex) => (itemIndex === index ? event.target.value.replace(/\n/g, " ") : item)))
                                }
                              />
                            </td>
                            <td className="admin-enquiry-tag-cell">
                              {index === 0 ? <span className="admin-default-tag">Default</span> : null}
                            </td>
                            <td className="admin-table-action">
                              <button
                                className="text-button"
                                type="button"
                                disabled={types.length <= 1}
                                onClick={() => setTypes(types.filter((_, itemIndex) => itemIndex !== index))}
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
              {moduleName === "faqs" &&
                optionalPolicySections
                  .filter(
                    (section) =>
                      !(content.removedFields || []).includes(section.headingKey) &&
                      !(content.removedFields || []).includes(section.bodyKey),
                  )
                  .map((section) => {
                    const headingField = contentModules.faqs.fields.find(
                      (field) => field.key === section.headingKey,
                    );
                    const bodyField = contentModules.faqs.fields.find(
                      (field) => field.key === section.bodyKey,
                    );
                    if (!headingField || !bodyField) return null;
                    return (
                      <section
                        className="admin-policy-editor-section"
                        key={`policy-section-${section.number}`}
                      >
                        <div className="admin-policy-editor-section-heading">
                          <h3>Question {section.number}</h3>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() =>
                              setContent({
                                ...content,
                                removedFields: [
                                  ...(content.removedFields || []),
                                  section.headingKey,
                                  section.bodyKey,
                                ],
                              })
                            }
                          >
                            Remove question
                          </button>
                        </div>
                        {renderContentField(headingField)}
                        {renderContentField(bodyField)}
                      </section>
                    );
                  })}
              {moduleName === "faqs" && (
                <div className="admin-modal admin-policy-sections">
                  <div className="admin-policy-sections-heading">
                    <div className="admin-modal-header">
                      <h2>Add question</h2>
                      <label
                        className="btn btn-light admin-policy-close"
                        htmlFor="policy-modal-toggle"
                        aria-label="Close modal"
                        title="Close"
                      >
                          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                            <path d="m5 5 10 10M15 5 5 15" />
                          </svg>
                      </label>
                    </div>
                    </div>
                  {(content.sections && content.sections.length
                    ? content.sections
                    : [{ heading: "", body: "" }]
                  ).map((section, index) => (
                    <div
                      className="admin-policy-section"
                      key={`policy-section-${index}`}
                    >
                      <h3>Question {index + 7}</h3>
                      <div className="field">
                        <label htmlFor={`policy-section-heading-${index}`}>
                          Question
                        </label>
                        <input
                          id={`policy-section-heading-${index}`}
                          maxLength={80}
                          value={section.heading}
                          onChange={(event) =>
                            setContent({
                              ...content,
                              sections: (content.sections &&
                              content.sections.length
                                ? content.sections
                                : [{ heading: "", body: "" }]
                              ).map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, heading: event.target.value }
                                  : item,
                              ),
                            })
                          }
                        />
                        <small className="admin-editor-count">
                          {section.heading.length} / 80
                        </small>
                      </div>
                      <div className="field">
                        <label htmlFor={`policy-section-body-${index}`}>
                          Answer
                        </label>
                        <textarea
                          id={`policy-section-body-${index}`}
                          rows={5}
                          className="admin-textarea-body"
                          maxLength={policyBodyMaxChars}
                          value={section.body}
                          onChange={(event) =>
                            setContent({
                              ...content,
                              sections: (content.sections &&
                              content.sections.length
                                ? content.sections
                                : [{ heading: "", body: "" }]
                              ).map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, body: event.target.value }
                                  : item,
                              ),
                            })
                          }
                        />
                        <small className="admin-editor-count">
                          {section.body.length} / {policyBodyMaxChars}
                        </small>
                      </div>
                    </div>
                  ))}
                  <div className="admin-modal-actions">
                    <button
                      className="btn btn-light"
                      type="button"
                      onClick={() =>
                        setContent({
                          ...content,
                          sections: [
                            ...(content.sections || []),
                            { heading: "", body: "" },
                          ],
                        })
                      }
                    >
                      Add another question
                    </button>
                    <button
                      className="btn btn-dark"
                      type="submit"
                      disabled={contentStatus === "Saving..." || (content.sections && content.sections.length ? content.sections : [{ heading: "", body: "" }]).some((item) => !item.heading.trim() || !item.body.trim())}
                      onClick={() => {
                        const toggle = document.getElementById("policy-modal-toggle") as HTMLInputElement | null;
                        if (toggle) toggle.checked = false;
                      }}
                    >
                      Save question
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="admin-editor-actions">
              <button
                className={`btn btn-light${
                  contentStatus === "Saving..." ? " btn-loading" : ""
                }`}
                disabled={contentStatus === "Saving..." || !contentChanged}
              >
                {contentStatus === "Saving..." && (
                  <span className="btn-spinner" aria-hidden="true" />
                )}
                Save changes
              </button>
              {contentStatus && contentStatus !== "Saving..." && (
                <span>{contentStatus}</span>
              )}
              {moduleName === "faqs" && (
                <>
                  <input id="policy-modal-toggle" type="checkbox" hidden />
                  <label className="btn btn-dark admin-policy-open" htmlFor="policy-modal-toggle">
                    Add question
                  </label>
                </>
              )}
            </div>
          </form>
          {subSections.map((section) => (
            <Fragment key={section.id}>
              <hr className="admin-accordion-divider" />
              <form className="enquiry-form admin-editor" onSubmit={(event) => void saveContent(event, section.keys)}>
                <div className="admin-template-editor-heading admin-section-subheading"><h2>{section.title}</h2></div>
                <div className="admin-editor-fields">
                  {contentModules.homepage.fields.filter((field) => section.keys.includes(field.key)).map(renderContentField)}
                </div>
                <div className="admin-editor-actions">
                  <button className={`btn btn-light${contentStatus === "Saving..." ? " btn-loading" : ""}`} disabled={contentStatus === "Saving..." || !sectionChanged(section.keys)}>
                    {contentStatus === "Saving..." && <span className="btn-spinner" aria-hidden="true" />}
                    Save changes
                  </button>
                </div>
              </form>
            </Fragment>
          ))}
        </>
  );
}

function isGiftOnlyOrder(order: Order) {
  const lines = order.lines ?? [];
  return lines.length > 0 && lines.every((line) => line.fulfilment === ("gift" as string) && !line.giftPhysical);
}

function isOrderDone(order: Order) {
  return isGiftOnlyOrder(order) || !!(order.completedAt || order.pickedUpAt || order.deliveredAt);
}

export default function AdminDashboard() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const authLoading = checkingSession || (!data && signingIn);
  useEffect(() => {
    if (!authLoading) return;
    const { overflow } = document.body.style;
    const html = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    window.scrollTo(0, 0);
    return () => {
      document.body.style.overflow = overflow;
      document.documentElement.style.overflow = html;
    };
  }, [authLoading]);
  const [tab, setTab] = useState("dashboard");
  useEffect(() => {
    const group = adminNavGroups.find((g) => g.items.includes(tab));
    if (group) setOpenGroups((open) => (open.includes(group.label) ? open : [...open, group.label]));
  }, [tab]);
  const [content, setContent] = useState<Content>({ fields: {} });
  const [savedContent, setSavedContent] = useState(() => JSON.stringify({ fields: {} }));
  const [contentStatus, setContentStatus] = useState("");
  const [config, setConfig] = useState<Config | null>(null);
  const [managedPickupDates, setManagedPickupDates] =
    useState<PickupDate[]>(catalogPickupDates);
  const [newPickupDate, setNewPickupDate] = useState(() =>
    firstSaturdayOfNextMonth(),
  );
  const [newPickupStart, setNewPickupStart] = useState(DEFAULT_PICKUP_START);
  const [newPickupEnd, setNewPickupEnd] = useState(DEFAULT_PICKUP_END);
  const [pickupFormKey, setPickupFormKey] = useState(0);
  const [pickupDateStatus, setPickupDateStatus] = useState("");
  const [pickupFieldErrors, setPickupFieldErrors] = useState<
    Record<string, string>
  >({});
  const [adminNotice, setAdminNotice] = useState("");
  const [dismissedEnquiryIds, setDismissedEnquiryIds] = useState<Set<string> | null>(readDismissedEnquiryIds);
  const knownEnquiryIds = useRef<Set<string> | null>(null);
  const pageContentRef = useRef<HTMLDivElement>(null);
  const [accordionsAllOpen, setAccordionsAllOpen] = useState(false);
  const syncAccordionsOpen = () => {
    const items = Array.from(pageContentRef.current?.querySelectorAll<HTMLDetailsElement>("details.admin-accordion") || []);
    setAccordionsAllOpen(items.length > 0 && items.every((d) => d.open));
  };
  const toggleAccordions = () => {
    const items = Array.from(pageContentRef.current?.querySelectorAll<HTMLDetailsElement>("details.admin-accordion") || []);
    items.forEach((d, i) => {
      d.style.setProperty("--accordion-delay", `${i * 55}ms`);
      d.open = !accordionsAllOpen;
    });
    window.setTimeout(() => items.forEach((d) => d.style.removeProperty("--accordion-delay")), items.length * 55 + 600);
    syncAccordionsOpen();
  };
  useEffect(() => {
    const node = pageContentRef.current;
    if (!node) return;
    node.addEventListener("toggle", syncAccordionsOpen, true);
    return () => node.removeEventListener("toggle", syncAccordionsOpen, true);
  }, [tab]);
  const tabRef = useRef(tab);
  const [adminNoticeLeaving, setAdminNoticeLeaving] = useState(false);
  const [adminBusyMessage, setAdminBusyMessage] = useState("");
  const [pickupDatePendingRemoval, setPickupDatePendingRemoval] =
    useState<PickupDate | null>(null);
  const [extendingDate, setExtendingDate] = useState<PickupDate | null>(null);
  const [closingDate, setClosingDate] = useState<PickupDate | null>(null);
  const [closingSaving, setClosingSaving] = useState(false);
  const [extendDate, setExtendDate] = useState("");
  const [extendTime, setExtendTime] = useState("10:00");
  const [extendErrors, setExtendErrors] = useState<{ date?: string; time?: string }>({});
  const [extendingSaving, setExtendingSaving] = useState(false);
  const [viewOrderId, setViewOrderId] = useState<string | null>(null);
  const [orderMenuId, setOrderMenuId] = useState<string | null>(null);
  const [invoicingOrderId, setInvoicingOrderId] = useState<string | null>(null);
  const [fulfilledOrder, setFulfilledOrder] = useState<Order | null>(null);
  const [fulfilledEmail, setFulfilledEmail] = useState("");
  const [fulfilledTracking, setFulfilledTracking] = useState("");
  const [fulfilledCompleting, setFulfilledCompleting] = useState(false);
  const [fulfilledSendEmail, setFulfilledSendEmail] = useState(true);
  const [fulfilledError, setFulfilledError] = useState("");
  const [fulfilledSending, setFulfilledSending] = useState(false);
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [trackingValue, setTrackingValue] = useState("");
  const [trackingError, setTrackingError] = useState("");
  const [trackingBusy, setTrackingBusy] = useState<"" | "scan" | "save">("");
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoiceEmail, setInvoiceEmail] = useState("");
  const [invoiceDue, setInvoiceDue] = useState("");
  const [dueCalOpen, setDueCalOpen] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");
  const [emailingOrderId, setEmailingOrderId] = useState<string | null>(null);
  const [bulkSelecting, setBulkSelecting] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTemplate, setBulkTemplate] = useState<"fulfilled" | "custom">("fulfilled");
  const [bulkSubject, setBulkSubject] = useState("");
  const [bulkMessage, setBulkMessage] = useState("Hi {{customerName}},\n\n\n\nThanks,\nClub Crumbie");
  const [bulkError, setBulkError] = useState("");
  const [bulkSending, setBulkSending] = useState(false);
  const [orderEmailSubject, setOrderEmailSubject] = useState("");
  const [orderEmailMessage, setOrderEmailMessage] = useState("");
  const [orderEmailError, setOrderEmailError] = useState("");
  const [sendingOrderEmail, setSendingOrderEmail] = useState(false);
  const [blockedPickupDateRemoval, setBlockedPickupDateRemoval] = useState<{
    pickupDate: PickupDate;
    orderCount: number;
  } | null>(null);
  const [removingPickupDateId, setRemovingPickupDateId] = useState("");
  const [replyingEnquiry, setReplyingEnquiry] = useState<Enquiry | null>(null);
  const [replySubject, setReplySubject] = useState(DEFAULT_REPLY_SUBJECT);
  const [replyMessage, setReplyMessage] = useState("");
  const replyRequest = useRef<{ body: string; id: string } | null>(null);
  const [replyError, setReplyError] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingEnquiryId, setUpdatingEnquiryId] = useState<string | null>(null);
  const [enquiryMenuId, setEnquiryMenuId] = useState<string | null>(null);
  const [enquiryPendingDeletion, setEnquiryPendingDeletion] = useState<Enquiry | null>(null);
  const [orderCollectionFilter, setOrderCollectionFilter] = useState("all");
  const [orderCardFilter, setOrderCardFilter] = useState("all");
  const [orderGiftFilter, setOrderGiftFilter] = useState("all");
  const [orderAddressFilter, setOrderAddressFilter] = useState("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [orderPaymentFilter, setOrderPaymentFilter] = useState("all");
  const [orderEmailFilter, setOrderEmailFilter] = useState("all");
  const [enquiryTypeFilter, setEnquiryTypeFilter] = useState("all");
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState("all");
  const [enquirySort, setEnquirySort] = useState("newest");
  const [deletingEnquiryId, setDeletingEnquiryId] = useState<string | null>(null);
  const [orderQuery, setOrderQuery] = useState("");
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [orderPendingDeletion, setOrderPendingDeletion] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [pickupFilter, setPickupFilter] = useState<PickupFilter>("open");
  const [dragStopId, setDragStopId] = useState<string | null>(null);
  const [dragOverStopId, setDragOverStopId] = useState<string | null>(null);
  const [scheduleStatusFilter, setScheduleStatusFilter] = useState("all");
  const [productionDate, setProductionDate] = useState("all");
  const [scheduleFilter, setScheduleFilter] = useState<"all" | "current" | "past">("current");
  const [managedDeliveryDates, setManagedDeliveryDates] = useState<PickupDate[]>([]);
  const deliveryTab = tab === "delivery windows";
  const dateNoun = deliveryTab ? "delivery" : "pickup";
  const managedDates = deliveryTab ? managedDeliveryDates : managedPickupDates;
  const setManagedDates = deliveryTab ? setManagedDeliveryDates : setManagedPickupDates;
  const [managedProducts, setManagedProducts] = useState<Product[]>(products);
  const [archivedProducts, setArchivedProducts] = useState<Product[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [cardSettings, setCardSettings] = useState<Record<string, string> | null>(null);
  const deliveryOn = cardSettings ? deliveryFrom(cardSettings).enabled : false;
  const [productStatus, setProductStatus] = useState("");
  const [productFieldErrors, setProductFieldErrors] = useState<
    Record<string, string>
  >({});
  const [newProduct, setNewProduct] = useState({
    name: "",
    description: "",
    ingredients: defaultProductIngredients,
    allergens: defaultProductAllergens,
    price1: "",
    price4: "",
    price6: "",
    price12: "",
    customQty: "",
    customPrice: "",
    boxRecipes: {} as Record<string, { recipeId: string; quantity: string }[]>,
  });
  const [productKind, setProductKind] = useState<"single" | "collection" | "custom">("single");
  const [customFlavourIds, setCustomFlavourIds] = useState<string[]>([]);
  const [customSoldOut, setCustomSoldOut] = useState<"disable" | "hide" | "allow">("disable");
  const [singleRecipeId, setSingleRecipeId] = useState("");
  const [recipeOptions, setRecipeOptions] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/admin/recipes").then((res) => (res.ok ? res.json() : null)).then((data) => { if (data?.recipes) setRecipeOptions(data.recipes.map((r: { id: string; name: string }) => ({ id: r.id, name: r.name }))); }).catch(() => {});
  }, []);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const [heroMode, setHeroMode] = useState<"cookie" | "carousel" | "dimensions">("cookie");
  const [hideGallery, setHideGallery] = useState(false);
  const [heroImages, setHeroImages] = useState<string[]>([]);
  const [heroWeight, setHeroWeight] = useState("");
  const [heroFiles, setHeroFiles] = useState<File[]>([]);
  const [heroDragActive, setHeroDragActive] = useState(false);
  const [cardImage, setCardImage] = useState("");
  const [cardFile, setCardFile] = useState<File | null>(null);
  const [cardDragActive, setCardDragActive] = useState(false);
  const addCardFile = (picked: File[]) => {
    const file = picked.find((item) => item.type.startsWith("image/"));
    if (file) setCardFile(file);
  };
  const addHeroFiles = (picked: File[]) =>
    setHeroFiles((current) => [...current, ...picked.filter((file) => file.type.startsWith("image/"))]);
  const [referenceImageFiles, setReferenceImageFiles] = useState<File[]>([]);
  const [referenceDropActive, setReferenceDropActive] = useState(false);
  const [imageDirection, setImageDirection] = useState("");
  const [generatedImageCount, setGeneratedImageCount] = useState<number>(RECOMMENDED_IMAGE_COUNT);
  const [generationStatus, setGenerationStatus] = useState("");
  const [generationProgress, setGenerationProgress] = useState({ done: 0, total: 0 });
  const [descriptionStatus, setDescriptionStatus] = useState("");
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [emailTemplateKey, setEmailTemplateKey] = useState<string | null>(null);
  const [giftEmailPhotos, setGiftEmailPhotos] = useState<string[]>([]);
  useEffect(() => {
    if (emailTemplateKey !== "gift") return;
    let cancelled = false;
    fetch("/api/admin/content?module=settings").then((r) => (r.ok ? r.json() : null)).then((data) => {
      if (cancelled) return;
      let saved: string[] = [];
      try {
        const parsed = JSON.parse(data?.fields?.giftImages || "[]");
        if (Array.isArray(parsed)) saved = parsed.filter((image): image is string => typeof image === "string" && image.length > 0);
      } catch {}
      setGiftEmailPhotos(saved);
    }).catch(() => null);
    return () => { cancelled = true; };
  }, [emailTemplateKey]);
  const [viewingEnquiryId, setViewingEnquiryId] = useState<string | null>(null);
  const [savedProduct, setSavedProduct] = useState<string | null>(null);
  const contentChanged = JSON.stringify(content) !== savedContent;
  const productChanged =
    !editingProductId || JSON.stringify({ newProduct, productKind, customFlavourIds, customSoldOut, singleRecipeId, productImages, galleryImages, galleryFiles: galleryFiles.map((file) => file.name + file.size), heroMode, heroWeight, hideGallery, heroImages, heroFiles: heroFiles.map((file) => file.name + file.size), cardImage, cardFile: cardFile ? cardFile.name + cardFile.size : "" }) !== savedProduct;

  function loadContent(next: Content) {
    setContent(next);
    setSavedContent(JSON.stringify(next));
  }

  function receiveDashboard(next: Data) {
    setData(next);
    const enquiries = ((next as { enquiries?: Enquiry[] }).enquiries ?? []).filter((enquiry) => enquiry.id);
    const known = knownEnquiryIds.current;
    knownEnquiryIds.current = new Set([...(known ?? []), ...enquiries.map((enquiry) => enquiry.id as string)]);
    if (!known) return;
    const fresh = enquiries.filter((enquiry) => !known.has(enquiry.id as string));
    if (!fresh.length) return;
    const latest = fresh[0];
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("New Club Crumbie enquiry", {
          body: `${latest.name || "A customer"}: ${(latest.request || "").slice(0, 120)}`,
          icon: "/favicon.ico",
        });
      } catch {}
    }
  }

  const [composingNewsletter, setComposingNewsletter] = useState(false);
  const [composingGift, setComposingGift] = useState(false);
  const [composingDiscount, setComposingDiscount] = useState(false);
  const [composingRecipe, setComposingRecipe] = useState(false);
  const [composingIngredient, setComposingIngredient] = useState(false);
  const [composingDrop, setComposingDrop] = useState(false);

  async function fetchProductsWithRetry() {
    let response = await fetch("/api/admin/products", { cache: "no-store" });
    for (let attempt = 0; attempt < 3 && !response.ok && response.status !== 401; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      response = await fetch("/api/admin/products", { cache: "no-store" });
    }
    return response;
  }

  async function loadAdminResources() {
    const [
      dashboardResult,
      configResult,
      pickupDatesResult,
      deliveryDatesResult,
      productsResult,
      cardSettingsResult,
    ] = await Promise.allSettled([
      fetch("/api/admin/dashboard"),
      fetch("/api/admin/config"),
      fetch("/api/admin/pickup-dates"),
      fetch("/api/admin/delivery-dates"),
      fetchProductsWithRetry(),
      fetch("/api/admin/content?module=settings"),
    ]);

    if (
      dashboardResult.status === "fulfilled" &&
      dashboardResult.value.ok
    ) {
      receiveDashboard(await dashboardResult.value.json());
    }
    if (configResult.status === "fulfilled" && configResult.value.ok) {
      setConfig(await configResult.value.json());
    }
    if (
      pickupDatesResult.status === "fulfilled" &&
      pickupDatesResult.value.ok
    ) {
      setManagedPickupDates(await pickupDatesResult.value.json());
    }
    if (deliveryDatesResult.status === "fulfilled" && deliveryDatesResult.value.ok) {
      setManagedDeliveryDates(await deliveryDatesResult.value.json());
    }
    if (productsResult.status === "fulfilled" && productsResult.value.ok) {
      const all = (await productsResult.value.json()) as Product[];
      setManagedProducts(all.filter((product) => !product.archived));
      setArchivedProducts(all.filter((product) => product.archived));
    }
    setCardSettings(
      normalizeCardSettings(
        cardSettingsResult.status === "fulfilled" && cardSettingsResult.value.ok
          ? await cardSettingsResult.value.json().catch(() => null)
          : null,
      ),
    );
    setProductsLoaded(true);
    setCheckingSession(false);
    const linkedTab = new URLSearchParams(window.location.search).get("tab");
    const lastTab = linkedTab && adminTabs.includes(linkedTab) ? linkedTab : localStorage.getItem(LAST_TAB_KEY);
    if (lastTab && lastTab !== tabRef.current && adminTabs.includes(lastTab)) void selectTab(lastTab);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAdminResources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasDashboard = data !== null;

  useEffect(() => {
    if (!hasDashboard) return;
    if ("Notification" in window && Notification.permission === "default") {
      try {
        void Promise.resolve(Notification.requestPermission()).catch(() => {});
      } catch {}
    }
    async function poll() {
      const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
      if (response.ok) receiveDashboard(await response.json());
    }
    const interval = window.setInterval(() => void poll(), 20000);
    function pollOnFocus() {
      if (!document.hidden) void poll();
    }
    document.addEventListener("visibilitychange", pollOnFocus);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", pollOnFocus);
    };
     
  }, [hasDashboard]);

  const unreadEnquiries = ((data?.enquiries ?? []) as Enquiry[]).filter(isUnread);
  const unreadCount = unreadEnquiries.length;
  const alertEnquiries = dismissedEnquiryIds
    ? unreadEnquiries.filter((enquiry) => enquiry.id && !dismissedEnquiryIds.has(enquiry.id))
    : [];

  function dismissEnquiryAlert() {
    const next = new Set(dismissedEnquiryIds ?? []);
    alertEnquiries.forEach((enquiry) => next.add(enquiry.id as string));
    setDismissedEnquiryIds(next);
    try {
      localStorage.setItem(DISMISSED_ENQUIRY_ALERTS_KEY, JSON.stringify([...next]));
    } catch {}
  }

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = unreadCount ? `(${unreadCount}) ${base}` : base;
  }, [unreadCount]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [tab]);

  const signedIn = data !== null;
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [signedIn]);

  useEffect(() => {
    if (!menuOpen) return;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!adminNotice) return;
    const timeout = window.setTimeout(() => dismissAdminNotice(), 3600);
    return () => window.clearTimeout(timeout);
  }, [adminNotice]);

  function dismissAdminNotice() {
    setAdminNoticeLeaving(true);
    window.setTimeout(() => {
      setAdminNotice("");
      setAdminNoticeLeaving(false);
    }, 320);
  }

  function beginAdminAction(busyMessage: string) {
    setAdminNotice("");
    setAdminNoticeLeaving(false);
    setAdminBusyMessage(busyMessage);
  }

  function finishAdminAction(successMessage?: string) {
    setAdminBusyMessage("");
    if (!successMessage) return;
    setAdminNoticeLeaving(false);
    setAdminNotice(/[.!?]\s/.test(successMessage.trim()) ? successMessage : successMessage.trim().replace(/\.$/, ""));
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  }

  function openEnquiryReply(enquiry: Enquiry) {
    replyRequest.current = null;
    setReplyingEnquiry(enquiry);
    setReplySubject(enquiry.gmailSubject || DEFAULT_REPLY_SUBJECT);
    setReplyMessage(`Hi ${enquiry.name?.split(" ")[0] || "there"},\n\n\n\nThanks,\nClub Crumbie`);
    setReplyError("");
  }

  function closeEnquiryReply() {
    if (sendingReply) return;
    setReplyingEnquiry(null);
    setReplyError("");
  }

  async function sendEnquiryReply(event: React.FormEvent) {
    event.preventDefault();
    if (!replyingEnquiry?.id) return;
    if (!replySubject.trim() || !replyMessage.trim()) {
      setReplyError("Add a subject and message");
      return;
    }
    setSendingReply(true);
    setReplyError("");
    const replyBody = JSON.stringify({ id: replyingEnquiry.id, subject: replySubject, message: replyMessage });
    if (replyRequest.current?.body !== replyBody) replyRequest.current = { body: replyBody, id: crypto.randomUUID() };
    const response = await fetch("/api/admin/enquiries/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: replyRequest.current.id,
        id: replyingEnquiry.id,
        subject: replySubject,
        message: replyMessage,
      }),
    }).catch(() => null);
    setSendingReply(false);
    if (!response?.ok) {
      setReplyError(
        (await response?.json().catch(() => null))?.error ||
          "Unable to send reply. Please try again.",
      );
      return;
    }
    const updated = (await response.json()) as Enquiry;
    setData((current) =>
      current
        ? {
            ...current,
            enquiries: (current.enquiries as Enquiry[]).map((enquiry) =>
              enquiry.id === updated.id ? updated : enquiry,
            ),
          }
        : current,
    );
    setReplyingEnquiry(null);
    finishAdminAction(`Reply sent to ${updated.email}`);
  }

  function replaceEnquiry(updated: Enquiry) {
    setData((current) =>
      current
        ? {
            ...current,
            enquiries: (current.enquiries as Enquiry[]).map((item) =>
              item.id === updated.id ? updated : item,
            ),
          }
        : current,
    );
  }

  function openEnquiry(enquiry: Enquiry) {
    if (!enquiry.id) return;
    setViewingEnquiryId(enquiry.id);
    if (enquiry.readAt) return;
    replaceEnquiry({ ...enquiry, readAt: new Date().toISOString() });
    void fetch("/api/admin/enquiries/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: enquiry.id }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((updated: Enquiry | null) => updated && replaceEnquiry(updated))
      .catch(() => {});
  }

  async function deleteEnquiry() {
    const enquiry = enquiryPendingDeletion;
    if (!enquiry?.id || deletingEnquiryId) return;
    setDeletingEnquiryId(enquiry.id);
    const response = await fetch("/api/admin/enquiries/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: enquiry.id }),
    }).catch(() => null);
    setDeletingEnquiryId(null);
    setEnquiryPendingDeletion(null);
    if (!response?.ok) {
      finishAdminAction("Unable to delete enquiry. Please try again.");
      return;
    }
    setData((current) =>
      current
        ? {
            ...current,
            enquiries: (current.enquiries as Enquiry[]).filter((item) => item.id !== enquiry.id),
          }
        : current,
    );
    if (viewingEnquiryId === enquiry.id) setViewingEnquiryId(null);
    finishAdminAction("Enquiry deleted");
  }

  function openTracking(order: Order) {
    setOrderMenuId(null);
    setTrackingValue(order.trackingNumber || "");
    setTrackingError("");
    setTrackingOrder(order);
  }

  async function scanTracking(file: File | undefined) {
    if (!file || !file.type.startsWith("image/")) {
      setTrackingError("Upload an image file.");
      return;
    }
    setTrackingError("");
    setTrackingBusy("scan");
    const body = new FormData();
    body.append("image", file);
    const response = await fetch("/api/admin/orders/tracking/scan", { method: "POST", body }).catch(() => null);
    setTrackingBusy("");
    const result = await response?.json().catch(() => null);
    if (!response?.ok) {
      setTrackingError(result?.error || "Unable to read the image. Enter the number instead.");
      return;
    }
    setTrackingValue(result.trackingNumber);
  }

  async function saveTracking(event: React.FormEvent) {
    event.preventDefault();
    const order = trackingOrder;
    if (!order?.id) return;
    setTrackingError("");
    setTrackingBusy("save");
    const response = await fetch("/api/admin/orders/tracking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, trackingNumber: trackingValue.trim() }),
    }).catch(() => null);
    setTrackingBusy("");
    if (!response?.ok) {
      setTrackingError((await response?.json().catch(() => null))?.error || "Unable to save. Please try again.");
      return;
    }
    setTrackingOrder(null);
    const updated = (await response.json()) as Order;
    setData((current) => (current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id === updated.id ? updated : item)) } : current));
    finishAdminAction(updated.trackingNumber ? "Tracking number saved" : "Tracking number removed");
  }

  function openFulfilled(order: Order, completing = false) {
    setOrderMenuId(null);
    setFulfilledCompleting(completing);
    setFulfilledSendEmail(true);
    setFulfilledEmail(order.customer?.email || "");
    setFulfilledTracking(order.trackingNumber || "");
    setFulfilledError("");
    setFulfilledOrder(order);
  }

  async function sendFulfilled(event: React.FormEvent) {
    event.preventDefault();
    const order = fulfilledOrder;
    if (!order?.id) return;
    if (fulfilledCompleting && !fulfilledSendEmail) {
      setFulfilledOrder(null);
      completeOrder(order, true);
      return;
    }
    const email = fulfilledEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFulfilledError("Enter a valid email address.");
      return;
    }
    const tracking = fulfilledTracking.trim();
    if (orderCollection(order).includes("Postage") && !tracking) {
      setFulfilledError("Enter the shipping tracking number.");
      return;
    }
    setFulfilledError("");
    setFulfilledSending(true);
    const response = await fetch("/api/admin/orders/fulfilled", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, email, trackingNumber: tracking }),
    }).catch(() => null);
    setFulfilledSending(false);
    if (!response?.ok) {
      setFulfilledError((await response?.json().catch(() => null))?.error || "Unable to send the email. Please try again.");
      return;
    }
    setFulfilledOrder(null);
    const updated = (await response.json()) as Order;
    setData((current) => (current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id === updated.id ? updated : item)) } : current));
    finishAdminAction(`Fulfilled email sent to ${email}`);
  }

  function openInvoice(order: Order) {
    setOrderMenuId(null);
    setInvoiceEmail(order.invoice?.to || order.customer?.email || "");
    setDueCalOpen(false);
    setInvoiceDue(order.invoice?.due || new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(Date.now() + 7 * 86400000)));
    setInvoiceError("");
    setInvoiceOrder(order);
  }

  async function sendInvoice(event: React.FormEvent) {
    event.preventDefault();
    const order = invoiceOrder;
    if (!order?.id) return;
    const email = invoiceEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInvoiceError("Enter a valid email address to send the invoice to.");
      return;
    }
    const [dueYear = "", dueMonth = "", dueDay = ""] = invoiceDue.split("-");
    const dueIso = `${dueYear}-${dueMonth.padStart(2, "0")}-${dueDay.padStart(2, "0")}`;
    const dueCheck = new Date(`${dueIso}T00:00:00Z`);
    if (dueYear.length !== 4 || !dueMonth || !dueDay || Number.isNaN(dueCheck.getTime()) || dueCheck.toISOString().slice(0, 10) !== dueIso) {
      setInvoiceError("Enter a valid due date.");
      return;
    }
    setInvoiceError("");
    setInvoicingOrderId(order.id);
    const response = await fetch("/api/admin/orders/invoice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, email, due: dueIso }),
    }).catch(() => null);
    setInvoicingOrderId(null);
    if (!response?.ok) {
      setInvoiceError((await response?.json().catch(() => null))?.error || "Unable to send invoice. Please try again.");
      return;
    }
    setInvoiceOrder(null);
    const updated = (await response.json()) as Order;
    setData((current) => (current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id === updated.id ? updated : item)) } : current));
    finishAdminAction(`Invoice ${order.invoice ? "resent" : "sent"} to ${email}`);
  }

  function awaitingPayment(order: Order) {
    return !!order.invoice && !order.paidAt;
  }

  async function markPaid(order: Order, paid = true) {
    if (!order.id) return;
    setOrderMenuId(null);
    const response = await fetch("/api/admin/orders/paid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, paid }),
    }).catch(() => null);
    const result = response?.ok ? ((await response.json().catch(() => null)) as { value: string | null } | null) : null;
    if (!result) {
      finishAdminAction("Unable to update order. Please try again.");
      return;
    }
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id === order.id ? { ...item, paidAt: result.value } : item)) } : current,
    );
    finishAdminAction(paid ? "Marked as paid" : "Marked as unpaid");
  }

  async function completeOrder(order: Order, done: boolean) {
    if (!order.id) return;
    setOrderMenuId(null);
    const response = await fetch("/api/admin/orders/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, done }),
    }).catch(() => null);
    const result = response?.ok ? ((await response.json().catch(() => null)) as { value: string | null } | null) : null;
    if (!result) {
      finishAdminAction("Unable to update order. Please try again.");
      return;
    }
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id === order.id ? { ...item, completedAt: result.value, pickedUpAt: null, deliveredAt: null } : item)) } : current,
    );
    finishAdminAction(done ? "Marked as complete" : "Marked as incomplete");
  }

  async function dropStop(orderedIds: string[], dragged: string, target: string) {
    if (dragged === target) return;
    const next = orderedIds.filter((id) => id !== dragged);
    const at = next.indexOf(target);
    if (at < 0) return;
    next.splice(orderedIds.indexOf(dragged) < orderedIds.indexOf(target) ? at + 1 : at, 0, dragged);
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).map((item) => (item.id && next.includes(item.id) ? { ...item, stopOrder: next.indexOf(item.id) } : item)) } : current,
    );
    const response = await fetch("/api/admin/orders/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: next }),
    }).catch(() => null);
    if (!response?.ok) finishAdminAction("Unable to save the new order. Please try again.");
  }

  async function deleteOrder() {
    const order = orderPendingDeletion;
    if (!order?.id || deletingOrder) return;
    setDeletingOrder(true);
    const response = await fetch("/api/admin/orders/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id }),
    }).catch(() => null);
    setDeletingOrder(false);
    setOrderPendingDeletion(null);
    if (!response?.ok) {
      finishAdminAction("Unable to delete order. Please try again.");
      return;
    }
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).filter((item) => item.id !== order.id) } : current,
    );
    if (viewOrderId === order.id) setViewOrderId(null);
    finishAdminAction("Order deleted");
  }

  useEffect(() => {
    if (!enquiryMenuId) return;
    function closeMenu(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setEnquiryMenuId(null);
        return;
      }
      if (!(event.target as Element).closest?.(".admin-kebab")) setEnquiryMenuId(null);
    }
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, [enquiryMenuId]);

  useEffect(() => {
    if (!orderMenuId) return;
    function closeMenu(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOrderMenuId(null);
        return;
      }
      if (!(event.target as Element).closest?.(".admin-kebab")) setOrderMenuId(null);
    }
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, [orderMenuId]);

  function openOrderEmail(order: Order) {
    setOrderMenuId(null);
    setEmailingOrderId(order.id ?? null);
    setOrderEmailSubject("Your Club Crumbie order");
    setOrderEmailMessage(`Hi ${order.customer?.name?.split(" ")[0] || "there"},\n\n\n\nThanks,\nClub Crumbie`);
    setOrderEmailError("");
  }

  function stopBulkSelecting() {
    setBulkSelecting(false);
    setBulkSelected([]);
  }

  function closeBulkEmail() {
    if (bulkSending) return;
    setBulkOpen(false);
    setBulkError("");
  }

  async function sendBulkEmail(event: React.FormEvent) {
    event.preventDefault();
    if (!bulkSelected.length || bulkSending) return;
    if (bulkTemplate === "custom" && (!bulkSubject.trim() || !bulkMessage.trim())) {
      setBulkError("Add a subject and message");
      return;
    }
    setBulkSending(true);
    setBulkError("");
    const response = await fetch("/api/admin/orders/bulk-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bulkTemplate === "fulfilled" ? { template: "fulfilled", ids: bulkSelected } : { template: "custom", ids: bulkSelected, subject: bulkSubject, message: bulkMessage }),
    }).catch(() => null);
    setBulkSending(false);
    const result = response?.ok ? ((await response.json().catch(() => null)) as { updated: Order[]; failed: string[] } | null) : null;
    if (!result) {
      setBulkError("Unable to send the emails. Please try again.");
      return;
    }
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).map((order) => result.updated.find((item) => item.id === order.id) ?? order) } : current,
    );
    if (result.failed.length) {
      setBulkSelected(result.failed);
      setBulkError(`${result.updated.length} sent, ${result.failed.length} failed (still selected). Try again to retry those.`);
      return;
    }
    setBulkOpen(false);
    stopBulkSelecting();
    finishAdminAction(`${result.updated.length} email${result.updated.length === 1 ? "" : "s"} sent`);
  }

  function closeOrderEmail() {
    if (sendingOrderEmail) return;
    setEmailingOrderId(null);
    setOrderEmailError("");
  }

  async function sendOrderEmail(event: React.FormEvent) {
    event.preventDefault();
    if (!emailingOrderId) return;
    if (!orderEmailSubject.trim() || !orderEmailMessage.trim()) {
      setOrderEmailError("Add a subject and message");
      return;
    }
    setSendingOrderEmail(true);
    setOrderEmailError("");
    const response = await fetch("/api/admin/orders/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: emailingOrderId, subject: orderEmailSubject, message: orderEmailMessage }),
    }).catch(() => null);
    setSendingOrderEmail(false);
    if (!response?.ok) {
      setOrderEmailError((await response?.json().catch(() => null))?.error || "Unable to send email. Please try again.");
      return;
    }
    const updated = (await response.json()) as Order;
    setData((current) =>
      current ? { ...current, orders: (current.orders as Order[]).map((order) => (order.id === updated.id ? updated : order)) } : current,
    );
    setEmailingOrderId(null);
    finishAdminAction(`Email sent to ${updated.customer?.email}`);
  }

  async function setEnquiryStatus(enquiry: Enquiry, status: "replied" | "pending" | "new") {
    if (!enquiry.id || updatingEnquiryId) return;
    setUpdatingEnquiryId(enquiry.id);
    const response = await fetch("/api/admin/enquiries/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: enquiry.id, status }),
    }).catch(() => null);
    setUpdatingEnquiryId(null);
    if (!response?.ok) {
      finishAdminAction("Unable to update enquiry. Please try again.");
      return;
    }
    const updated = (await response.json()) as Enquiry;
    setData((current) =>
      current
        ? {
            ...current,
            enquiries: (current.enquiries as Enquiry[]).map((item) =>
              item.id === updated.id ? updated : item,
            ),
          }
        : current,
    );
    finishAdminAction(`Marked as ${status}`);
  }

  useEffect(() => {
    if (!replyingEnquiry) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !sendingReply) setReplyingEnquiry(null);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [replyingEnquiry, sendingReply]);

  useEffect(() => {
    if (!pickupDatePendingRemoval && !blockedPickupDateRemoval) return;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPickupDatePendingRemoval(null);
        setBlockedPickupDateRemoval(null);
      }
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [blockedPickupDateRemoval, pickupDatePendingRemoval]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    if (!password.trim()) {
      setError("Enter your password");
      return;
    }
    setError("");
    setSigningIn(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError(
          response.status === 401
            ? "Incorrect password."
            : "Admin session is not configured.",
        );
        return;
      }
      setPassword("");
      await loadAdminResources();
    } catch {
      setError("Couldn't sign in. Check your connection and try again.");
    } finally {
      setSigningIn(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    localStorage.removeItem(LAST_TAB_KEY);
    setTab("dashboard");
    tabRef.current = "dashboard";
    setData(null);
    setConfig(null);
    setError("");
  }

  function resetPickupForm() {
    setNewPickupDate(firstSaturdayOfNextMonth());
    setNewPickupStart(DEFAULT_PICKUP_START);
    setNewPickupEnd(DEFAULT_PICKUP_END);
    setPickupDateStatus("");
    setPickupFieldErrors({});
    setPickupFormKey((key) => key + 1);
  }

  async function addPickupDate(event: React.FormEvent) {
    event.preventDefault();
    const fieldErrors: Record<string, string> = {};
    if (!newPickupDate.trim()) fieldErrors.date = `Choose a ${dateNoun} window`;
    if (!TIME_PATTERN.test(newPickupStart))
      fieldErrors.start = "Enter a valid start time";
    if (!TIME_PATTERN.test(newPickupEnd))
      fieldErrors.end = "Enter a valid end time";
    else if (!fieldErrors.start && newPickupEnd <= newPickupStart)
      fieldErrors.end = "End time must be after the start time";
    setPickupFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    setPickupDateStatus("Saving...");
    beginAdminAction(`Adding ${dateNoun} window…`);
    const response = await fetch(`/api/admin/${dateNoun}-dates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: newPickupDate,
        window: `${formatPickupTime(newPickupStart)}–${formatPickupTime(newPickupEnd)}`,
      }),
    });
    if (!response.ok) {
      finishAdminAction();
      const message =
        (await response.json().catch(() => null))?.error ||
        `Unable to save ${dateNoun} window`;
      setPickupDateStatus("");
      setPickupFieldErrors({ date: message });
      return;
    }
    const savedDate = await response.json();
    setManagedDates((current) =>
      [...current.filter((date) => date.id !== savedDate.id), savedDate].sort(
        (left, right) => left.date.localeCompare(right.date),
      ),
    );
    resetPickupForm();
    finishAdminAction(`${deliveryTab ? "Delivery" : "Pickup"} window successfully added`);
    const pickupModalToggle = document.getElementById("pickup-modal-toggle");
    if (pickupModalToggle instanceof HTMLInputElement) {
      pickupModalToggle.checked = false;
    }
  }

  function melbourneParts(ms: number) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(ms))
        .map((part) => [part.type, part.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  }

  function melbourneToIso(date: string, time: string) {
    const [y, mo, d] = date.split("-").map(Number);
    const [h, mi] = time.split(":").map(Number);
    const asUtc = Date.UTC(y, mo - 1, d, h, mi);
    let guess = asUtc - 10 * 3600000;
    const shown = melbourneParts(guess);
    const [sy, smo, sd] = shown.date.split("-").map(Number);
    const [sh, smi] = shown.time.split(":").map(Number);
    guess -= Date.UTC(sy, smo - 1, sd, sh, smi) - asUtc;
    return new Date(guess).toISOString();
  }

  function startExtendDate(pickupDate: PickupDate) {
    const close = melbourneParts(dateCloseTime(pickupDate));
    setExtendDate(close.date);
    setExtendTime(close.time);
    setExtendErrors({});
    setExtendingDate(pickupDate);
  }

  async function saveExtendDate(event: React.FormEvent) {
    event.preventDefault();
    if (!extendingDate) return;
    if (!extendDate || !extendTime) {
      setExtendErrors({ ...(extendDate ? {} : { date: "Choose a closing date" }), ...(extendTime ? {} : { time: "Choose a closing time" }) });
      return;
    }
    const closesAt = melbourneToIso(extendDate, extendTime);
    const closesMs = new Date(closesAt).getTime();
    const today = melbourneParts(Date.now()).date;
    if (closesMs <= Date.now()) {
      setExtendErrors(extendDate < today ? { date: "Choose a date that is not in the past" } : { time: "Choose a time in the future" });
      return;
    }
    if (closesMs >= windowStartTime(extendingDate)) {
      setExtendErrors(extendDate > extendingDate.date ? { date: "Choose a date on or before the window" } : { time: "Choose a time before the window starts" });
      return;
    }
    setExtendingSaving(true);
    setExtendErrors({});
    beginAdminAction(`Extending ${dateNoun} window…`);
    const response = await fetch(`/api/admin/${dateNoun}-dates`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: extendingDate.id, closesAt }),
    });
    setExtendingSaving(false);
    if (!response.ok) {
      finishAdminAction();
      setExtendErrors({ date: (await response.json().catch(() => null))?.error || "Unable to extend window" });
      return;
    }
    const saved = (await response.json()) as PickupDate;
    setManagedDates((current) => current.map((date) => (date.id === saved.id ? saved : date)));
    setExtendingDate(null);
    finishAdminAction(`${deliveryTab ? "Delivery" : "Pickup"} window successfully extended`);
  }

  async function closeWindowNow() {
    if (!closingDate) return;
    setClosingSaving(true);
    beginAdminAction(`Closing ${dateNoun} window…`);
    const response = await fetch(`/api/admin/${dateNoun}-dates`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: closingDate.id, close: true }),
    });
    setClosingSaving(false);
    if (!response.ok) {
      finishAdminAction();
      window.alert((await response.json().catch(() => null))?.error || "Unable to close window");
      return;
    }
    const saved = (await response.json()) as PickupDate;
    setManagedDates((current) => current.map((date) => (date.id === saved.id ? saved : date)));
    setClosingDate(null);
    finishAdminAction(`${deliveryTab ? "Delivery" : "Pickup"} window successfully closed`);
  }

  async function removePickupDate(target?: PickupDate) {
    const pending = target || pickupDatePendingRemoval;
    if (!pending) return;
    const { id } = pending;
    setRemovingPickupDateId(id);
    setPickupDateStatus("Removing...");
    beginAdminAction(`Removing ${dateNoun} window…`);
    const response = await fetch(
      `/api/admin/${dateNoun}-dates?id=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setRemovingPickupDateId("");
      finishAdminAction();
      setPickupDateStatus(
        (await response.json().catch(() => null))?.error ||
          `Unable to remove ${dateNoun} window`,
      );
      return;
    }
    setManagedDates((current) =>
      current.filter((date) => date.id !== id),
    );
    setRemovingPickupDateId("");
    setPickupDatePendingRemoval(null);
    setPickupDateStatus("");
    finishAdminAction(`${deliveryTab ? "Delivery" : "Pickup"} window successfully removed`);
  }

  function orderCountForPickupDate(pickupDate: PickupDate) {
    const orders = (data?.orders || []) as Order[];
    if (deliveryTab) return orders.filter((order) => order.deliverySlot?.date === pickupDate.date).length;
    return orders.filter((order) =>
      order.lines?.some(
        (line) =>
          line.pickupDateId === pickupDate.id ||
          line.pickupDate === pickupDate.date,
      ),
    ).length;
  }

  function requestPickupDateRemoval(pickupDate: PickupDate) {
    const orderCount = orderCountForPickupDate(pickupDate);
    if (orderCount > 0) {
      setBlockedPickupDateRemoval({ pickupDate, orderCount });
      return;
    }
    setPickupDatePendingRemoval(pickupDate);
  }

  async function addProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fieldErrors: Record<string, string> = {};
    if (!newProduct.name.trim()) fieldErrors.name = "Enter a product name";
    if (!newProduct.description.trim())
      fieldErrors.description = "Enter a description";
    // A box size with no price isn't offered on the storefront.
    const hasPrice = (value: string) => value.trim() !== "" && Number(value) > 0;
    const customQty = Math.floor(Number(newProduct.customQty));
    const hasCustom = newProduct.customQty.trim() !== "" || newProduct.customPrice.trim() !== "";
    if (hasCustom) {
      if (!(customQty >= 1 && customQty <= 99)) fieldErrors.customQty = "Enter a box size from 1 to 99";
      else if ([1, 4, 6, 12].includes(customQty)) fieldErrors.customQty = "That size already exists above";
      if (!hasPrice(newProduct.customPrice)) fieldErrors.customPrice = "Enter a price";
    }
    const boxSizes = [
      { key: "1", size: 1, on: hasPrice(newProduct.price1) },
      { key: "4", size: 4, on: hasPrice(newProduct.price4) },
      { key: "6", size: 6, on: hasPrice(newProduct.price6) },
      { key: "12", size: 12, on: hasPrice(newProduct.price12) },
      { key: "custom", size: customQty, on: hasCustom },
    ];
    const singleName = recipeOptions.find((o) => o.id === singleRecipeId)?.name ?? "";
    const linesFor = (key: string, size: number) =>
      productKind === "custom" ? [] : productKind === "single"
        ? singleRecipeId ? [{ recipeId: singleRecipeId, name: singleName, quantity: size }] : []
        : (newProduct.boxRecipes[key] || [])
        .filter((r) => r.recipeId)
        .map((r) => ({ recipeId: r.recipeId, name: recipeOptions.find((o) => o.id === r.recipeId)?.name ?? "", quantity: Math.max(1, Math.floor(Number(r.quantity)) || 1) }));
    if (productKind === "custom") {
      if (customFlavourIds.length === 0) fieldErrors.customFlavours = "Choose at least one flavour";
    } else if (productKind === "single") {
      if (boxSizes.some((box) => box.on) && !singleRecipeId) fieldErrors.singleRecipe = "Select a recipe";
    } else for (const box of boxSizes) {
      if (!box.on) continue;
      const lines = linesFor(box.key, box.size);
      const total = lines.reduce((t, r) => t + r.quantity, 0);
      if (!lines.length) fieldErrors[`recipes-${box.key}`] = "Link at least one recipe";
      else if (total > box.size) fieldErrors[`recipes-${box.key}`] = `You've chosen ${total} but the box holds ${box.size}`;
    }
    if (!hasPrice(newProduct.price1) && !hasPrice(newProduct.price4) && !hasPrice(newProduct.price6) && !hasPrice(newProduct.price12) && !hasCustom)
      fieldErrors.price1 = "Enter a price for at least one box size";
    setProductFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    const wasEditing = Boolean(editingProductId);
    setProductStatus(wasEditing ? "Saving..." : "Publishing...");
    beginAdminAction(wasEditing ? "Saving product…" : "Publishing product…");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const slug = productSlugFromName(newProduct.name);
    const product = {
      id: editingProductId || `product-${slug}`,
      slug,
      name: newProduct.name.trim(),
      description: newProduct.description.trim(),
      ingredients: newProduct.ingredients.trim() || defaultProductIngredients,
      allergens: newProduct.allergens.trim() || defaultProductAllergens,
      images: productImages,
      imageMode: productImages.length > 0 ? "gallery" : undefined,
      galleryImages,
      heroMode: heroMode === "dimensions" || (heroMode === "carousel" && (heroImages.length > 0 || heroFiles.length > 0)) ? heroMode : undefined,
      customBox: productKind === "custom" ? { flavourIds: customFlavourIds, soldOut: customSoldOut } : undefined,
      hideGallery: hideGallery || undefined,
      heroImages,
      heroWeight: heroMode === "dimensions" ? heroWeight.trim() : undefined,
      cardImage: heroMode === "dimensions" ? undefined : cardImage || undefined,
      variants: [
        ...(hasPrice(newProduct.price1)
          ? [{ id: `${slug}-1`, label: "Single serve", quantity: 1, price: Number(newProduct.price1), recipes: linesFor("1", 1) }]
          : []),
        ...(hasPrice(newProduct.price4)
          ? [{ id: `${slug}-4`, label: "Box of 4", quantity: 4, price: Number(newProduct.price4), recipes: linesFor("4", 4) }]
          : []),
        ...(hasPrice(newProduct.price6)
          ? [{ id: `${slug}-6`, label: "Box of 6", quantity: 6, price: Number(newProduct.price6), recipes: linesFor("6", 6) }]
          : []),
        ...(hasPrice(newProduct.price12)
          ? [{ id: `${slug}-12`, label: "Box of 12", quantity: 12, price: Number(newProduct.price12), recipes: linesFor("12", 12) }]
          : []),
        ...(hasCustom
          ? [{ id: `${slug}-${customQty}`, label: `Box of ${customQty}`, quantity: customQty, price: Number(newProduct.customPrice), recipes: linesFor("custom", customQty) }]
          : []),
      ].sort((a, b) => a.quantity - b.quantity),
    };
    formData.set("product", JSON.stringify(product));
    for (const file of await compressReferenceImages(galleryFiles)) formData.append("galleryFiles", file);
    for (const file of await compressReferenceImages(heroFiles)) formData.append("heroFiles", file);
    if (cardFile && heroMode !== "dimensions") formData.append("cardFile", (await compressReferenceImages([cardFile]))[0]);
    const response = await fetch("/api/admin/products", {
      method: "POST",
      body: formData,
    });
    if (!response.ok) {
      finishAdminAction();
      setProductStatus(
        (await response.json().catch(() => null))?.error ||
          "Unable to publish product",
      );
      return;
    }
    const savedProduct = await response.json();
    setManagedProducts((current) => [
      ...current.filter((item) => item.id !== savedProduct.id),
      savedProduct,
    ]);
    setNewProduct({
      name: "",
      description: "",
      ingredients: defaultProductIngredients,
      allergens: defaultProductAllergens,
      price1: "",
      price4: "",
      price6: "",
      price12: "",
      customQty: "",
      customPrice: "",
      boxRecipes: {},
    });
    setEditingProductId(null);
    setProductImages([]);
    form.reset();
    setProductStatus("");
    setProductFieldErrors({});
    finishAdminAction(wasEditing ? "Product successfully saved" : "Product successfully published");
    const productModalToggle = document.getElementById("product-modal-toggle");
    if (productModalToggle instanceof HTMLInputElement) {
      productModalToggle.checked = false;
    }
  }

  function editProduct(product: Product) {
    const customVariant = product.variants.find((variant) => ![1, 4, 6, 12].includes(variant.quantity));
    const productForm = {
      name: product.name,
      description: product.description,
      ingredients: product.ingredients,
      allergens: product.allergens,
      price1: formatPriceInput(String(product.variants.find((variant) => variant.quantity === 1)?.price || "")),
      price4: formatPriceInput(String(product.variants.find((variant) => variant.quantity === 4)?.price || "")),
      price6: formatPriceInput(String(product.variants.find((variant) => variant.quantity === 6)?.price || "")),
      price12: formatPriceInput(String(product.variants.find((variant) => variant.quantity === 12)?.price || "")),
      customQty: String(customVariant?.quantity ?? ""),
      customPrice: formatPriceInput(String(customVariant?.price || "")),
      boxRecipes: Object.fromEntries(
        product.variants.map((variant) => {
          const key = [1, 4, 6, 12].includes(variant.quantity) ? String(variant.quantity) : "custom";
          const lines = variant.recipes?.length
            ? variant.recipes
            : product.recipes?.length === 1
              ? [{ ...product.recipes[0], quantity: Math.min(variant.quantity, product.recipes[0].quantity * variant.quantity) }]
              : [];
          return [key, lines.map((r) => ({ recipeId: r.recipeId, quantity: String(r.quantity) }))];
        }),
      ),
    };
    const variantLines = product.variants.map((variant) => variant.recipes ?? []);
    const firstId = variantLines.find((lines) => lines.length)?.[0]?.recipeId ?? product.recipes?.[0]?.recipeId ?? "";
    const isSingle = variantLines.every((lines, i) => !lines.length || (lines.length === 1 && lines[0].recipeId === firstId && lines[0].quantity === product.variants[i].quantity));
    const kind = product.customBox ? "custom" : isSingle ? "single" : "collection";
    setProductKind(kind);
    setCustomFlavourIds(product.customBox?.flavourIds ?? []);
    setCustomSoldOut(product.customBox?.soldOut ?? "disable");
    setSingleRecipeId(isSingle && !product.customBox ? firstId : "");
    setEditingProductId(product.id);
    setProductFieldErrors({});
    setNewProduct(productForm);
    setProductImages(product.images);
    setGalleryImages(product.galleryImages || []);
    setGalleryFiles([]);
    setHeroMode(product.heroMode === "carousel" || product.heroMode === "dimensions" ? product.heroMode : "cookie");
    setHideGallery(!!product.hideGallery);
    setHeroImages(product.heroImages || []);
    setHeroWeight(product.heroWeight || "");
    setHeroFiles([]);
    setCardImage(product.cardImage || "");
    setCardFile(null);
    setSavedProduct(JSON.stringify({ newProduct: productForm, productKind: kind, customFlavourIds: product.customBox?.flavourIds ?? [], customSoldOut: product.customBox?.soldOut ?? "disable", singleRecipeId: isSingle && !product.customBox ? firstId : "", productImages: product.images, galleryImages: product.galleryImages || [], galleryFiles: [], heroMode: product.heroMode === "carousel" || product.heroMode === "dimensions" ? product.heroMode : "cookie", heroWeight: product.heroWeight || "", hideGallery: !!product.hideGallery, heroImages: product.heroImages || [], heroFiles: [], cardImage: product.cardImage || "", cardFile: "" }));
    setReferenceImageFiles([]);
    setImageDirection("");
    setGenerationStatus("");
    (document.getElementById("product-modal-toggle") as HTMLInputElement).checked = true;
  }

  function startNewProduct() {
    setProductKind("single");
    setCustomFlavourIds([]);
    setCustomSoldOut("disable");
    setSingleRecipeId("");
    setEditingProductId(null);
    setProductFieldErrors({});
    setNewProduct({ name: "", description: "", ingredients: defaultProductIngredients, allergens: defaultProductAllergens, price1: "", price4: "", price6: "", price12: "", customQty: "", customPrice: "", boxRecipes: {} });
    setProductImages([]);
    setGalleryImages([]);
    setGalleryFiles([]);
    setHeroMode("cookie");
    setHideGallery(false);
    setHeroImages([]);
    setHeroWeight("");
    setHeroFiles([]);
    setCardImage("");
    setCardFile(null);
    setReferenceImageFiles([]);
    setImageDirection("");
    setGenerationStatus("");
  }

  const heroProductId = cardSettings?.promoEnabled === "true" ? cardSettings.promoProductId : "";
  const availableFirst = [...managedProducts].sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
  const orderedProducts = availableFirst.some((product) => product.id === heroProductId)
    ? [...availableFirst.filter((product) => product.id === heroProductId), ...availableFirst.filter((product) => product.id !== heroProductId)]
    : availableFirst;

  const sizeColumns = [
    { key: 1, label: "Single" },
    { key: 4, label: "Four" },
    { key: 6, label: "Six" },
    { key: 12, label: "Twelve" },
    { key: "custom", label: "Custom" },
  ].filter((column) => orderedProducts.some((product) => product.variants.some((variant) => (column.key === "custom" ? ![1, 4, 6, 12].includes(variant.quantity) : variant.quantity === column.key))));
  const [draggedProduct, setDraggedProduct] = useState<string | null>(null);
  const orderedProductsRef = useRef(orderedProducts);
  orderedProductsRef.current = orderedProducts;

  const touchDragRef = useRef(false);

  function moveProduct(id: string, targetId: string) {
    const list = [...orderedProducts];
    const from = list.findIndex((product) => product.id === id);
    const to = list.findIndex((product) => product.id === targetId);
    if (from < 0 || to < 0 || from === to || list[to].id === heroProductId || id === heroProductId) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    setManagedProducts(list);
  }

  const moveProductRef = useRef(moveProduct);
  moveProductRef.current = moveProduct;

  async function saveProductOrder() {
    const response = await fetch("/api/admin/products", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: orderedProductsRef.current.map((product) => product.id) }),
    });
    if (!response.ok) setProductStatus((await response.json().catch(() => null))?.error || "Unable to save order");
  }

  function handlePromoSaved(previous: Record<string, string>, next: Record<string, string>) {
    setCardSettings((current) => (current ? { ...current, ...next } : current));
    const wasHero = previous.promoEnabled === "true" ? previous.promoProductId : "";
    if (!wasHero || next.promoEnabled === "true") return;
    const list = orderedProductsRef.current;
    const former = list.find((product) => product.id === wasHero);
    if (!former) return;
    const reordered = [...list.filter((product) => product.id !== wasHero), former];
    setManagedProducts(reordered);
    fetch("/api/admin/products", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: reordered.map((product) => product.id) }),
    });
  }

  async function removeProduct(id: string) {
    setProductStatus("Removing...");
    beginAdminAction("Removing product…");
    const response = await fetch(
      `/api/admin/products?id=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      finishAdminAction();
      setProductStatus(
        (await response.json().catch(() => null))?.error ||
          "Unable to remove product",
      );
      return;
    }
    setManagedProducts((current) =>
      current.filter((product) => product.id !== id),
    );
    setProductStatus("");
    finishAdminAction("Product successfully removed");
  }

  function openProductLayout() {
    const section = Array.from(document.querySelectorAll<HTMLDetailsElement>("details.admin-accordion")).find((item) => item.querySelector("summary h3")?.textContent === "Product layout");
    if (!section) return;
    section.open = true;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function removeBoxSize(product: Product, variantId: string) {
    if (product.variants.length <= 1) {
      setProductStatus("A custom box needs at least one size. Turn it off in Product layout instead.");
      return;
    }
    beginAdminAction("Removing size…");
    const form = new FormData();
    form.set("product", JSON.stringify({ ...product, variants: product.variants.filter((item) => item.id !== variantId) }));
    const response = await fetch("/api/admin/products", { method: "POST", body: form });
    if (!response.ok) {
      finishAdminAction();
      setProductStatus((await response.json().catch(() => null))?.error || "Unable to remove size");
      return;
    }
    const saved: Product = await response.json();
    setManagedProducts((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    setProductStatus("");
    finishAdminAction("Size removed");
  }

  async function setProductArchived(product: Product, archived: boolean) {
    beginAdminAction(archived ? "Archiving product…" : "Restoring product…");
    const response = await fetch("/api/admin/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: product.id, archived }),
    });
    if (!response.ok) {
      finishAdminAction();
      setProductStatus((await response.json().catch(() => null))?.error || "Unable to update product");
      return;
    }
    if (archived) {
      setManagedProducts((current) => current.filter((item) => item.id !== product.id));
      setArchivedProducts((current) => [{ ...product, archived: true }, ...current]);
    } else {
      setArchivedProducts((current) => current.filter((item) => item.id !== product.id));
      setManagedProducts((current) => [...current, { ...product, archived: undefined }]);
    }
    setProductStatus("");
    finishAdminAction(archived ? "Product archived" : "Product restored");
  }

  async function setProductSoldOut(product: Product, soldOut: boolean) {
    beginAdminAction(soldOut ? "Marking sold out…" : "Marking available…");
    const response = await fetch("/api/admin/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: product.id, soldOut }),
    });
    if (!response.ok) {
      finishAdminAction();
      setProductStatus((await response.json().catch(() => null))?.error || "Unable to update product");
      return;
    }
    setManagedProducts((current) => current.map((item) => (item.id === product.id ? { ...item, soldOut: soldOut ? true : undefined } : item)));
    setProductStatus("");
    fetch("/api/admin/products", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [...orderedProductsRef.current.map((item) => ({ ...item, soldOut: item.id === product.id ? soldOut : item.soldOut }))].sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut)).map((item) => item.id) }),
    });
    finishAdminAction(soldOut ? "Marked as sold out" : "Marked as available");
  }

  function adjustProductPrice(field: "price1" | "price4" | "price6" | "price12", amount: number) {
    const current = Number(newProduct[field]) || 0;
    setNewProduct({
      ...newProduct,
      [field]: Math.max(0, current + amount).toFixed(2),
    });
  }

  function removeProductImage(index: number) {
    setProductImages((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );
  }

  function setReferenceImages(files: File[]) {
    const images = files.filter((file) => file.type.startsWith("image/"));
    const selected = images.slice(0, 10);
    setReferenceImageFiles(selected);
    if (files.length > 10) {
      setGenerationStatus("Use up to ten reference photos.");
    } else if (files.length !== images.length) {
      setGenerationStatus("Only image files can be used as reference photos.");
    } else {
      setGenerationStatus("");
    }
  }

  function removeReferenceImage(index: number) {
    setReferenceImageFiles((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );
    setGenerationStatus("");
  }

  async function generateProductImage() {
    if (!newProduct.name.trim()) {
      setGenerationStatus("Enter a product name before generating.");
      return;
    }
    if (!referenceImageFiles.length) {
      setGenerationStatus("Add at least one reference photo before generating.");
      return;
    }

    setGenerationStatus("Generating images with OpenAI...");
    const images: string[] = [];
    try {
      const references = await compressReferenceImages(referenceImageFiles);
      // Request frames individually so a complete rotation can exceed one
      // hosting request's duration without losing the generation job.
      const framePlan = ROTATION_FRAME_PLANS[generatedImageCount] ?? ROTATION_FRAME_PLANS[RECOMMENDED_IMAGE_COUNT];
      setGenerationProgress({ done: 0, total: framePlan.length });
      for (const [step, frameIndex] of framePlan.entries()) {
        setGenerationStatus(`Generating image ${step + 1} of ${framePlan.length} with OpenAI...`);
        const formData = new FormData();
        formData.set("name", newProduct.name.trim());
        formData.set("direction", imageDirection.trim());
        formData.set("count", "1");
        formData.set("frameIndex", String(frameIndex));
        formData.set("previousImages", JSON.stringify(images));
        references.forEach((file) => formData.append("references", file));
        // Mobile browsers can drop a long-running request ("Load failed"); retry the frame.
        let response: Response | undefined;
        for (let attempt = 0; attempt < 3 && !response; attempt++) {
          try {
            response = await fetch("/api/admin/product-images/generate", { method: "POST", body: formData });
            if (response.status >= 500 && attempt < 2) {
              response = undefined;
              setGenerationStatus(`Connection lost. Retrying image ${step + 1} of ${framePlan.length}...`);
            }
          } catch (error) {
            if (attempt === 2) throw error;
            setGenerationStatus(`Connection lost. Retrying image ${step + 1} of ${framePlan.length}...`);
          }
        }
        if (!response) throw new Error("Unable to generate an image");
        const result = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(result?.images)) {
          throw new Error(
            result?.error ||
              (response.status === 413
                ? "Reference photos are too large. Try fewer or smaller photos."
                : "Unable to generate an image"),
          );
        }
        images.push(...result.images);
        setGenerationProgress({ done: step + 1, total: framePlan.length });
      }
      setProductImages(images);
      setGenerationStatus("");
    } catch (error) {
      setGenerationStatus(error instanceof Error ? error.message : "Unable to generate images");
    }
  }

  async function generateProductDescription() {
    if (!newProduct.name.trim()) {
      setDescriptionStatus("Enter a product name before generating.");
      return;
    }

    setDescriptionStatus("Generating description with OpenAI...");
    const response = await fetch("/api/admin/products/generate-description", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newProduct.name.trim() }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.description) {
      setDescriptionStatus(result?.error || "Unable to generate a description");
      return;
    }
    setNewProduct({ ...newProduct, description: result.description });
    setDescriptionStatus("");
  }

  async function selectTab(nextTab: string) {
    setTab(nextTab);
    tabRef.current = nextTab;
    localStorage.setItem(LAST_TAB_KEY, nextTab);
    setMenuOpen(false);
    setEmailTemplateKey(null);
    setViewingEnquiryId(null);
    setContentStatus("");
    if (contentModules[nextTab]) {
      const response = await fetch(
        `/api/admin/content?module=${encodeURIComponent(nextTab)}`,
      );
      if (response.ok) {
        const savedContent = await response.json();
        loadContent(
          savedContent.fields
            ? {
                ...mergeContent(nextTab, savedContent.fields),
                sections:
                  savedContent.sections || emptyContent(nextTab).sections,
                removedFields:
                  savedContent.removedFields ||
                  emptyContent(nextTab).removedFields,
              }
            : emptyContent(nextTab),
        );
      } else loadContent(emptyContent(nextTab));
    }
  }

  function editEmailTemplate(template: EmailTemplate) {
    let body = content.fields[template.bodyField] || "";
    if (usesPickupAddress(template.bodyField)) body = withPickupAddress(body);
    if (template.bodyField === "enquiryBody") body = withEnquiryType(body);
    if (body !== (content.fields[template.bodyField] || "")) {
      const next = { ...content, fields: { ...content.fields, [template.bodyField]: body } };
      setContent(next);
      if (!contentChanged) setSavedContent(JSON.stringify(next));
    }
    setEmailTemplateKey(template.key);
  }

  async function saveContent(event: React.FormEvent) {
    event.preventDefault();
    const contentModule = contentModules[tab];
    if (!contentModule) return;
    if (
      contentModule.fields.some(
        (field) =>
          (content.fields[field.key] || "").length > field.maxLength,
      ) ||
      (tab === "faqs" &&
        (content.sections || []).some(
          (section) => section.body.length > policyBodyMaxChars,
        ))
    ) {
      setContentStatus("Shorten the highlighted field before saving");
      return;
    }
    setContentStatus("Saving...");
    beginAdminAction(
      tab === "email templates" ? "Saving template…" : "Saving changes…",
    );
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: tab,
        fields: content.fields,
        sections: content.sections,
        removedFields: content.removedFields,
      }),
    });
    if (response.ok) {
      setSavedContent(JSON.stringify(content));
      setContentStatus("");
      finishAdminAction(
        tab === "email templates" ? "Template successfully saved" : "Changes successfully saved",
      );
      return;
    }
    finishAdminAction();
    setContentStatus(
      (await response.json().catch(() => null))?.error || "Unable to save",
    );
  }

  if (checkingSession || (!data && signingIn))
    return (
      <div className="admin-auth admin-auth-loading" role="status" aria-live="polite">
        <CrumbLoader label="Signing in" />
        <p>Signing in…</p>
      </div>
    );

  if (!data)
    return (
      <form className="admin-auth" onSubmit={login} noValidate>
        <h1>Admin portal</h1>
        <div className="admin-auth-row">
          <div className={`field${error ? " has-error" : ""}`}>
            <label htmlFor="password">Password</label>
            <div className="admin-password-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                disabled={signingIn}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="admin-password-toggle"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3l18 18" />
                    <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 3.9M6.6 6.6C3.9 8.4 2.5 12 2.5 12S6 19 12 19a9.6 9.6 0 0 0 5.4-1.6" />
                    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <button
            className={`btn btn-dark${signingIn ? " btn-loading" : ""}`}
            disabled={signingIn}
            aria-busy={signingIn}
          >
            {signingIn && <span className="btn-spinner" aria-hidden="true" />}
            Sign in
          </button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    );

  const orders = data.orders as Order[];
  const renderSaleMenu = (orderId: string) => {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return null;
    const menuId = `sale:${orderId}`;
    return (
      <div className="admin-kebab">
        <button aria-expanded={orderMenuId === menuId} aria-haspopup="menu" aria-label="Order actions" className="admin-kebab-trigger" type="button" onClick={() => setOrderMenuId((current) => (current === menuId ? null : menuId))}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
            <circle cx="12" cy="5" r="1.8" fill="currentColor" />
            <circle cx="12" cy="12" r="1.8" fill="currentColor" />
            <circle cx="12" cy="19" r="1.8" fill="currentColor" />
          </svg>
        </button>
        {orderMenuId === menuId && (
          <div className="admin-kebab-menu" role="menu">
            <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setViewOrderId(order.id ?? null); }}>View</button>
            {!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => (isOrderDone(order) || order.fulfilledEmailSentAt ? completeOrder(order, !isOrderDone(order)) : openFulfilled(order, true))}>{isOrderDone(order) ? "Mark as incomplete" : "Mark as complete"}</button>}
            {(order.lines || []).some((line) => (line.fulfilment as string) !== "gift") && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setEditingOrder(order); }}>Edit order</button>}
            {order.customer?.email && <button role="menuitem" type="button" onClick={() => openOrderEmail(order)}>Send email</button>}
            {orderCollection(order).includes("Postage") && <button role="menuitem" type="button" onClick={() => openTracking(order)}>{order.trackingNumber ? "Edit tracking number" : "Add tracking number"}</button>}
            {!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => openFulfilled(order)}>{order.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</button>}
            {order.manual && <button role="menuitem" type="button" disabled={invoicingOrderId === order.id} onClick={() => openInvoice(order)}>{order.invoice ? "Resend invoice" : "Send invoice"}</button>}
            {awaitingPayment(order) && <button role="menuitem" type="button" onClick={() => markPaid(order)}>Mark as paid</button>}
            {order.invoice && order.paidAt && <button role="menuitem" type="button" onClick={() => markPaid(order, false)}>Mark as unpaid</button>}
            <button className="is-danger" role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setOrderPendingDeletion(order); }}>Delete</button>
          </div>
        )}
      </div>
    );
  };
  const enquiries = data.enquiries as Enquiry[];
  const showEnquiryAlert = alertEnquiries.length > 0;
  const pickupDates = Array.from(
    new Set(
      orders.flatMap(
        (order) => order.lines?.map((line) => line.pickupDate).filter((date): date is string => !!date) || [],
      ),
    ),
  );

  const todayMelbourne = new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Melbourne" });
  const scheduleVisible = (date: string | undefined, _kind: "pickup" | "delivery") => {
    if (scheduleFilter === "all") return true;
    const current = !!date && date >= todayMelbourne;
    return scheduleFilter === "current" ? current : !current;
  };
  const byDate = (a = "", b = "") => a.localeCompare(b);
  const scheduleStatusMatch = (order: Order) => scheduleStatusFilter === "all" || (scheduleStatusFilter === "completed") === isOrderDone(order);
  const scheduleTabs = (kind: string) => (
    <>
    <div className="admin-enquiry-filters admin-schedule-filters">
      <div className="admin-enquiry-filter">
        <span id={`${kind}-schedule-filter-label`}>Schedule</span>
        <PremiumSelect
          labelId={`${kind}-schedule-filter-label`}
          value={scheduleFilter}
          options={[
            { value: "current", label: "Current schedules" },
            { value: "past", label: "Past schedules" },
            { value: "all", label: "All schedules" },
          ]}
          placeholder={"Current schedules"}
          onChange={(value) => setScheduleFilter(value as "all" | "current" | "past")}
        />
      </div>
      <div className="admin-enquiry-filter">
        <span id={`${kind}-status-filter-label`}>Status</span>
        <PremiumSelect
          labelId={`${kind}-status-filter-label`}
          value={scheduleStatusFilter}
          options={[
            { value: "all", label: "All statuses" },
            { value: "open", label: "Incomplete" },
            { value: "completed", label: "Complete" },
          ]}
          placeholder="All statuses"
          onChange={setScheduleStatusFilter}
        />
      </div>
      {(scheduleStatusFilter !== "all" || scheduleFilter !== "current") && (
        <button type="button" className="admin-filter-reset" onClick={() => { setScheduleStatusFilter("all"); setScheduleFilter("current"); }}>Reset filters</button>
      )}
    </div>
    </>
  );

  return (
    <div className="admin-grid">
      <button
        className="admin-menu-toggle"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="admin-navigation"
        onClick={() => setMenuOpen((isOpen) => !isOpen)}
      >
        <span className="admin-menu-toggle-copy">
          <span>Section</span>
        </span>
        {unreadCount > 0 && <span className="admin-menu-toggle-dot" aria-label="New enquiries" />}
        <span className="admin-menu-toggle-icon" aria-hidden="true">
          +
        </span>
      </button>
      <button
        className={`admin-nav-backdrop${menuOpen ? " is-open" : ""}`}
        type="button"
        aria-label="Close sections menu"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />
      <aside
        id="admin-navigation"
        className={`admin-nav${menuOpen ? " is-open" : ""}`}
        aria-label="Admin sections"
      >
        <button
          className="admin-menu-close"
          type="button"
          aria-label="Close sections menu"
          onClick={() => setMenuOpen(false)}
        >
          <span aria-hidden="true">×</span>
        </button>
        <button
          type="button"
          className={`admin-nav-top${tab === "dashboard" ? " active" : ""}`}
          aria-current={tab === "dashboard" ? "page" : undefined}
          onClick={() => void selectTab("dashboard")}
        >
          Home
        </button>
        {adminNavGroups.map((group) => {
          const open = openGroups.includes(group.label);
          const hasActive = group.items.includes(tab);
          const badge = group.items.includes("enquiries") && unreadCount > 0;
          const panelId = `admin-nav-group-${group.label.toLowerCase()}`;
          return (
            <div className={`admin-nav-group${open ? " is-open" : ""}${hasActive ? " has-active" : ""}`} key={group.label}>
              <button
                type="button"
                className="admin-nav-group-head"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpenGroups((current) => (open ? current.filter((l) => l !== group.label) : [...current, group.label]))}
              >
                <span>{group.label}</span>
                {badge && !open && <span className="admin-nav-badge" aria-label={`${unreadCount} new`}>{unreadCount}</span>}
                <svg className="admin-nav-chevron" aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m6 8 4 4 4-4" /></svg>
              </button>
              <div className="admin-nav-group-body" id={panelId} role="group" aria-label={group.label} inert={!open}>
                <div>
                  {group.items.map((item) => (
                    <button
                      type="button"
                      key={item}
                      className={`admin-nav-item${tab === item ? " active" : ""}`}
                      aria-current={tab === item ? "page" : undefined}
                      onClick={() => void selectTab(item)}
                    >
                      {navLabel(item)}
                      {item === "enquiries" && unreadCount > 0 && (
                        <span className="admin-nav-badge" aria-label={`${unreadCount} new`}>{unreadCount}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
        <button
          className="btn btn-dark admin-signout"
          type="button"
          onClick={() => void logout()}
        >
          Sign out
        </button>
      </aside>
      <section>
        {showEnquiryAlert && (
          <div className="admin-toast admin-toast-enquiry" role="status" aria-live="polite">
            <span>
              {unreadCount} new {unreadCount === 1 ? "enquiry" : "enquiries"}
            </span>
            <span className="admin-toast-actions">
              <button
                className="admin-toast-view"
                type="button"
                onClick={() => {
                  dismissEnquiryAlert();
                  void selectTab("enquiries");
                }}
              >
                View
              </button>
              <button aria-label="Dismiss notification" type="button" onClick={dismissEnquiryAlert}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                  <path d="m5 5 10 10M15 5 5 15" />
                </svg>
              </button>
            </span>
          </div>
        )}
        {!adminBusyMessage && adminNotice && !showEnquiryAlert && (
          <div
            className={`admin-toast${adminNoticeLeaving ? " admin-toast-leaving" : ""}`}
            role="status"
            aria-live="polite"
          >
            <span>{adminNotice}</span>
            <button
              aria-label="Dismiss notification"
              type="button"
              onClick={() => dismissAdminNotice()}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                <path d="m5 5 10 10M15 5 5 15" />
              </svg>
            </button>
          </div>
        )}
        {replyingEnquiry && (
          <div
            className="admin-confirm-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeEnquiryReply();
            }}
          >
            <form
              aria-labelledby="enquiry-reply-title"
              aria-modal="true"
              className="admin-confirm-modal admin-reply-modal"
              role="dialog"
              onSubmit={sendEnquiryReply}
              noValidate
            >
              <h2 id="enquiry-reply-title">Reply to {replyingEnquiry.name || "customer"}</h2>
              <p>
                Sending to <strong>{replyingEnquiry.email}</strong>
              </p>
              {config && !config.resend && (
                <p className="admin-reply-error" role="alert">
                  Email sending is not configured. Add Resend to send replies.
                </p>
              )}
              <label className="field">
                <span>{replyingEnquiry.gmailThreaded ? "Conversation subject (kept for Gmail threading)" : "Subject"}</span>
                <input
                  readOnly={replyingEnquiry.gmailThreaded}
                  value={replySubject}
                  maxLength={200}
                  onChange={(event) => setReplySubject(event.target.value)}
                  disabled={sendingReply}
                />
              </label>
              <label className="field">
                <span>Message</span>
                <textarea
                  value={replyMessage}
                  rows={8}
                  maxLength={10000}
                  onChange={(event) => setReplyMessage(event.target.value)}
                  disabled={sendingReply}
                  autoFocus
                />
              </label>
              {replyError && (
                <p className="admin-reply-error" role="alert">
                  {replyError}
                </p>
              )}
              <div className="admin-confirm-actions">
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={closeEnquiryReply}
                  disabled={sendingReply}
                >
                  Cancel
                </button>
                <button
                  className={`btn btn-dark admin-confirm-danger${sendingReply ? " btn-loading" : ""}`}
                  type="submit"
                  disabled={sendingReply || (config ? !config.resend : false)}
                >
                  {sendingReply && <span className="btn-spinner" aria-hidden="true" />}
                  Send reply
                </button>
              </div>
            </form>
          </div>
        )}
        {deleteTarget && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteTarget(null); }}>
            <div aria-labelledby="delete-product-title" aria-modal="true" className="admin-confirm-modal" role="dialog">
              <h2 id="delete-product-title">Delete product</h2>
              <p>Are you sure you want to delete {deleteTarget.name}? This can&apos;t be undone.</p>
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setDeleteTarget(null)}>Cancel</button>
                <button className="btn btn-dark admin-confirm-danger" type="button" onClick={() => { const id = deleteTarget.id; setDeleteTarget(null); void removeProduct(id).then(() => setArchivedProducts((current) => current.filter((item) => item.id !== id))); }}>Delete</button>
              </div>
            </div>
          </div>
        )}
        {trackingOrder && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !trackingBusy) setTrackingOrder(null); }}>
            <form aria-labelledby="tracking-title" aria-modal="true" className="admin-confirm-modal" role="dialog" onSubmit={saveTracking} noValidate>
              <h2 id="tracking-title">{trackingOrder.trackingNumber ? "Edit tracking number" : "Add tracking number"}</h2>
              <p>Upload a photo of the postage receipt or label and the tracking number will be read for you, or type it in.</p>
              <label className="admin-reference-dropzone admin-gallery-dropzone" htmlFor="tracking-image" tabIndex={0}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); scanTracking(Array.from(event.dataTransfer.files).find((item) => item.type.startsWith("image/"))); }}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); document.getElementById("tracking-image")?.click(); } }}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                </svg>
                <span>{trackingBusy === "scan" ? "Reading tracking number…" : "Click to upload a photo"}</span>
                <small>or drag and drop · JPG, PNG or WebP</small>
                <input id="tracking-image" type="file" accept="image/*" disabled={!!trackingBusy} onChange={(event) => { scanTracking(event.target.files?.[0]); event.target.value = ""; }} />
              </label>
              <label className="field">
                <span>Shipping tracking number</span>
                <input type="text" autoComplete="off" placeholder="e.g. 3456789012" maxLength={100} value={trackingValue} onChange={(event) => setTrackingValue(event.target.value)} disabled={!!trackingBusy} />
              </label>
              {trackingError && <p className="admin-reply-error" role="alert">{trackingError}</p>}
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setTrackingOrder(null)} disabled={!!trackingBusy}>Cancel</button>
                <button className={`btn btn-dark admin-confirm-danger${trackingBusy === "save" ? " btn-loading" : ""}`} type="submit" disabled={!!trackingBusy}>
                  {trackingBusy === "save" && <span className="btn-spinner" aria-hidden="true" />}
                  Save
                </button>
              </div>
            </form>
          </div>
        )}
        {fulfilledOrder && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !fulfilledSending) setFulfilledOrder(null); }}>
            <form aria-labelledby="fulfilled-title" aria-modal="true" className="admin-confirm-modal" role="dialog" onSubmit={sendFulfilled} noValidate>
              <h2 id="fulfilled-title">{fulfilledCompleting ? "Mark as complete" : fulfilledOrder.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</h2>
              <p>{orderCollection(fulfilledOrder).includes("Postage") ? "Lets the customer know their order has been posted, using your Postage fulfillment email template." : "Lets the customer know their order has been fulfilled, using your Order fulfillment email template."}</p>
              <label className={`field${fulfilledCompleting && !fulfilledSendEmail ? " admin-fulfilled-disabled" : ""}`}>
                <span>Email to send to</span>
                <input type="email" autoFocus autoComplete="off" placeholder="name@example.com" maxLength={200} value={fulfilledEmail} onChange={(event) => setFulfilledEmail(event.target.value)} disabled={fulfilledSending || (fulfilledCompleting && !fulfilledSendEmail)} />
              </label>
              {fulfilledCompleting && (
                <label className="admin-fulfilled-check">
                  <input type="checkbox" checked={fulfilledSendEmail} onChange={(event) => setFulfilledSendEmail(event.target.checked)} disabled={fulfilledSending} />
                  <span>Send order fulfillment email</span>
                </label>
              )}
              {orderCollection(fulfilledOrder).includes("Postage") && (
                <label className="field">
                  <span>Shipping tracking number</span>
                  <input type="text" autoComplete="off" placeholder="e.g. 3456789012" maxLength={100} value={fulfilledTracking} onChange={(event) => setFulfilledTracking(event.target.value)} disabled={fulfilledSending} />
                </label>
              )}
              {fulfilledError && <p className="admin-reply-error" role="alert">{fulfilledError}</p>}
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setFulfilledOrder(null)} disabled={fulfilledSending}>Cancel</button>
                <button className={`btn btn-dark admin-confirm-danger${fulfilledSending ? " btn-loading" : ""}`} type="submit" disabled={fulfilledSending}>
                  {fulfilledSending && <span className="btn-spinner" aria-hidden="true" />}
                  {fulfilledCompleting ? "Complete" : "Send email"}
                </button>
              </div>
            </form>
          </div>
        )}
        {invoiceOrder && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !invoicingOrderId) setInvoiceOrder(null); }}>
            <form aria-labelledby="invoice-title" aria-modal="true" className="admin-confirm-modal" role="dialog" onSubmit={sendInvoice} noValidate>
              <h2 id="invoice-title">{invoiceOrder.invoice ? "Resend invoice" : "Send invoice"}</h2>
              <p>A PDF invoice with your bank details will be emailed to the address below.</p>
              <label className="field">
                <span>Email to send the invoice</span>
                <input type="email" autoFocus autoComplete="off" placeholder="name@example.com" maxLength={200} value={invoiceEmail} onChange={(event) => setInvoiceEmail(event.target.value)} disabled={!!invoicingOrderId} />
              </label>
              <label className="field">
                <span>Payment due date</span>
                <div className="admin-dmy" role="group" aria-label="Payment due date">
                  {([["DD", 2, 2], ["MM", 2, 1], ["YYYY", 4, 0]] as const).map(([label, length, part], index) => {
                    const parts = (invoiceDue || "--").split("-");
                    const value = parts[part] ?? "";
                    return (
                      <span key={label} className="admin-dmy-part">
                        {index > 0 && <i aria-hidden="true">/</i>}
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder={label}
                          aria-label={label}
                          maxLength={length}
                          value={value}
                          disabled={!!invoicingOrderId}
                          style={{ width: `${length + 1.2}ch` }}
                          onChange={(event) => {
                            const next = [parts[0] ?? "", parts[1] ?? "", parts[2] ?? ""];
                            next[part] = event.target.value.replace(/\D/g, "").slice(0, length);
                            setInvoiceDue(next.join("-"));
                            if (next[part].length === length && index < 2) {
                              const inputs = event.currentTarget.closest(".admin-dmy")?.querySelectorAll("input");
                              inputs?.[index + 1]?.focus();
                            }
                          }}
                        />
                      </span>
                    );
                  })}
                  <button
                    type="button"
                    className="admin-dmy-picker"
                    aria-label="Choose date from calendar"
                    aria-expanded={dueCalOpen}
                    disabled={!!invoicingOrderId}
                    onClick={() => setDueCalOpen((open) => !open)}
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
                  </button>
                  {dueCalOpen && (
                    <CalendarPopover
                      value={invoiceDue}
                      onClose={() => setDueCalOpen(false)}
                      onSelect={(iso) => { setInvoiceDue(iso); setDueCalOpen(false); }}
                    />
                  )}
                </div>
              </label>
              {invoiceError && <p className="admin-reply-error" role="alert">{invoiceError}</p>}
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setInvoiceOrder(null)} disabled={!!invoicingOrderId}>Cancel</button>
                <button className={`btn btn-dark admin-confirm-danger${invoicingOrderId ? " btn-loading" : ""}`} type="submit" disabled={!!invoicingOrderId}>
                  {invoicingOrderId && <span className="btn-spinner" aria-hidden="true" />}
                  {invoiceOrder.invoice ? "Resend invoice" : "Send invoice"}
                </button>
              </div>
            </form>
          </div>
        )}
        {(creatingOrder || editingOrder) && (
          <AdminCreateOrder
            products={managedProducts}
            archivedProducts={archivedProducts}
            pickupDates={managedPickupDates}
            deliveryDates={managedDeliveryDates}
            order={editingOrder as unknown as Record<string, unknown> | null}
            onClose={() => { setCreatingOrder(false); setEditingOrder(null); }}
            onCreated={(order) => {
              const editing = Boolean(editingOrder);
              setCreatingOrder(false);
              setEditingOrder(null);
              setData((current) =>
                current
                  ? { ...current, orders: editing ? (current.orders as Order[]).map((item) => (item.id === order.id ? (order as Order) : item)) : [order, ...(current.orders as Order[])] }
                  : current,
              );
              finishAdminAction(editing ? "Order updated" : "Order created");
            }}
          />
        )}
        {orderPendingDeletion && (
          <div
            className="admin-confirm-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !deletingOrder) setOrderPendingDeletion(null);
            }}
          >
            <div
              aria-labelledby="order-delete-title"
              aria-describedby="order-delete-copy"
              aria-modal="true"
              className="admin-confirm-modal"
              role="dialog"
            >
              <h2 id="order-delete-title">Delete this order?</h2>
              <p id="order-delete-copy">
                This will permanently delete order{" "}
                <strong>{orderPendingDeletion.id?.slice(0, 8).toUpperCase()}</strong>
                {orderPendingDeletion.customer?.name ? <> for <strong>{orderPendingDeletion.customer.name}</strong></> : null}. This can&apos;t be undone.
              </p>
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setOrderPendingDeletion(null)} disabled={deletingOrder}>
                  Keep order
                </button>
                <button className={`btn btn-dark admin-confirm-danger${deletingOrder ? " btn-loading" : ""}`} type="button" onClick={() => void deleteOrder()} disabled={deletingOrder}>
                  {deletingOrder && <span className="btn-spinner" aria-hidden="true" />}
                  Yes, delete it
                </button>
              </div>
            </div>
          </div>
        )}
        {enquiryPendingDeletion && (
          <div
            className="admin-confirm-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !deletingEnquiryId)
                setEnquiryPendingDeletion(null);
            }}
          >
            <div
              aria-labelledby="enquiry-delete-title"
              aria-describedby="enquiry-delete-copy"
              aria-modal="true"
              className="admin-confirm-modal"
              role="dialog"
            >
              <h2 id="enquiry-delete-title">Delete this enquiry?</h2>
              <p id="enquiry-delete-copy">
                This will permanently delete the enquiry from{" "}
                <strong>{enquiryPendingDeletion.name}</strong>, including its reply
                history. This can&apos;t be undone.
              </p>
              <div className="admin-confirm-actions">
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={() => setEnquiryPendingDeletion(null)}
                  disabled={Boolean(deletingEnquiryId)}
                >
                  Keep enquiry
                </button>
                <button
                  className={`btn btn-dark admin-confirm-danger${deletingEnquiryId ? " btn-loading" : ""}`}
                  type="button"
                  onClick={() => void deleteEnquiry()}
                  disabled={Boolean(deletingEnquiryId)}
                >
                  {deletingEnquiryId && <span className="btn-spinner" aria-hidden="true" />}
                  Yes, delete it
                </button>
              </div>
            </div>
          </div>
        )}
        {extendingDate && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !extendingSaving) setExtendingDate(null); }}>
            <form aria-labelledby="extend-title" aria-modal="true" className="admin-confirm-modal admin-extend-modal" role="dialog" onSubmit={saveExtendDate} noValidate>
              <h2 id="extend-title">Extend this {dateNoun} window</h2>
              <p>
                Choose when orders close for <strong>{formatPickupDate(extendingDate.date)}</strong>. Customers can order until then.
              </p>
              <div className={`field${extendErrors.date ? " has-error" : ""}`}>
                <label htmlFor="extend-date">Closing date</label>
                <DatePicker id="extend-date" value={extendDate} onChange={(value) => { setExtendDate(value); setExtendErrors({}); }} />
                {extendErrors.date && <p className="field-error" role="alert">{extendErrors.date}</p>}
              </div>
              <div className={`field${extendErrors.time ? " has-error" : ""}`}>
                <label htmlFor="extend-time">Closing time (Melbourne)</label>
                <TimePicker id="extend-time" label="Closing time" value={extendTime} onChange={(value) => { setExtendTime(value); setExtendErrors({}); }} />
                {extendErrors.time && <p className="field-error" role="alert">{extendErrors.time}</p>}
              </div>
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setExtendingDate(null)} disabled={extendingSaving}>Cancel</button>
                <button className={`btn btn-dark admin-confirm-danger${extendingSaving ? " btn-loading" : ""}`} type="submit" disabled={extendingSaving}>
                  {extendingSaving && <span className="btn-spinner" aria-hidden="true" />}
                  Extend
                </button>
              </div>
            </form>
          </div>
        )}
        {closingDate && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !closingSaving) setClosingDate(null); }}>
            <div aria-labelledby="close-window-title" aria-modal="true" className="admin-confirm-modal" role="dialog">
              <h2 id="close-window-title">Close this {dateNoun} window?</h2>
              <p>
                This will close <strong>{formatPickupDate(closingDate.date)}</strong> now. Customers will no longer be able to order for this {dateNoun} window. You can extend it again later.
              </p>
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={() => setClosingDate(null)} disabled={closingSaving}>Keep open</button>
                <button className={`btn btn-dark admin-confirm-danger${closingSaving ? " btn-loading" : ""}`} type="button" onClick={() => void closeWindowNow()} disabled={closingSaving}>
                  {closingSaving && <span className="btn-spinner" aria-hidden="true" />}
                  Close window
                </button>
              </div>
            </div>
          </div>
        )}
        {pickupDatePendingRemoval && (
          <div
            className="admin-confirm-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget)
                setPickupDatePendingRemoval(null);
            }}
          >
            <div
              aria-labelledby="pickup-remove-title"
              aria-describedby="pickup-remove-copy"
              aria-modal="true"
              className="admin-confirm-modal"
              role="dialog"
            >
              <h2 id="pickup-remove-title">Remove this {dateNoun} window?</h2>
              <p id="pickup-remove-copy">
                This will remove{" "}
                <strong>
                  {formatPickupDate(pickupDatePendingRemoval.date)}
                </strong>{" "}
                from the checkout calendar. Customers will not be able to choose
                this {dateNoun} window once it is removed.
              </p>
              <div className="admin-confirm-actions">
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={() => setPickupDatePendingRemoval(null)}
                  disabled={Boolean(removingPickupDateId)}
                >
                  Keep window
                </button>
                <button
                  className={`btn btn-dark admin-confirm-danger${removingPickupDateId ? " btn-loading" : ""}`}
                  type="button"
                  onClick={() => void removePickupDate()}
                  disabled={Boolean(removingPickupDateId)}
                >
                  {removingPickupDateId && <span className="btn-spinner" aria-hidden="true" />}
                  Yes, remove it
                </button>
              </div>
            </div>
          </div>
        )}
        {emailingOrderId && (() => {
          const order = orders.find((item) => item.id === emailingOrderId);
          if (!order) return null;
          return (
            <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeOrderEmail(); }}>
              <form aria-labelledby="order-email-title" aria-modal="true" className="admin-confirm-modal admin-reply-modal" role="dialog" onSubmit={sendOrderEmail} noValidate>
                <h2 id="order-email-title">Email {order.customer?.name || "customer"}</h2>
                <p>Order <strong>{order.id ? order.id.slice(0, 8).toUpperCase() : "—"}</strong> · Sending to <strong>{order.customer?.email}</strong></p>
                {config && !config.resend && (
                  <p className="admin-reply-error" role="alert">Email sending is not configured. Add Resend to send emails.</p>
                )}
                <label className="field">
                  <span>Subject</span>
                  <input value={orderEmailSubject} maxLength={200} onChange={(event) => setOrderEmailSubject(event.target.value)} disabled={sendingOrderEmail} />
                </label>
                <label className="field">
                  <span>Message</span>
                  <textarea value={orderEmailMessage} rows={8} maxLength={10000} onChange={(event) => setOrderEmailMessage(event.target.value)} disabled={sendingOrderEmail} autoFocus />
                </label>
                {orderEmailError && <p className="admin-reply-error" role="alert">{orderEmailError}</p>}
                <div className="admin-confirm-actions">
                  <button className="btn btn-light" type="button" onClick={closeOrderEmail} disabled={sendingOrderEmail}>Cancel</button>
                  <button className={`btn btn-dark admin-confirm-danger${sendingOrderEmail ? " btn-loading" : ""}`} type="submit" disabled={sendingOrderEmail || (config ? !config.resend : false)}>{sendingOrderEmail && <span className="btn-spinner" aria-hidden="true" />}Send email</button>
                </div>
              </form>
            </div>
          );
        })()}
        {bulkOpen && (
          <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeBulkEmail(); }}>
            <form aria-labelledby="bulk-email-title" aria-modal="true" className="admin-confirm-modal admin-reply-modal" role="dialog" onSubmit={sendBulkEmail} noValidate>
              <div className="admin-bulk-head">
                <h2 id="bulk-email-title">Email {bulkSelected.length} order{bulkSelected.length === 1 ? "" : "s"}</h2>
              </div>
              <div className="admin-bulk-body">
              {config && !config.resend && (
                <p className="admin-reply-error" role="alert">Email sending is not configured. Add Resend to send emails.</p>
              )}
              <div className="field">
                <label>Recipients</label>
                <p className="admin-bulk-to">{bulkSelected.map((id) => orders.find((o) => o.id === id)).filter((o) => !!o).map((o, n) => (
                  <span key={o!.id}>{n > 0 && "; "}{o!.customer?.name || o!.customer?.email || "Customer"}</span>
                ))}</p>
              </div>
              <div className="field">
                <label id="bulk-template-label">Template</label>
                <PremiumSelect
                  labelId="bulk-template-label"
                  value={bulkTemplate}
                  disabled={bulkSending}
                  placeholder="Select a template"
                  options={[{ value: "fulfilled", label: "Order fulfillment" }, { value: "custom", label: "Custom email" }]}
                  onChange={(value) => setBulkTemplate(value as "fulfilled" | "custom")}
                />
              </div>
              {bulkTemplate === "fulfilled" ? (
                <small className="admin-bulk-hint">Uses your saved Order fulfillment template and marks each order as emailed.</small>
              ) : (
                <>
                  <label className="field">
                    <span>Subject</span>
                    <input value={bulkSubject} maxLength={200} onChange={(event) => setBulkSubject(event.target.value)} disabled={bulkSending} />
                  </label>
                  <label className="field">
                    <span>Message</span>
                    <textarea value={bulkMessage} rows={8} maxLength={10000} onChange={(event) => setBulkMessage(event.target.value)} disabled={bulkSending} />
                  </label>
                  <small className="admin-bulk-hint">Use {"{{customerName}}"} and {"{{orderNumber}}"} to personalise.</small>
                </>
              )}
              {bulkError && <p className="admin-reply-error" role="alert">{bulkError}</p>}
              <div className="admin-confirm-actions">
                <button className="btn btn-light" type="button" onClick={closeBulkEmail} disabled={bulkSending}>Cancel</button>
                <button className={`btn btn-dark admin-confirm-danger${bulkSending ? " btn-loading" : ""}`} type="submit" disabled={bulkSending || (config ? !config.resend : false)}>{bulkSending && <span className="btn-spinner" aria-hidden="true" />}Send {bulkSelected.length} email{bulkSelected.length === 1 ? "" : "s"}</button>
              </div>
              </div>
            </form>
          </div>
        )}
        {viewOrderId && (() => {
          const order = orders.find((item) => item.id === viewOrderId);
          if (!order) return null;
          return (
            <div className="admin-confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewOrderId(null); }}>
              <div aria-labelledby="order-view-title" aria-modal="true" className="admin-confirm-modal admin-order-modal" role="dialog">
                <div className="admin-order-head">
                <h2 id="order-view-title">{order.customer?.name || "Order"}</h2>
                <button className="btn btn-light admin-order-close" type="button" aria-label="Close modal" title="Close" onClick={() => setViewOrderId(null)}>
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                    <path d="m5 5 10 10M15 5 5 15" />
                  </svg>
                </button>
                </div>
                <div className="admin-order-scroll">
                <dl className="admin-order-details">
                  <div><dt>Order number</dt><dd>{order.id ? order.id.slice(0, 8).toUpperCase() : "—"}</dd></div>
                  {order.manual ? <div><dt>Order type</dt><dd>Custom order</dd></div> : null}
                  <div><dt>Email</dt><dd>{order.customer?.email || "—"}</dd></div>
                  {order.customer?.phone ? <div><dt>Phone</dt><dd>{order.customer.phone}</dd></div> : null}
                  <div><dt>Collection</dt><dd>{order.fulfilment === "delivery" ? "Delivery" : order.fulfilment === "postage" ? "Postage" : "Pickup"}</dd></div>
                  {order.fulfilment === "delivery" && order.delivery ? (
                    <>
                      <div><dt>Delivery name</dt><dd>{order.delivery.name || "—"}</dd></div>
                      <div><dt>Delivery address</dt><dd>{`${order.delivery.street}, ${order.delivery.suburb} ${order.delivery.state || "VIC"} ${order.delivery.postcode}`}</dd></div>
                      <div><dt>Address entry</dt><dd>{order.delivery.source === "manual" ? "Entered manually" : order.delivery.source === "autofill" ? "Autofilled" : "—"}</dd></div>
                    </>
                  ) : null}
                  {order.fulfilment === "postage" && order.delivery ? (
                    <>
                      <div><dt>Postage name</dt><dd>{order.delivery.name || "—"}</dd></div>
                      <div><dt>Postage address</dt><dd>{`${order.delivery.street}, ${order.delivery.suburb} ${order.delivery.state || "VIC"} ${order.delivery.postcode}`}</dd></div>
                      {order.postageDate ? <div><dt>Postage date</dt><dd>{formatPickupDate(order.postageDate)}</dd></div> : null}
                      {order.postageFee ? <div><dt>Postage fee</dt><dd>{`$${order.postageFee.toFixed(2)}`}</dd></div> : null}
                    </>
                  ) : null}
                  {order.fulfilment === "delivery" && order.deliverySlot?.date ? (
                    <>
                      <div><dt>Delivery date</dt><dd>{/^\d{4}-\d{2}-\d{2}$/.test(order.deliverySlot.date) ? formatPickupDate(order.deliverySlot.date) : order.deliverySlot.date}</dd></div>
                      {order.deliverySlot.window ? <div><dt>Delivery window</dt><dd>{order.deliverySlot.window}</dd></div> : null}
                    </>
                  ) : null}
                  {order.fulfilment !== "delivery" && order.lines?.some((line) => line.pickupDate) ? (
                    <>
                      <div><dt>Pickup date</dt><dd>{Array.from(new Set(order.lines.filter((line) => line.pickupDate).map((line) => (/^\d{4}-\d{2}-\d{2}$/.test(line.pickupDate as string) ? formatPickupDate(line.pickupDate as string) : line.pickupDate)))).join(", ")}</dd></div>
                      {order.lines.some((line) => line.pickupWindow) ? <div><dt>Pickup window</dt><dd>{Array.from(new Set(order.lines.map((line) => line.pickupWindow).filter(Boolean))).join(", ")}</dd></div> : null}
                    </>
                  ) : null}
                  {order.fulfilment === "delivery" && typeof order.deliveryFee === "number" ? <div><dt>Delivery fee</dt><dd>{order.deliveryFee > 0 ? `$${order.deliveryFee.toFixed(2)}` : "Free"}</dd></div> : null}
                  {order.fulfilment !== "delivery" && order.fulfilment !== "postage" && order.pickupFee ? <div><dt>Pickup fee</dt><dd>{`$${order.pickupFee.toFixed(2)}`}</dd></div> : null}
                  <div><dt>Total</dt><dd>{orderTotalLabel(order)}</dd></div>
                  <div><dt>Payment</dt><dd>{order.paymentStatus ? order.paymentStatus.charAt(0).toUpperCase() + order.paymentStatus.slice(1) : "—"}</dd></div>
                  <div><dt>Created</dt><dd>{order.createdAt?.slice(0, 10)}</dd></div>
                  <div>
                    <dt>Items</dt>
                    <dd className="admin-order-items">
                      {order.lines?.map((line, index) => (
                        <div key={index}><strong>{line.quantity ?? 1} × {line.productName}</strong><span>{line.variantLabel}{line.contents?.length ? ` (${line.contents.map((c) => `${c.quantity} × ${c.name}`).join(", ")})` : ""}{typeof line.unitPrice === "number" ? ` · $${line.unitPrice.toFixed(2)} each` : ""}</span></div>
                      ))}
                      {order.card && (
                        <div>
                          <strong>{order.card.quantity ?? 1} × {order.card.label || "Club Crumbie Card"}</strong>
                          {typeof order.card.price === "number" && <span>${order.card.price.toFixed(2)} each</span>}
                          {(order.card.names?.some(Boolean) || order.card.messages?.some(Boolean)) && (
                            <ol className="admin-card-messages">
                              {(order.card.messages ?? []).map((message, index) => (
                                <li key={index}>{order.card?.names?.[index] ? <strong>{order.card.names[index]}: </strong> : null}{message || <em>blank</em>}{order.card?.products?.[index] ? ` (${order.card.products[index]})` : ""}</li>
                              ))}
                            </ol>
                          )}
                        </div>
                      )}
                    </dd>
                  </div>
                  {order.notes ? <div><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{order.notes}</dd></div> : null}
                </dl>
                {order.invoice ? (
                  <div className="admin-order-emails">
                    <h3>Invoices sent</h3>
                    <table className="admin-sent-table">
                      <tbody>
                        {(order.invoices?.length ? order.invoices : [order.invoice]).map((sent, index) => (
                          <tr key={index}>
                            <td>{sent.to}</td>
                            <td><time dateTime={sent.sentAt}>{new Date(sent.sentAt).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}</time></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {order.emails?.length ? (
                  <div className="admin-order-emails">
                    <h3>Emails sent</h3>
                    <ol>
                      {order.emails.map((email, index) => (
                        <li key={index}>
                          <div><strong>{email.subject}</strong><time dateTime={email.sentAt}>{new Date(email.sentAt).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}</time></div>
                          <p>{email.message}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
                </div>
              </div>
            </div>
          );
        })()}
        {blockedPickupDateRemoval && (
          <div
            className="admin-confirm-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget)
                setBlockedPickupDateRemoval(null);
            }}
          >
            <div
              aria-labelledby="pickup-blocked-title"
              aria-describedby="pickup-blocked-copy"
              aria-modal="true"
              className="admin-confirm-modal"
              role="dialog"
            >
              <h2 id="pickup-blocked-title">This {dateNoun} window has orders</h2>
              <p id="pickup-blocked-copy">
                You are about to remove{" "}
                <strong>
                  {formatPickupDate(blockedPickupDateRemoval.pickupDate.date)}
                </strong>
                . Existing orders keep this {dateNoun} window, but customers
                will no longer be able to choose it.
              </p>
              <p>
                {blockedPickupDateRemoval.orderCount}{" "}
                {blockedPickupDateRemoval.orderCount === 1
                  ? "order is"
                  : "orders are"}{" "}
                currently using this {dateNoun} window.
              </p>
              <div className="admin-confirm-actions">
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={() => setBlockedPickupDateRemoval(null)}
                >
                  Keep window
                </button>
                <button
                  className="btn btn-dark admin-confirm-danger"
                  type="button"
                  onClick={() => {
                    const target = blockedPickupDateRemoval.pickupDate;
                    setBlockedPickupDateRemoval(null);
                    void removePickupDate(target);
                  }}
                >
                  Remove anyway
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="admin-section-heading">
          <div className="admin-section-title">
            <h1>{tab === "dashboard" ? "Admin portal" : navLabel(tab)}</h1>
          </div>
          <div className="admin-section-actions">
            {tab === "orders" && (
              <>
                {bulkSelecting ? (
                  <>
                    <button type="button" className="btn btn-light" onClick={stopBulkSelecting}>
                      Cancel
                    </button>
                    <button type="button" className="btn btn-dark" disabled={!bulkSelected.length} onClick={() => { setBulkError(""); setBulkOpen(true); }}>
                      Email {bulkSelected.length || ""} selected
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn-light" onClick={() => setBulkSelecting(true)}>
                      Send bulk email
                    </button>
                    <button type="button" className="btn btn-dark" onClick={() => setCreatingOrder(true)}>
                      Create order
                    </button>
                  </>
                )}
              </>
            )}
            {tab === "products" && (
              <>
                <input id="product-modal-toggle" type="checkbox" hidden />
                <label
                  className="btn btn-dark admin-product-open"
                  htmlFor="product-modal-toggle"
                  onClick={startNewProduct}
                >
                  Create product
                </label>
              </>
            )}
            {(tab === "pickup windows" || tab === "delivery windows") && (
              <>
                <input
                  id="pickup-modal-toggle"
                  type="checkbox"
                  hidden
                  onChange={(event) => {
                    if (event.target.checked) resetPickupForm();
                  }}
                />
                <label
                  className="btn btn-dark admin-pickup-open"
                  htmlFor="pickup-modal-toggle"
                >
                  Add {dateNoun} window
                </label>
              </>
            )}
            {tab === "newsletter" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingNewsletter(true)}>
                Create newsletter
              </button>
            )}
            {tab === "page content" && (
              <button className="btn btn-light admin-pickup-open" type="button" onClick={toggleAccordions}>
                <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" style={{ marginRight: 8 }}>
                  <path d={accordionsAllOpen ? "m4 10 4-4 4 4" : "m4 6 4 4 4-4"} />
                </svg>
                {accordionsAllOpen ? "Collapse all" : "Expand all"}
              </button>
            )}
            {tab === "gift cards" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingGift(true)}>
                Create gift card
              </button>
            )}
            {tab === "drops" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingDrop(true)}>
                Create sales event
              </button>
            )}
            {tab === "discounts" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingDiscount(true)}>
                Create discount
              </button>
            )}
            {tab === "recipes" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingRecipe(true)}>
                Create recipe
              </button>
            )}
            {tab === "ingredients" && (
              <button className="btn btn-dark admin-pickup-open" type="button" onClick={() => setComposingIngredient(true)}>
                Create ingredient
              </button>
            )}
          </div>
        </div>
        {tab === "orders" && (() => {
          const visibleOrders = orders.filter((order) => {
            const o = order as Order;
            if (orderCollectionFilter !== "all" && !orderCollection(o as Order).split(", ").includes(orderCollectionFilter)) return false;
            if (orderStatusFilter === "completed" && !isOrderDone(o)) return false;
            if (orderStatusFilter === "open" && isOrderDone(o)) return false;
            if (orderPaymentFilter === "unpaid" && !awaitingPayment(o)) return false;
            if (orderPaymentFilter === "paid" && awaitingPayment(o)) return false;
            if (orderEmailFilter === "unsent" && (!o.customer?.email || o.fulfilledEmailSentAt)) return false;
            if (orderEmailFilter === "sent" && !o.fulfilledEmailSentAt) return false;
            if (orderEmailFilter === "noaddress" && o.customer?.email) return false;
            if (orderAddressFilter === "autofill" && o.delivery?.source === "manual") return false;
            if (orderAddressFilter === "autofill" && !o.delivery) return false;
            if (orderAddressFilter === "manual" && o.delivery?.source !== "manual") return false;
            if (orderCardFilter === "custom" && !o.manual) return false;
            if (orderCardFilter === "website" && o.manual) return false;
            if (orderCardFilter === "with" && !o.card) return false;
            if (orderCardFilter === "without" && o.card) return false;
            const hasGift = (o.lines ?? []).some((l) => l.fulfilment === ("gift" as string));
            if (orderGiftFilter === "with" && !hasGift) return false;
            if (orderGiftFilter === "without" && hasGift) return false;
            const needle = orderQuery.trim().toLowerCase();
            if (needle) {
              const haystack = [
                o.id,
                o.id?.slice(0, 8),
                o.customer?.name,
                o.customer?.email,
                o.delivery?.name,
                ...(o.lines || []).map((line) => line.productName),
                o.card ? o.card.label || "Club Crumbie Card" : "",
              ].join(" ").toLowerCase();
              if (!haystack.includes(needle)) return false;
            }
            return true;
          }).sort((a, b) => Number(isOrderDone(a as Order)) - Number(isOrderDone(b as Order)));
          return (
          <>
          <div className="field admin-orders-search">
            <label htmlFor="order-search">Search</label>
            <SearchInput id="order-search" placeholder="Order, name, email or item" value={orderQuery} onChange={setOrderQuery} />
          </div>
          <div className="admin-enquiry-filters">
            <div className="admin-enquiry-filter">
              <span id="order-collection-filter-label">Collection</span>
              <PremiumSelect
                labelId="order-collection-filter-label"
                value={orderCollectionFilter}
                options={[
                  { value: "all", label: "All collections" },
                  { value: "Pickup", label: "Pickup" },
                  { value: "Delivery", label: "Delivery" },
                  { value: "Digital", label: "Digital" },
                  { value: "Postage", label: "Postage" },
                ]}
                placeholder="All collections"
                onChange={setOrderCollectionFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-card-filter-label">Card</span>
              <PremiumSelect
                labelId="order-card-filter-label"
                value={orderCardFilter}
                options={[
                  { value: "all", label: "All orders" },
                  { value: "website", label: "Website orders" },
                  { value: "custom", label: "Custom orders" },
                  { value: "with", label: "Card" },
                  { value: "without", label: "No card" },
                ]}
                placeholder="All orders"
                onChange={setOrderCardFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-gift-filter-label">Gift card</span>
              <PremiumSelect
                labelId="order-gift-filter-label"
                value={orderGiftFilter}
                options={[
                  { value: "all", label: "All gift cards" },
                  { value: "with", label: "Gift card" },
                  { value: "without", label: "No gift card" },
                ]}
                placeholder="All gift cards"
                onChange={setOrderGiftFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-address-filter-label">Address entry</span>
              <PremiumSelect
                labelId="order-address-filter-label"
                value={orderAddressFilter}
                options={[
                  { value: "all", label: "All addresses" },
                  { value: "autofill", label: "Autofilled" },
                  { value: "manual", label: "Entered manually" },
                ]}
                placeholder="All addresses"
                onChange={setOrderAddressFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-status-filter-label">Status</span>
              <PremiumSelect
                labelId="order-status-filter-label"
                value={orderStatusFilter}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "open", label: "Incomplete" },
                  { value: "completed", label: "Complete" },
                ]}
                placeholder="All statuses"
                onChange={setOrderStatusFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-payment-filter-label">Payment</span>
              <PremiumSelect
                labelId="order-payment-filter-label"
                value={orderPaymentFilter}
                options={[
                  { value: "all", label: "All payments" },
                  { value: "unpaid", label: "Unpaid" },
                  { value: "paid", label: "Paid" },
                ]}
                placeholder="All payments"
                onChange={setOrderPaymentFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="order-email-filter-label">Fulfillment email</span>
              <PremiumSelect
                labelId="order-email-filter-label"
                value={orderEmailFilter}
                options={[
                  { value: "all", label: "All emails" },
                  { value: "unsent", label: "Not emailed" },
                  { value: "sent", label: "Emailed" },
                  { value: "noaddress", label: "No email address" },
                ]}
                placeholder="All emails"
                onChange={setOrderEmailFilter}
              />
            </div>
            {(orderCollectionFilter !== "all" || orderCardFilter !== "all" || orderGiftFilter !== "all" || orderAddressFilter !== "all" || orderStatusFilter !== "all" || orderPaymentFilter !== "all" || orderEmailFilter !== "all") && (
              <button
                type="button"
                className="admin-filter-reset"
                onClick={() => {
                  setOrderCollectionFilter("all");
                  setOrderCardFilter("all");
                  setOrderGiftFilter("all");
                  setOrderAddressFilter("all");
                  setOrderStatusFilter("all");
                  setOrderPaymentFilter("all");
                  setOrderEmailFilter("all");
                }}
              >
                Reset filters
              </button>
            )}
          </div>
          <table className="table admin-stack-table admin-orders-table">
            <thead>
              <tr>
                <th className="admin-status-col" title={bulkSelecting ? "Select all" : "Completed"}>{bulkSelecting ? (
                  <input type="checkbox" className="admin-bulk-check" aria-label="Select all orders" checked={visibleOrders.some((o) => o.customer?.email) && visibleOrders.filter((o) => o.customer?.email).every((o) => bulkSelected.includes(o.id ?? ""))} onChange={(event) => setBulkSelected(event.target.checked ? visibleOrders.filter((o) => o.customer?.email).map((o) => o.id ?? "") : [])} />
                ) : (<><span className="sr-only">Completed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.8" /></svg></>)}</th>
<th className="admin-status-col admin-emailed-col" title="Emailed"><span className="sr-only">Emailed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></svg></th>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Collection</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleOrders.length ? (
                visibleOrders.map((order) => (
                  <tr key={order.id} className={isOrderDone(order) ? "is-completed" : undefined}>
                    <td data-label="Completed" className="admin-status-col">
                      {bulkSelecting ? (
                        <input type="checkbox" className="admin-bulk-check" aria-label={`Select order ${order.id?.slice(0, 8).toUpperCase()}`} disabled={!order.customer?.email} checked={bulkSelected.includes(order.id ?? "")} onChange={(event) => setBulkSelected((current) => (event.target.checked ? [...current, order.id ?? ""] : current.filter((id) => id !== order.id)))} />
                      ) : awaitingPayment(order) ? (
<span className="admin-unpaid-dot" aria-label="Awaiting payment" title="Awaiting payment" role="img" />
) : isOrderDone(order) ? (
                        <svg className="admin-status-tick" aria-label="Completed" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      ) : (
                        <span className="admin-status-dash" aria-label="Not completed" role="img">–</span>
                      )}
                    </td>
<td data-label="Emailed" className="admin-status-col admin-emailed-col">
{order.fulfilledEmailSentAt ? (
<svg className="admin-status-tick" aria-label="Fulfillment email sent" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
order.customer?.email ? <span className="admin-status-dash" aria-label="Fulfillment email not sent" role="img">–</span> : <svg className="admin-status-tick admin-status-cross" aria-label="No customer email" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
)}
</td>
                    <td data-label="Order">{order.id ? <button type="button" className="admin-recipe-name-link" onClick={() => setViewOrderId(order.id ?? null)}>{order.id.slice(0, 8).toUpperCase()}</button> : "—"}</td>
                    <td data-label="Customer" className="admin-order-customer">
                      <strong>{order.customer?.name}</strong>
                      <span>{order.customer?.email}</span>
                    </td>
                    <td data-label="Items" className="admin-order-items">
                      <div>
                        <strong>{order.lines?.[0] ? order.lines[0].productName : order.card ? "Club Crumbie Card" : "—"}</strong>
                        {(order.lines?.length ?? 0) + (order.card && order.lines?.length ? 1 : 0) > 1 && (
                          <span>+{(order.lines?.length ?? 0) + (order.card ? 1 : 0) - 1} more</span>
                        )}
                      </div>
                    </td>
                    <td data-label="Collection">{orderCollection(order)}</td>
                    <td className="admin-table-action">
                      {order.id && (
                        <div className="admin-kebab">
                          <button
                            aria-expanded={orderMenuId === order.id}
                            aria-haspopup="menu"
                            aria-label="Order actions"
                            className="admin-kebab-trigger"
                            type="button"
                            onClick={() => setOrderMenuId((current) => (current === order.id ? null : order.id!))}
                          >
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                              <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                            </svg>
                          </button>
                          {orderMenuId === order.id && (
                            <div className="admin-kebab-menu" role="menu">
<button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setViewOrderId(order.id ?? null); }}>View</button>
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => (isOrderDone(order) || order.fulfilledEmailSentAt ? completeOrder(order, !isOrderDone(order)) : openFulfilled(order, true))}>{isOrderDone(order) ? "Mark as incomplete" : "Mark as complete"}</button>}
{(order.lines || []).some((line) => (line.fulfilment as string) !== "gift") && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setEditingOrder(order); }}>Edit order</button>}
{order.customer?.email && <button role="menuitem" type="button" onClick={() => openOrderEmail(order)}>Send email</button>}
{orderCollection(order).includes("Postage") && <button role="menuitem" type="button" onClick={() => openTracking(order)}>{order.trackingNumber ? "Edit tracking number" : "Add tracking number"}</button>}
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => openFulfilled(order)}>{order.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</button>}
{order.manual && <button role="menuitem" type="button" disabled={invoicingOrderId === order.id} onClick={() => openInvoice(order)}>{order.invoice ? "Resend invoice" : "Send invoice"}</button>}
{awaitingPayment(order) && <button role="menuitem" type="button" onClick={() => markPaid(order)}>Mark as paid</button>}
{order.invoice && order.paidAt && <button role="menuitem" type="button" onClick={() => markPaid(order, false)}>Mark as unpaid</button>}
<button className="is-danger" role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setOrderPendingDeletion(order); }}>Delete</button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5}>{orders.length ? "No orders match these filters" : "No orders yet"}</td>
                </tr>
              )}
            </tbody>
          </table>
          </>
          );
        })()}
        {tab === "production" && (() => {
          type Line = NonNullable<Order["lines"]>[number] & { deliverySlot?: { date?: string }; postageDate?: string };
          const cookiesPerBox = (line: Line) => {
            const variant = managedProducts.find((item) => item.id === (line as { productId?: string }).productId)?.variants.find((item) => item.id === (line as { variantId?: string }).variantId);
            if (variant) return variant.quantity;
            const match = /(\d+)/.exec(line.variantLabel ?? "") ?? /box of (\d+)/i.exec(line.productName ?? "");
            return match ? Number(match[1]) : 0;
          };
          type Row = { boxes: Map<string, number>; cookies: number; unknown: boolean };
          const byDay = new Map<string, Map<string, Row>>();
          const orderIds = new Map<string, Set<string>>();
          for (const order of orders) {
            if (isOrderDone(order)) continue;
            (order.lines ?? []).forEach((rawLine, index) => {
              const line = rawLine as Line;
              const mode = line.fulfilment ?? order.fulfilment ?? "pickup";
              if ((mode as string) === "gift") return;
              const date = mode === "delivery" ? line.deliverySlot?.date || order.deliverySlot?.date : mode === "postage" ? line.postageDate || order.postageDate : line.pickupDate;
              const key = date || "";
              const quantity = line.quantity ?? 1;
              const perBox = cookiesPerBox(line);
              const day = byDay.get(key) ?? new Map<string, Row>();
              const name = line.productName || "Unnamed item";
              if (line.contents?.length) {
                for (const item of line.contents) {
                  const r = day.get(item.name) ?? { boxes: new Map<string, number>(), cookies: 0, unknown: false };
                  const tag = `In custom box of ${line.boxSize}`;
                  r.boxes.set(tag, (r.boxes.get(tag) ?? 0) + quantity * item.quantity);
                  r.cookies += quantity * item.quantity;
                  day.set(item.name, r);
                }
                byDay.set(key, day);
                const ids = orderIds.get(key) ?? new Set<string>();
                ids.add(order.id ?? `${index}-${order.createdAt}`);
                orderIds.set(key, ids);
                return;
              }
              const recipeLines = managedProducts.find((item) => item.id === (line as { productId?: string }).productId)?.variants.find((item) => item.id === (line as { variantId?: string }).variantId)?.recipes;
              if (recipeLines?.length) {
                for (const recipe of recipeLines) {
                  const r = day.get(recipe.name) ?? { boxes: new Map<string, number>(), cookies: 0, unknown: false };
                  const tag = `${name} (${line.variantLabel || `box of ${perBox}`})`;
                  r.boxes.set(tag, (r.boxes.get(tag) ?? 0) + quantity);
                  r.cookies += quantity * recipe.quantity;
                  day.set(recipe.name, r);
                }
                byDay.set(key, day);
                const ids = orderIds.get(key) ?? new Set<string>();
                ids.add(order.id ?? `${index}-${order.createdAt}`);
                orderIds.set(key, ids);
                return;
              }
              const row = day.get(name) ?? { boxes: new Map<string, number>(), cookies: 0, unknown: false };
              const label = line.variantLabel && line.variantLabel !== "Custom" ? line.variantLabel : "Custom";
              row.boxes.set(label, (row.boxes.get(label) ?? 0) + quantity);
              row.cookies += quantity * perBox;
              if (!perBox) row.unknown = true;
              day.set(name, row);
              byDay.set(key, day);
              const ids = orderIds.get(key) ?? new Set<string>();
              ids.add(order.id ?? `${index}-${order.createdAt}`);
              orderIds.set(key, ids);
            });
          }
          const dates = Array.from(byDay.keys()).sort(byDate);
          const isCurrent = (date: string) => !!date && date >= todayMelbourne;
          const groupLabels: Record<string, string> = { current: "Current windows", past: "Past windows", all: "All dates" };
          const dateOptions = [
            { value: "all", label: "All dates" },
            ...dates.map((date) => ({ value: date, label: date ? formatPickupDate(date) : "No date" })),
          ];
          const selected = productionDate === "all" || dates.includes(productionDate) ? productionDate : "all";
          const isGroup = selected === "all";
          const shown = !isGroup ? [selected] : selected === "all" ? dates : dates.filter((date) => (selected === "current") === isCurrent(date));
          const renderTable = (day: Map<string, Row>) => {
            const rows = Array.from(day.entries()).sort((a, b) => b[1].cookies - a[1].cookies || a[0].localeCompare(b[0]));
            const total = rows.reduce((sum, [, row]) => sum + row.cookies, 0);
            return (
              <table className="table admin-stack-table admin-production-table">
                <thead>
                  <tr>
                    <th>Flavour</th>
                    <th>Boxes</th>
                    <th className="admin-production-count">Products</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([name, row]) => (
                    <tr key={name}>
                      <td data-label="Flavour"><strong>{name}</strong></td>
                      <td data-label="Boxes">{Array.from(row.boxes.entries()).map(([label, count]) => `${count} × ${label}`).join(", ")}</td>
                      <td data-label="Products" className="admin-production-count">{row.unknown ? `${row.cookies}+` : row.cookies}</td>
                    </tr>
                  ))}
                  <tr className="admin-production-total">
                    <td data-label="Flavour"><strong>Total</strong></td>
                    <td data-label="Boxes">{rows.reduce((sum, [, row]) => sum + Array.from(row.boxes.values()).reduce((a, b) => a + b, 0), 0)} boxes</td>
                    <td data-label="Products" className="admin-production-count"><strong>{total}</strong></td>
                  </tr>
                </tbody>
              </table>
            );
          };
          if (!dates.length) return <p className="admin-sync-note" role="note">Nothing to make — no incomplete orders</p>;
          return (
            <div>
              <div className="admin-enquiry-filters admin-schedule-filters">
                <div className="admin-enquiry-filter">
                  <span id="production-date-filter-label">Date</span>
                  <PremiumSelect labelId="production-date-filter-label" value={selected} options={dateOptions} placeholder="Current windows" onChange={setProductionDate} />
                </div>
                {selected !== "all" && <button type="button" className="admin-filter-reset" onClick={() => setProductionDate("all")}>Reset filters</button>}
              </div>
              {!shown.length && <p className="admin-sync-note" role="note">No {selected} windows with outstanding orders</p>}
              {isGroup && shown.length > 1 && (() => {
                const combined = new Map<string, Row>();
                for (const date of shown) for (const [name, row] of byDay.get(date)!) {
                  const merged = combined.get(name) ?? { boxes: new Map<string, number>(), cookies: 0, unknown: false };
                  for (const [label, count] of row.boxes) merged.boxes.set(label, (merged.boxes.get(label) ?? 0) + count);
                  merged.cookies += row.cookies;
                  merged.unknown = merged.unknown || row.unknown;
                  combined.set(name, merged);
                }
                return (
                  <div className="admin-schedule-group">
                    <h2>{groupLabels[selected]}</h2>
                    {renderTable(combined)}
                  </div>
                );
              })()}
              {shown.map((date) => (
                <div className="admin-schedule-group" key={date || "unscheduled"}>
                  <h2>{date ? formatPickupDate(date) : "No date"} <span className="admin-production-orders">{orderIds.get(date)?.size ?? 0} {(orderIds.get(date)?.size ?? 0) === 1 ? "order" : "orders"}</span></h2>
                  {renderTable(byDay.get(date)!)}
                </div>
              ))}
            </div>
          );
        })()}
        {tab === "pickup schedule" && (
          <div>
            {scheduleTabs("pickup")}
            {!pickupDates.some((date) => scheduleVisible(date, "pickup") && orders.some((order) => scheduleStatusMatch(order) && (order.lines || []).some((line) => line.pickupDate === date && isPickupLine(order, line)))) && <p className="admin-sync-note" role="note">{scheduleStatusFilter === "all" ? `No ${scheduleFilter} pickup orders` : "No pickup orders match this filter"}</p>}
            {[...pickupDates].filter((date) => scheduleVisible(date, "pickup")).sort(byDate).map((date) => {
              const pickups = orders
                .filter((order) => (order.lines || []).some((line) => line.pickupDate === date && isPickupLine(order, line)))
                .filter(scheduleStatusMatch)
                .sort((a, b) => Number(isOrderDone(a)) - Number(isOrderDone(b)));
              if (!pickups.length) return null;
              return (
                <div className="admin-schedule-group" key={date}>
                  <h2>{formatPickupDate(date || "")}</h2>
                  <table className="table admin-stack-table admin-sched-pickup"><colgroup><col style={{ width: "44px" }} /><col style={{ width: "44px" }} /><col style={{ width: "auto" }} /><col style={{ width: "auto" }} /><col style={{ width: "40px" }} /></colgroup>
                    <thead>
                      <tr>
                        <th className="admin-status-col" title="Completed"><span className="sr-only">Completed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.8" /></svg></th>
<th className="admin-status-col admin-emailed-col" title="Emailed"><span className="sr-only">Emailed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></svg></th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {!pickups.length && (
                        <tr>
                          <td colSpan={5}>No pickup orders</td>
                        </tr>
                      )}
                      {pickups.map((order) => {
                        const lines = (order.lines || []).filter((line) => line.pickupDate === date && isPickupLine(order, line));
                        return (
                          <tr key={order.id} className={isOrderDone(order) ? "is-completed" : undefined}>
                            <td data-label="Completed" className="admin-status-col">
{awaitingPayment(order) ? (
<span className="admin-unpaid-dot" aria-label="Awaiting payment" title="Awaiting payment" role="img" />
) : isOrderDone(order) ? (
<svg className="admin-status-tick" aria-label="Completed" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
<span className="admin-status-dash" aria-label="Not completed" role="img">–</span>
)}
</td>
<td data-label="Emailed" className="admin-status-col admin-emailed-col">
{order.fulfilledEmailSentAt ? (
<svg className="admin-status-tick" aria-label="Fulfillment email sent" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
order.customer?.email ? <span className="admin-status-dash" aria-label="Fulfillment email not sent" role="img">–</span> : <svg className="admin-status-tick admin-status-cross" aria-label="No customer email" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
)}
</td>
                            <td data-label="Customer" className="admin-order-customer">
                              <strong>{order.customer?.name}</strong>
                              <span>{order.customer?.email}</span>
                            </td>
                            <td data-label="Items">
                              {lines.map((line) => `${line.quantity ?? 1} × ${line.productName}`).join(", ")}
                              {order.card ? ` + ${order.card.quantity ?? 1} × ${order.card.label || "Club Crumbie Card"}` : ""}
                            </td>
                            <td className="admin-table-action">
                              {order.id && (
                                <div className="admin-kebab">
                                  <button
                                    aria-expanded={orderMenuId === order.id}
                                    aria-haspopup="menu"
                                    aria-label="Order actions"
                                    className="admin-kebab-trigger"
                                    type="button"
                                    onClick={() => setOrderMenuId((current) => (current === order.id ? null : order.id!))}
                                  >
                                    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                                      <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                    </svg>
                                  </button>
                                  {orderMenuId === order.id && (
                                    <div className="admin-kebab-menu" role="menu">
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setViewOrderId(order.id ?? null); }}>View</button>
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => (isOrderDone(order) || order.fulfilledEmailSentAt ? completeOrder(order, !isOrderDone(order)) : openFulfilled(order, true))}>{isOrderDone(order) ? "Mark as incomplete" : "Mark as complete"}</button>}
{(order.lines || []).some((line) => (line.fulfilment as string) !== "gift") && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setEditingOrder(order); }}>Edit order</button>}
{order.customer?.email && <button role="menuitem" type="button" onClick={() => openOrderEmail(order)}>Send email</button>}
{orderCollection(order).includes("Postage") && <button role="menuitem" type="button" onClick={() => openTracking(order)}>{order.trackingNumber ? "Edit tracking number" : "Add tracking number"}</button>}
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => openFulfilled(order)}>{order.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</button>}
{order.manual && <button role="menuitem" type="button" disabled={invoicingOrderId === order.id} onClick={() => openInvoice(order)}>{order.invoice ? "Resend invoice" : "Send invoice"}</button>}
{awaitingPayment(order) && <button role="menuitem" type="button" onClick={() => markPaid(order)}>Mark as paid</button>}
{order.invoice && order.paidAt && <button role="menuitem" type="button" onClick={() => markPaid(order, false)}>Mark as unpaid</button>}
<button className="is-danger" role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setOrderPendingDeletion(order); }}>Delete</button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}
        {tab === "delivery schedule" && (() => {
          const deliveries = orders.filter((order) => order.fulfilment === "delivery" && order.delivery);
          const dates = Array.from(new Set(deliveries.map((order) => order.deliverySlot?.date || ""))).sort(byDate).filter((date) => scheduleVisible(date, "delivery"));
          if (!deliveries.length) return <p className="admin-sync-note" role="note">No delivery orders yet</p>;
          return (
            <div>
              {scheduleTabs("delivery")}
              {!dates.length && <p className="admin-sync-note" role="note">No {scheduleFilter} delivery schedules</p>}
              {!!dates.length && !deliveries.some((order) => dates.includes(order.deliverySlot?.date || "") && scheduleStatusMatch(order)) && <p className="admin-sync-note" role="note">No delivery orders match this filter</p>}
              {dates.map((date) => {
                const dayRoute = routeFromIvanhoe(
                  deliveries.filter((order) => (order.deliverySlot?.date || "") === date),
                  (order) => order.delivery?.postcode,
                )
                  .map((order, index) => ({ order, index }))
                  .sort((a, b) => (a.order.stopOrder ?? 1e6 + a.index) - (b.order.stopOrder ?? 1e6 + b.index))
                  .map(({ order }, index) => ({ order, stop: index + 1 }));
                const openIds = dayRoute.filter(({ order }) => !isOrderDone(order)).map(({ order }) => order.id!).filter(Boolean);
                const allIds = [...openIds, ...dayRoute.filter(({ order }) => isOrderDone(order)).map(({ order }) => order.id!).filter(Boolean)];
                const route = dayRoute
                  .filter(({ order }) => scheduleStatusMatch(order))
                  .sort((a, b) => Number(isOrderDone(a.order)) - Number(isOrderDone(b.order)));
                if (!route.length) return null;
                return (
                  <div className="admin-schedule-group" key={date || "unscheduled"}>
                    <h2>{date ? formatPickupDate(date) : "No delivery date"}</h2>
                    <table className="table admin-stack-table admin-sched-delivery"><colgroup><col style={{ width: "44px" }} /><col style={{ width: "44px" }} /><col style={{ width: "76px" }} /><col style={{ width: "20%" }} /><col style={{ width: "28%" }} /><col style={{ width: "auto" }} /><col style={{ width: "40px" }} /></colgroup>
                      <thead>
                        <tr>
                          <th className="admin-status-col" title="Completed"><span className="sr-only">Completed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.8" /></svg></th>
<th className="admin-status-col admin-emailed-col" title="Emailed"><span className="sr-only">Emailed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></svg></th>
<th>Stop</th>
                          <th>Customer</th>
                          <th className="admin-items-col">Items</th>
                          <th className="admin-address-col">Delivery address</th>
                          <th aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody>
                        {route.map(({ order, stop }, index) => (
                          <tr
                            key={order.id ?? index}
                            className={[isOrderDone(order) ? "is-completed" : "", dragStopId === order.id ? "is-dragging" : "", dragOverStopId === order.id && dragStopId !== order.id ? "is-drop-target" : ""].filter(Boolean).join(" ") || undefined}
                            draggable={!!dragStopId && dragStopId === order.id}
                            onDragStart={(event) => event.dataTransfer.setData("text/plain", order.id ?? "")}
                            onDragOver={(event) => {
                              if (!dragStopId || isOrderDone(order) || !order.id) return;
                              event.preventDefault();
                              setDragOverStopId(order.id);
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              if (dragStopId && order.id && !isOrderDone(order)) dropStop(allIds, dragStopId, order.id);
                              setDragStopId(null);
                              setDragOverStopId(null);
                            }}
                            onDragEnd={() => { setDragStopId(null); setDragOverStopId(null); }}
                          >
                            <td data-label="Completed" className="admin-status-col">
{awaitingPayment(order) ? (
<span className="admin-unpaid-dot" aria-label="Awaiting payment" title="Awaiting payment" role="img" />
) : isOrderDone(order) ? (
<svg className="admin-status-tick" aria-label="Completed" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
<span className="admin-status-dash" aria-label="Not completed" role="img">–</span>
)}
</td>
<td data-label="Emailed" className="admin-status-col admin-emailed-col">
{order.fulfilledEmailSentAt ? (
<svg className="admin-status-tick" aria-label="Fulfillment email sent" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
order.customer?.email ? <span className="admin-status-dash" aria-label="Fulfillment email not sent" role="img">–</span> : <svg className="admin-status-tick admin-status-cross" aria-label="No customer email" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
)}
</td>
<td data-label="Stop" className="admin-stop-cell">
{!isOrderDone(order) && order.id && openIds.length > 1 && (
                                <span
                                  className="admin-drag-handle"
                                  role="img"
                                  aria-label="Drag to reorder"
                                  onMouseDown={() => setDragStopId(order.id!)}
                                  onMouseUp={() => setDragStopId(null)}
                                >
                                  <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><circle cx="5.5" cy="3.5" r="1.3" /><circle cx="10.5" cy="3.5" r="1.3" /><circle cx="5.5" cy="8" r="1.3" /><circle cx="10.5" cy="8" r="1.3" /><circle cx="5.5" cy="12.5" r="1.3" /><circle cx="10.5" cy="12.5" r="1.3" /></svg>
                                </span>
                              )}
<span>{stop}</span>
</td>
                            <td data-label="Customer" className="admin-order-customer">
                              <strong>{order.customer?.name}</strong>
                            </td>
                            <td data-label="Items" className="admin-items-col">
                              {(order.lines || []).filter((line) => !isPickupLine(order, line)).map((line) => `${line.quantity ?? 1} × ${line.productName}`).join(", ")}
                              {order.card ? `${order.lines?.some((line) => !isPickupLine(order, line)) ? " + " : ""}${order.card.quantity ?? 1} × ${order.card.label || "Club Crumbie Card"}` : ""}
                            </td>
                            <td data-label="Delivery address" className="admin-address-col">{`${order.delivery?.street}, ${order.delivery?.suburb} ${order.delivery?.state || "VIC"} ${order.delivery?.postcode}`}</td>
                            <td className="admin-table-action">
                              {order.id && (
                                <div className="admin-kebab">
                                  <button
                                    aria-expanded={orderMenuId === order.id}
                                    aria-haspopup="menu"
                                    aria-label="Order actions"
                                    className="admin-kebab-trigger"
                                    type="button"
                                    onClick={() => setOrderMenuId((current) => (current === order.id ? null : order.id!))}
                                  >
                                    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                                      <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                    </svg>
                                  </button>
                                  {orderMenuId === order.id && (
                                    <div className="admin-kebab-menu" role="menu">
                                      <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setViewOrderId(order.id ?? null); }}>View</button>
                                      {!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => (isOrderDone(order) || order.fulfilledEmailSentAt ? completeOrder(order, !isOrderDone(order)) : openFulfilled(order, true))}>{isOrderDone(order) ? "Mark as incomplete" : "Mark as complete"}</button>}
{(order.lines || []).some((line) => (line.fulfilment as string) !== "gift") && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setEditingOrder(order); }}>Edit order</button>}
{order.customer?.email && <button role="menuitem" type="button" onClick={() => openOrderEmail(order)}>Send email</button>}
{orderCollection(order).includes("Postage") && <button role="menuitem" type="button" onClick={() => openTracking(order)}>{order.trackingNumber ? "Edit tracking number" : "Add tracking number"}</button>}
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => openFulfilled(order)}>{order.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</button>}
{order.manual && <button role="menuitem" type="button" disabled={invoicingOrderId === order.id} onClick={() => openInvoice(order)}>{order.invoice ? "Resend invoice" : "Send invoice"}</button>}
{awaitingPayment(order) && <button role="menuitem" type="button" onClick={() => markPaid(order)}>Mark as paid</button>}
{order.invoice && order.paidAt && <button role="menuitem" type="button" onClick={() => markPaid(order, false)}>Mark as unpaid</button>}
<button className="is-danger" role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setOrderPendingDeletion(order); }}>Delete</button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          );
        })()}
        {tab === "postage schedule" && (() => {
          const postages = orders.filter((order) => orderCollection(order).includes("Postage"));
          const dates = Array.from(new Set(postages.map((order) => order.postageDate || ""))).sort(byDate).filter((date) => scheduleVisible(date, "delivery"));
          if (!postages.length) return <p className="admin-sync-note" role="note">No postage orders yet</p>;
          return (
            <div>
              {scheduleTabs("postage")}
              {!dates.length && <p className="admin-sync-note" role="note">No {scheduleFilter} postage schedules</p>}
              {!!dates.length && !postages.some((order) => dates.includes(order.postageDate || "") && scheduleStatusMatch(order)) && <p className="admin-sync-note" role="note">No postage orders match this filter</p>}
              {(() => {
                const rows = postages
                  .filter((order) => dates.includes(order.postageDate || "") && scheduleStatusMatch(order))
                  .sort((a, b) => byDate(a.postageDate || "", b.postageDate || "") || Number(isOrderDone(a)) - Number(isOrderDone(b)));
                if (!rows.length) return null;
                return (
                  <table className="table admin-stack-table admin-orders-table admin-postage-orders-table">
                    <thead>
                      <tr>
                        <th className="admin-status-col" title="Completed"><span className="sr-only">Completed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.8" /></svg></th>
                        <th className="admin-status-col admin-emailed-col" title="Emailed"><span className="sr-only">Emailed</span><svg className="admin-head-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></svg></th>
                        
                        <th>Customer</th>
                        <th>Items</th>
                        <th>Postage address</th>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((order, index) => (
                        <tr key={order.id ?? index} className={isOrderDone(order) ? "is-completed" : undefined}>
                            <td data-label="Completed" className="admin-status-col">
{awaitingPayment(order) ? (
<span className="admin-unpaid-dot" aria-label="Awaiting payment" title="Awaiting payment" role="img" />
) : isOrderDone(order) ? (
<svg className="admin-status-tick" aria-label="Completed" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
<span className="admin-status-dash" aria-label="Not completed" role="img">–</span>
)}
</td>
<td data-label="Emailed" className="admin-status-col admin-emailed-col">
{order.fulfilledEmailSentAt ? (
<svg className="admin-status-tick" aria-label="Fulfillment email sent" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
) : (
order.customer?.email ? <span className="admin-status-dash" aria-label="Fulfillment email not sent" role="img">–</span> : <svg className="admin-status-tick admin-status-cross" aria-label="No customer email" role="img" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
)}
</td>

                            <td data-label="Customer" className="admin-order-customer">
                              <strong>{order.customer?.name}</strong>
                              <span>{order.customer?.email}</span>
                            </td>
                            <td data-label="Items" className="admin-order-items admin-postage-items">
                              {(order.lines || []).map((line, n) => (
                                <strong key={n}>{line.quantity ?? 1} × {line.productName}</strong>
                              ))}
                              {order.card && <strong>Club Crumbie Card</strong>}
                              {!order.lines?.length && !order.card && "—"}
                            </td>
                            <td data-label="Postage address" className="admin-address-col">
                              {order.delivery?.street ? `${order.delivery.street}, ${order.delivery.suburb} ${order.delivery.state || "VIC"} ${order.delivery.postcode}` : "—"}
                              {order.postageDate && <span className="admin-postage-date">{formatPickupDate(order.postageDate)}</span>}
                            </td>
                            <td className="admin-table-action">
                              {order.id && (
                                <div className="admin-kebab">
                                  <button
                                    aria-expanded={orderMenuId === order.id}
                                    aria-haspopup="menu"
                                    aria-label="Order actions"
                                    className="admin-kebab-trigger"
                                    type="button"
                                    onClick={() => setOrderMenuId((current) => (current === order.id ? null : order.id!))}
                                  >
                                    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                                      <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                      <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                    </svg>
                                  </button>
                                  {orderMenuId === order.id && (
                                    <div className="admin-kebab-menu" role="menu">
                                      <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setViewOrderId(order.id ?? null); }}>View</button>
                                      {!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => (isOrderDone(order) || order.fulfilledEmailSentAt ? completeOrder(order, !isOrderDone(order)) : openFulfilled(order, true))}>{isOrderDone(order) ? "Mark as incomplete" : "Mark as complete"}</button>}
{(order.lines || []).some((line) => (line.fulfilment as string) !== "gift") && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setEditingOrder(order); }}>Edit order</button>}
{order.customer?.email && <button role="menuitem" type="button" onClick={() => openOrderEmail(order)}>Send email</button>}
{orderCollection(order).includes("Postage") && <button role="menuitem" type="button" onClick={() => openTracking(order)}>{order.trackingNumber ? "Edit tracking number" : "Add tracking number"}</button>}
{!isGiftOnlyOrder(order) && <button role="menuitem" type="button" onClick={() => openFulfilled(order)}>{order.fulfilledEmailSentAt ? "Resend order fulfillment" : "Send order fulfillment"}</button>}
{order.manual && <button role="menuitem" type="button" disabled={invoicingOrderId === order.id} onClick={() => openInvoice(order)}>{order.invoice ? "Resend invoice" : "Send invoice"}</button>}
{awaitingPayment(order) && <button role="menuitem" type="button" onClick={() => markPaid(order)}>Mark as paid</button>}
{order.invoice && order.paidAt && <button role="menuitem" type="button" onClick={() => markPaid(order, false)}>Mark as unpaid</button>}
<button className="is-danger" role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setOrderPendingDeletion(order); }}>Delete</button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          );
        })()}
        {tab === "enquiries" && !viewingEnquiryId && (() => {
          const typeOptions = Array.from(new Set(enquiries.filter((item) => item.id).map(enquiryTypeLabel))).sort();
          const visibleEnquiries = enquiries
            .filter((item) => enquiryTypeFilter === "all" || enquiryTypeLabel(item) === enquiryTypeFilter)
            .filter((item) => enquiryStatusFilter === "all" || enquiryDisplayStatus(item).key === enquiryStatusFilter)
            .sort((a, b) => {
              const diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
              return enquirySort === "oldest" ? diff : -diff;
            });
          return (
          <>
          <p className="admin-sync-note" role="note">
            <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="8" cy="8" r="6.25" />
              <path d="M8 4.75V8l2.1 1.4" />
            </svg>
            <span>
              Replies sync from Gmail every five minutes. For the latest, treat the{" "}
              <strong>clubcrumbieadmin@gmail.com</strong> inbox as the source of truth.
            </span>
          </p>
          <div className="admin-enquiry-filters">
            <div className="admin-enquiry-filter">
              <span id="enquiry-type-filter-label">Type</span>
              <PremiumSelect
                labelId="enquiry-type-filter-label"
                value={enquiryTypeFilter}
                options={[{ value: "all", label: "All types" }, ...typeOptions.map((label) => ({ value: label, label }))]}
                placeholder="All types"
                onChange={setEnquiryTypeFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="enquiry-status-filter-label">Status</span>
              <PremiumSelect
                labelId="enquiry-status-filter-label"
                value={enquiryStatusFilter}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "new", label: "New" },
                  { value: "pending", label: "Pending" },
                  { value: "replied", label: "Replied" },
                ]}
                placeholder="All statuses"
                onChange={setEnquiryStatusFilter}
              />
            </div>
            <div className="admin-enquiry-filter">
              <span id="enquiry-sort-label">Sort by</span>
              <PremiumSelect
                labelId="enquiry-sort-label"
                value={enquirySort}
                options={[
                  { value: "newest", label: "Newest first" },
                  { value: "oldest", label: "Oldest first" },
                ]}
                placeholder="Newest first"
                onChange={setEnquirySort}
              />
            </div>
            {(enquiryTypeFilter !== "all" || enquiryStatusFilter !== "all" || enquirySort !== "newest") && (
              <button
                type="button"
                className="admin-filter-reset"
                onClick={() => {
                  setEnquiryTypeFilter("all");
                  setEnquiryStatusFilter("all");
                  setEnquirySort("newest");
                }}
              >
                Reset filters
              </button>
            )}
          </div>
          <table className="table admin-stack-table admin-enquiries-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Message</th>
                <th>Type</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleEnquiries.length ? (
                visibleEnquiries.map((enquiry) => (
                  <tr
                    key={enquiry.id}
                    className={enquiry.id ? "admin-row-clickable" : undefined}
                    tabIndex={enquiry.id ? 0 : undefined}
                    onClick={(event) => {
                      if (!enquiry.id || (event.target as HTMLElement).closest(".admin-kebab")) return;
                      openEnquiry(enquiry);
                    }}
                    onKeyDown={(event) => {
                      if (!enquiry.id || event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openEnquiry(enquiry);
                      }
                    }}
                  >
                    <td data-label="Name">
                      {enquiry.name}
                      <br />
                      <small>
                        {enquiry.email}
                        <br />
                        {enquiry.phone}
                      </small>
                    </td>
                    <td data-label="Message">
                      <span className="admin-enquiry-preview">{enquiry.request}</span>
                      {enquiry.replies?.length ? (
                        <small className="admin-enquiry-reply-count">
                          {enquiry.replies.length} {enquiry.replies.length === 1 ? "reply" : "replies"}
                        </small>
                      ) : null}
                    </td>
                    <td data-label="Type">
                      {enquiryTypeLabels[enquiry.enquiryType || ""] || enquiry.enquiryType || "General enquiry"}
                    </td>
                    <td data-label="Status">
                      <EnquiryStatus enquiry={enquiry} />
                    </td>
                    <td className="admin-table-action">
                      {enquiry.id && (
                        <div className="admin-kebab">
                          <button
                            aria-expanded={enquiryMenuId === enquiry.id}
                            aria-haspopup="menu"
                            aria-label="Enquiry actions"
                            className="admin-kebab-trigger"
                            type="button"
                            onClick={() =>
                              setEnquiryMenuId((current) =>
                                current === enquiry.id ? null : enquiry.id!,
                              )
                            }
                            disabled={updatingEnquiryId === enquiry.id}
                          >
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                              <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                            </svg>
                          </button>
                          {enquiryMenuId === enquiry.id && (
                            <div className="admin-kebab-menu" role="menu">
                              {(["new", "pending", "replied"] as const)
                                .filter((status) => enquiryDisplayStatus(enquiry).key !== status)
                                .map((status) => (
                                  <button
                                    key={status}
                                    role="menuitem"
                                    type="button"
                                    onClick={() => {
                                      setEnquiryMenuId(null);
                                      void setEnquiryStatus(enquiry, status);
                                    }}
                                  >
                                    <span className={`admin-status-dot is-${status}`} aria-hidden="true" />
                                    Mark as {status}
                                  </button>
                                ))}
                              <button
                                className="is-danger"
                                role="menuitem"
                                type="button"
                                onClick={() => {
                                  setEnquiryMenuId(null);
                                  setEnquiryPendingDeletion(enquiry);
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5}>{enquiries.length ? "No enquiries match these filters" : "No enquiries yet"}</td>
                </tr>
              )}
            </tbody>
          </table>
          </>
          );
        })()}
        {tab === "enquiries" && viewingEnquiryId && (() => {
          const enquiry = enquiries.find((item) => item.id === viewingEnquiryId);
          const formatDate = (value: string) =>
            new Date(value).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
          const back = (
            <button className="text-button" type="button" onClick={() => setViewingEnquiryId(null)}>
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m10 3-5 5 5 5" /></svg>
              Back to enquiries
            </button>
          );
          if (!enquiry) {
            return (
              <div className="admin-template-editor-heading">
                {back}
                <p>This enquiry could not be found.</p>
              </div>
            );
          }
          return (
            <div className="admin-enquiry-detail">
              <div className="admin-template-editor-heading">
                {back}
                <h2>{enquiry.name || "Customer enquiry"}</h2>
              </div>
              <dl className="admin-enquiry-meta">
                <div>
                  <dt>Email</dt>
                  <dd>{enquiry.email ? <a href={`mailto:${enquiry.email}`}>{enquiry.email}</a> : "—"}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{enquiry.phone ? <a href={`tel:${enquiry.phone}`}>{enquiry.phone}</a> : "—"}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{enquiryTypeLabels[enquiry.enquiryType || ""] || enquiry.enquiryType || "General enquiry"}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd><EnquiryStatus enquiry={enquiry} /></dd>
                </div>
              </dl>
              <ol className="admin-enquiry-thread">
                <li className="admin-enquiry-message is-customer">
                  <div className="admin-enquiry-message-head">
                    <strong>{enquiry.name || "Customer"}</strong>
                    {enquiry.createdAt && <small>{formatDate(enquiry.createdAt)}</small>}
                  </div>
                  <p>{enquiry.request || "No message provided"}</p>
                </li>
                {enquiry.replies?.map((reply) => (
                  <li className={`admin-enquiry-message ${reply.direction === "incoming" ? "is-customer" : "is-reply"}`} key={reply.externalId || reply.sentAt}>
                    <div className="admin-enquiry-message-head">
                      <strong>{reply.direction === "incoming" ? enquiry.name || "Customer" : "Club Crumbie"}{reply.source === "gmail" ? " · Gmail" : ""}</strong>
                      <small>{formatDate(reply.sentAt)}</small>
                    </div>
                    {reply.subject && <span className="admin-enquiry-message-subject">{reply.subject}</span>}
                    <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{enquiryMessageDisplay(reply.message, reply.direction !== "incoming")}</p>
                    {enquiryMessageDisplay(reply.message, reply.direction !== "incoming") !== reply.message.replace(/\r\n/g, "\n") && <details className="admin-email-details"><summary>Show full email<svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" /></svg></summary><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{reply.message}</p></details>}
                  </li>
                ))}
              </ol>
              <div className="admin-editor-actions">
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={() => openEnquiryReply(enquiry)}
                  disabled={!enquiry.email}
                >
                  Reply
                </button>
              </div>
            </div>
          );
        })()}
        {tab === "products" && (
          <>
            <form className="admin-modal admin-product-form" onSubmit={addProduct} noValidate>
              <div className="admin-modal-header">
                <h2>{editingProductId ? "Edit product" : "Create product"}</h2>
                <label
                  className="btn btn-light admin-product-close"
                  htmlFor="product-modal-toggle"
                  aria-label="Close modal"
                  title="Close"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                    <path d="m5 5 10 10M15 5 5 15" />
                  </svg>
                </label>
              </div>
              <div className="admin-modal-body">
                <div className="admin-product-form-grid">
                <div className={`field${productFieldErrors.name ? " has-error" : ""}`}>
                  <label htmlFor="product-name">Product name</label>
                  <input
                    id="product-name"
                    value={newProduct.name}
                    onChange={(event) =>
                      setNewProduct({ ...newProduct, name: event.target.value })
                    }
                  />
                  {productFieldErrors.name && (
                    <p className="field-error" role="alert">{productFieldErrors.name}</p>
                  )}
                </div>
                <div className={`field${productFieldErrors.price1 ? " has-error" : ""}`}>
                  <label htmlFor="product-price-1">Single serve price</label>
                  <div className="quantity-stepper admin-number-stepper">
                    <div className="admin-price-wrap">
                    {newProduct.price1.trim() && <span className="admin-price-prefix" aria-hidden="true">$</span>}
                    <input
                      id="product-price-1"
                      inputMode="decimal"
                      maxLength={8}
                      value={newProduct.price1}
                      onChange={(event) => setNewProduct({ ...newProduct, price1: cleanPriceInput(event.target.value) })}
                      onBlur={() => setNewProduct({ ...newProduct, price1: formatPriceInput(newProduct.price1) })}
                    />
                    </div>
                    <div className="quantity-stepper-controls">
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price1", -1)}
                        disabled={Number(newProduct.price1) <= 0}
                        aria-label="Decrease single serve price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M3 8h10" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price1", 1)}
                        aria-label="Increase single serve price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M8 3v10M3 8h10" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {productFieldErrors.price1 && (
                    <p className="field-error" role="alert">{productFieldErrors.price1}</p>
                  )}
                </div>
                <div className={`field${productFieldErrors.price4 ? " has-error" : ""}`}>
                  <label htmlFor="product-price-4">Box of 4 price</label>
                  <div className="quantity-stepper admin-number-stepper">
                    <div className="admin-price-wrap">
                    {newProduct.price4.trim() && <span className="admin-price-prefix" aria-hidden="true">$</span>}
                    <input
                      id="product-price-4"
                      inputMode="decimal"
                      maxLength={8}
                      value={newProduct.price4}
                      onChange={(event) => setNewProduct({ ...newProduct, price4: cleanPriceInput(event.target.value) })}
                      onBlur={() => setNewProduct({ ...newProduct, price4: formatPriceInput(newProduct.price4) })}
                    />
                    </div>
                    <div className="quantity-stepper-controls">
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price4", -1)}
                        disabled={Number(newProduct.price4) <= 0}
                        aria-label="Decrease box of 4 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M3 8h10" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price4", 1)}
                        aria-label="Increase box of 4 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M8 3v10M3 8h10" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {productFieldErrors.price4 && (
                    <p className="field-error" role="alert">{productFieldErrors.price4}</p>
                  )}
                </div>
                <div className={`field${productFieldErrors.price6 ? " has-error" : ""}`}>
                  <label htmlFor="product-price-6">Box of 6 price</label>
                  <div className="quantity-stepper admin-number-stepper">
                    <div className="admin-price-wrap">
                    {newProduct.price6.trim() && <span className="admin-price-prefix" aria-hidden="true">$</span>}
                    <input
                      id="product-price-6"
                      inputMode="decimal"
                      maxLength={8}
                      value={newProduct.price6}
                      onChange={(event) => setNewProduct({ ...newProduct, price6: cleanPriceInput(event.target.value) })}
                      onBlur={() => setNewProduct({ ...newProduct, price6: formatPriceInput(newProduct.price6) })}
                    />
                    </div>
                    <div className="quantity-stepper-controls">
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price6", -1)}
                        disabled={Number(newProduct.price6) <= 0}
                        aria-label="Decrease box of 6 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M3 8h10" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price6", 1)}
                        aria-label="Increase box of 6 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M8 3v10M3 8h10" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {productFieldErrors.price6 && (
                    <p className="field-error" role="alert">{productFieldErrors.price6}</p>
                  )}
                </div>
                <div className={`field${productFieldErrors.price12 ? " has-error" : ""}`}>
                  <label htmlFor="product-price-12">Box of 12 price</label>
                  <div className="quantity-stepper admin-number-stepper">
                    <div className="admin-price-wrap">
                    {newProduct.price12.trim() && <span className="admin-price-prefix" aria-hidden="true">$</span>}
                    <input
                      id="product-price-12"
                      inputMode="decimal"
                      maxLength={8}
                      value={newProduct.price12}
                      onChange={(event) => setNewProduct({ ...newProduct, price12: cleanPriceInput(event.target.value) })}
                      onBlur={() => setNewProduct({ ...newProduct, price12: formatPriceInput(newProduct.price12) })}
                    />
                    </div>
                    <div className="quantity-stepper-controls">
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price12", -1)}
                        disabled={Number(newProduct.price12) <= 0}
                        aria-label="Decrease box of 12 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M3 8h10" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustProductPrice("price12", 1)}
                        aria-label="Increase box of 12 price"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
                          <path d="M8 3v10M3 8h10" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {productFieldErrors.price12 && (
                    <p className="field-error" role="alert">{productFieldErrors.price12}</p>
                  )}
                </div>
                <div className="admin-custom-serving">
                <div className={`field${productFieldErrors.customQty ? " has-error" : ""}`}>
                  <label htmlFor="product-custom-qty">Custom box size</label>
                  <input
                    id="product-custom-qty"
                    inputMode="numeric"
                    maxLength={2}
                    placeholder="e.g. 2"
                    value={newProduct.customQty}
                    onChange={(event) => setNewProduct({ ...newProduct, customQty: event.target.value.replace(/\D/g, "") })}
                  />
                  {productFieldErrors.customQty && <p className="field-error" role="alert">{productFieldErrors.customQty}</p>}
                </div>
                <div className={`field${productFieldErrors.customPrice ? " has-error" : ""}`}>
                  <label htmlFor="product-custom-price">Custom box price</label>
                  <input
                    id="product-custom-price"
                    inputMode="decimal"
                    maxLength={8}
                    placeholder="$0.00"
                    value={newProduct.customPrice}
                    onChange={(event) => setNewProduct({ ...newProduct, customPrice: cleanPriceInput(event.target.value) })}
                    onBlur={() => setNewProduct({ ...newProduct, customPrice: formatPriceInput(newProduct.customPrice) })}
                  />
                  {productFieldErrors.customPrice && <p className="field-error" role="alert">{productFieldErrors.customPrice}</p>}
                </div>
                </div>
                <div className={`field${productFieldErrors.description ? " has-error" : ""}`}>
                  <label htmlFor="product-description">Description</label>
                  <textarea
                    id="product-description"
                    rows={4}
                    value={newProduct.description}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        description: event.target.value,
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-light admin-generate-button"
                    onClick={generateProductDescription}
                    disabled={descriptionStatus.startsWith("Generating")}
                    aria-busy={descriptionStatus.startsWith("Generating")}
                    aria-label={
                      descriptionStatus.startsWith("Generating")
                        ? "Generating description"
                        : "Generate description with OpenAI"
                    }
                  >
                    <span className="admin-generate-label">
                      Generate <span className="admin-generate-extra">description </span>with OpenAI
                    </span>
                    <span className="admin-generate-loading">Generating...</span>
                  </button>
                  {descriptionStatus && !descriptionStatus.startsWith("Generating") && (
                    <p className="admin-generator-status">{descriptionStatus}</p>
                  )}
                  {productFieldErrors.description && (
                    <p className="field-error" role="alert">{productFieldErrors.description}</p>
                  )}
                </div>
                <div className="field">
                  <span id="product-kind-label">Product type</span>
                  <PremiumSelect
                    labelId="product-kind-label"
                    placeholder="Select type"
                    value={productKind}
                    options={[
                      { value: "single", label: "Single product", detail: "One recipe in every box size" },
                      { value: "collection", label: "Collection", detail: "Choose the recipes in each box" },
                    ]}
                    onChange={(value) => setProductKind(value === "collection" ? "collection" : value === "custom" ? "custom" : "single")}
                  />
                </div>
                {productKind === "custom" && (
                  <>
                    {(() => {
                      const flavourPool = managedProducts.filter((item) => item.id !== editingProductId && !item.customBox && !item.archived);
                      const choices = flavourPool.filter((item) => !customFlavourIds.includes(item.id)).sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" }));
                      return (
                        <>
                          <div className={`field${productFieldErrors.customFlavours ? " has-error" : ""}`}>
                            <span id="custom-flavours-label">Available recipes</span>
                            <PremiumSelect
                              labelId="custom-flavours-label"
                              placeholder={choices.length ? "Add a recipe" : "No more recipes to add"}
                              value=""
                              options={choices.map((item) => ({ value: item.id, label: item.name }))}
                              onChange={(value) => value && setCustomFlavourIds((current) => [...current, value])}
                            />
                            {productFieldErrors.customFlavours && <p className="field-error" role="alert">{productFieldErrors.customFlavours}</p>}
                          </div>
                          {customFlavourIds.length > 0 && (
                            <ul className="admin-custom-size-list">
                              {customFlavourIds.map((id) => (
                                <li key={id}>
                                  <strong>{flavourPool.find((item) => item.id === id)?.name ?? id}</strong>
                                  <button className="admin-custom-remove" type="button" onClick={() => setCustomFlavourIds((current) => current.filter((item) => item !== id))}>Remove</button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      );
                    })()}
                    <div className="field">
                      <span id="custom-soldout-label">Sold-out flavours</span>
                      <PremiumSelect
                        labelId="custom-soldout-label"
                        placeholder="Select"
                        value={customSoldOut}
                        options={[
                          { value: "disable", label: "Show as sold out", detail: "Greyed out and can't be picked" },
                          { value: "hide", label: "Hide", detail: "Not shown in the picker" },
                          { value: "allow", label: "Still allow", detail: "Can be picked even when sold out" },
                        ]}
                        onChange={(value) => setCustomSoldOut(value === "hide" || value === "allow" ? value : "disable")}
                      />
                    </div>
                  </>
                )}
                {productKind === "single" && (
                  <div className="field">
                    <span id="product-single-recipe-label">Recipe</span>
                    <PremiumSelect
                      searchable
                      labelId="product-single-recipe-label"
                      placeholder="Select recipe"
                      value={singleRecipeId}
                      options={[...recipeOptions].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })).map((o) => ({ value: o.id, label: o.name }))}
                      onChange={setSingleRecipeId}
                    />
                    {productFieldErrors.singleRecipe && <p className="field-error" role="alert">{productFieldErrors.singleRecipe}</p>}
                  </div>
                )}
                {productKind === "collection" && [
                  { key: "1", label: "Single serve", size: 1, price: newProduct.price1 },
                  { key: "4", label: "Box of 4", size: 4, price: newProduct.price4 },
                  { key: "6", label: "Box of 6", size: 6, price: newProduct.price6 },
                  { key: "12", label: "Box of 12", size: 12, price: newProduct.price12 },
                  { key: "custom", label: `Box of ${Math.floor(Number(newProduct.customQty)) || "…"}`, size: Math.floor(Number(newProduct.customQty)) || 0, price: newProduct.customPrice },
                ]
                  .filter((box) => box.price.trim() !== "" && Number(box.price) > 0 && box.size >= 1)
                  .map((box) => {
                    const rows = newProduct.boxRecipes[box.key] || [];
                    const chosen = rows.reduce((t, r) => t + (r.recipeId ? Math.floor(Number(r.quantity)) || 0 : 0), 0);
                    const setRows = (next: { recipeId: string; quantity: string }[]) => setNewProduct({ ...newProduct, boxRecipes: { ...newProduct.boxRecipes, [box.key]: next } });
                    return (
                      <div className="admin-product-recipes" key={box.key}>
                        <p className="drop-step-label">{box.label}: {chosen} of {box.size} cookies chosen</p>
                        {rows.map((row, n) => (
                          <div className="admin-create-order-line drop-recipe-row" key={n}>
                            <div className="field">
                              <span id={`product-recipe-${box.key}-${n}`}>Recipe</span>
                              <PremiumSelect
                                labelId={`product-recipe-${box.key}-${n}`}
                                placeholder="Select recipe"
                                value={row.recipeId}
                                options={recipeOptions.map((o) => ({ value: o.id, label: o.name }))}
                                onChange={(value) => setRows(rows.map((r, k) => (k === n ? { ...r, recipeId: value } : r)))}
                              />
                            </div>
                            <label className="field"><span>Quantity</span><input inputMode="numeric" placeholder="1" value={row.quantity} onChange={(event) => setRows(rows.map((r, k) => (k === n ? { ...r, quantity: event.target.value.replace(/\D/g, "") } : r)))} /></label>
                            <button type="button" className="admin-text-button admin-create-order-remove" onClick={() => setRows(rows.filter((_, k) => k !== n))}>
                              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M6.75 10h6.5" /></svg>
                              Remove
                            </button>
                          </div>
                        ))}
                        {productFieldErrors[`recipes-${box.key}`] && <p className="field-error" role="alert">{productFieldErrors[`recipes-${box.key}`]}</p>}
                        <button type="button" className="admin-text-button admin-create-order-add" onClick={() => setRows([...rows, { recipeId: "", quantity: "1" }])}>
                          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25" /><path d="M10 6.75v6.5M6.75 10h6.5" /></svg>
                          {rows.length ? "Add another recipe" : `Link recipe to ${box.label.toLowerCase()}`}
                        </button>
                      </div>
                    );
                  })}
                <fieldset className="admin-image-generator">
                  <legend>Product imagery</legend>
                  <div className="field">
                    <label id="product-imagery-label">Product page imagery</label>
                    <PremiumSelect
                      labelId="product-imagery-label"
                      value={heroMode}
                      options={[
                        { value: "cookie", label: "3D cookie" },
                        { value: "carousel", label: "Photo carousel" },
                        { value: "dimensions", label: "Cookie dimensions" },
                      ]}
                      placeholder="Choose a layout"
                      onChange={(value) => {
                        setHeroMode(value === "carousel" || value === "dimensions" ? value : "cookie");
                        setHideGallery(value === "carousel" || value === "dimensions");
                      }}
                    />
                  </div>
                  {heroMode !== "cookie" && (
                    <div className="admin-hero-carousel-panel">
                      <p>{heroMode === "dimensions" ? "Upload two photos of the cookie in this order: bird’s eye, then side on. They show on the product page with 10 cm × 10 cm × 2 cm and the weight you enter flagged." : "Upload photos to show as a swipeable carousel on this product page in place of the 3D cookie. The first photo appears first, and you can reorder or remove photos below."}</p>
                      {heroMode === "dimensions" && (
                        <div className="field">
                          <label htmlFor="product-hero-weight">Cookie weight (enter every time)</label>
                          <input id="product-hero-weight" value={heroWeight} onChange={(event) => setHeroWeight(event.target.value)} placeholder="e.g. 180 g" maxLength={12} required />
                        </div>
                      )}
                      <label
                        className={`admin-reference-dropzone admin-gallery-dropzone${heroDragActive ? " is-active" : ""}`}
                        htmlFor="product-hero-photos"
                        tabIndex={0}
                        onDragEnter={(event) => {
                          event.preventDefault();
                          setHeroDragActive(true);
                        }}
                        onDragOver={(event) => event.preventDefault()}
                        onDragLeave={(event) => {
                          if (event.currentTarget === event.target) setHeroDragActive(false);
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          setHeroDragActive(false);
                          addHeroFiles(Array.from(event.dataTransfer.files));
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            document.getElementById("product-hero-photos")?.click();
                          }
                        }}
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                        </svg>
                        <span>Click to upload photos</span>
                        <small>or drag and drop · JPG, PNG or WebP · 10MB each</small>
                        <input
                          id="product-hero-photos"
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(event) => {
                            addHeroFiles(Array.from(event.target.files || []));
                            event.target.value = "";
                          }}
                        />
                      </label>
                      {(heroImages.length > 0 || heroFiles.length > 0) && (
                        <PhotoReorderList
                          images={heroImages}
                          files={heroFiles}
                          label={(index) => (heroMode === "dimensions" ? ["Bird’s eye", "Side on"][index] ?? `Photo ${index + 1}` : index === 0 ? "First photo" : `Photo ${index + 1}`)}
                          onImagesChange={setHeroImages}
                          onFilesChange={setHeroFiles}
                        />
                      )}
                      {heroMode === "carousel" && (<div className="admin-card-image-field">
                        <strong>Crumbs page image</strong>
                        <p>Optional. Shown only on the Crumbs page and homepage card, never on this product page. Leave empty to use the default cookie.</p>
                        <label
                          className={`admin-reference-dropzone admin-gallery-dropzone${cardDragActive ? " is-active" : ""}`}
                          htmlFor="product-card-photo"
                          tabIndex={0}
                          onDragEnter={(event) => {
                            event.preventDefault();
                            setCardDragActive(true);
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDragLeave={(event) => {
                            if (event.currentTarget === event.target) setCardDragActive(false);
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            setCardDragActive(false);
                            addCardFile(Array.from(event.dataTransfer.files));
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              document.getElementById("product-card-photo")?.click();
                            }
                          }}
                        >
                          <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                          </svg>
                          <span>Click to upload a photo</span>
                          <small>or drag and drop · JPG, PNG or WebP · 10MB</small>
                          <input
                            id="product-card-photo"
                            type="file"
                            accept="image/*"
                            onChange={(event) => {
                              addCardFile(Array.from(event.target.files || []));
                              event.target.value = "";
                            }}
                          />
                        </label>
                        {(cardImage || cardFile) && (
                          <ol className="admin-product-images">
                            <li>
                              {cardFile ? <PendingPhotoPreview file={cardFile} /> : <Image src={cardImage} alt="" width={56} height={44} unoptimized />}
                              <div>
                                <strong>{cardFile ? "New photo (saved on save)" : "Crumbs page image"}</strong>
                                <span>{cardFile ? cardFile.name : cardImage.split("/").pop()}</span>
                              </div>
                              <div className="admin-product-image-actions">
                                <button
                                  className="text-button"
                                  type="button"
                                  onClick={() => {
                                    setCardFile(null);
                                    if (!cardFile) setCardImage("");
                                  }}
                                >
                                  Remove
                                </button>
                              </div>
                            </li>
                          </ol>
                        )}
                      </div>)}
                    </div>
                  )}
                  {heroMode === "cookie" && (<>
                  <p>
                    Add up to ten reference photos and generate the complete
                    storefront image set. OpenAI automatically creates a
                    side-profile image, like the Signature Crumbie, as the
                    storefront cover; any additional images, opening bird’s-eye, become the
                    rotatable product-page view. Generating a new set replaces
                    the current product imagery.
                  </p>
                  <label
                    className={`admin-reference-dropzone admin-gallery-dropzone${referenceDropActive ? " is-active" : ""}`}
                    htmlFor="product-image-references"
                    tabIndex={0}
                    onDragEnter={(event) => {
                      event.preventDefault();
                      setReferenceDropActive(true);
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDragLeave={(event) => {
                      if (event.currentTarget === event.target) {
                        setReferenceDropActive(false);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setReferenceDropActive(false);
                      setReferenceImages(Array.from(event.dataTransfer.files));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        document.getElementById("product-image-references")?.click();
                      }
                    }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                    </svg>
                    <span>Click to upload photos</span>
                    <small>or drag and drop · up to 5 images · 10MB each</small>
                    <input
                      id="product-image-references"
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(event) =>
                        setReferenceImages(Array.from(event.target.files ?? []))
                      }
                    />
                  </label>
                  {referenceImageFiles.length > 0 && (
                    <ul className="admin-reference-selection" aria-label="Selected reference photos">
                      {referenceImageFiles.map((file, index) => (
                        <li key={`${file.name}-${file.lastModified}`}>
                          <span>{file.name}</span>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => removeReferenceImage(index)}
                            aria-label={`Remove ${file.name}`}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label id="product-image-count-label">Images to generate</label>
                  <PremiumSelect
                    labelId="product-image-count-label"
                    value={String(generatedImageCount)}
                    options={GENERATED_IMAGE_COUNTS.map((count) => ({
                      value: String(count),
                      label: `${count} image${count === 1 ? "" : "s"}${count === RECOMMENDED_IMAGE_COUNT ? " (full 360° rotation)" : ""}`,
                    }))}
                    placeholder={`${RECOMMENDED_IMAGE_COUNT} images (recommended)`}
                    onChange={(value) => setGeneratedImageCount(Number(value))}
                  />
                  <label htmlFor="product-image-direction">
                    Additional creative direction <span>(optional)</span>
                  </label>
                  <textarea
                    id="product-image-direction"
                    rows={3}
                    maxLength={500}
                    value={imageDirection}
                    onChange={(event) => setImageDirection(event.target.value)}
                    placeholder="For example: show a broken edge and generous chocolate chunks"
                  />
                  {generationStatus.startsWith("Generating") || generationStatus.startsWith("Connection lost") ? (
                    <div className="admin-generate-progress" role="status">
                      <div className="admin-generate-progress-text">
                        <span>
                          {generationProgress.total
                            ? `Generating image ${Math.min(generationProgress.done + 1, generationProgress.total)} of ${generationProgress.total}`
                            : "Preparing photos"}
                        </span>
                        <span>
                          {generationProgress.total
                            ? `${Math.round((generationProgress.done / generationProgress.total) * 100)}%`
                            : ""}
                        </span>
                      </div>
                      <div
                        className="admin-generate-progress-track"
                        role="progressbar"
                        aria-label="Image generation progress"
                        aria-valuemin={0}
                        aria-valuemax={generationProgress.total || 1}
                        aria-valuenow={generationProgress.done}
                      >
                        <div
                          className="admin-generate-progress-fill"
                          style={{
                            width: `${generationProgress.total ? Math.max(4, (generationProgress.done / generationProgress.total) * 100) : 4}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button
                      className="btn btn-light admin-generate-button"
                      type="button"
                      onClick={generateProductImage}
                    >
                      <span className="admin-generate-label">
                        Generate
                      </span>
                    </button>
                  )}
                  {generationStatus &&
                    !generationStatus.startsWith("Generating") &&
                    !generationStatus.startsWith("Connection lost") && (
                      <p className="admin-generator-status" role="status">
                        {generationStatus}
                      </p>
                    )}
                  {productImages.length > 0 && (
                    <ol className="admin-product-images">
                      {productImages.map((image, index) => (
                        <li key={image}>
                          <Image
                            src={image}
                            alt=""
                            width={56}
                            height={44}
                            unoptimized={!image.includes("images.unsplash.com")}
                          />
                          <div>
                            <strong>{index === 0 ? "Automatic storefront cover" : `Rotation frame ${index}`}</strong>
                            <span>{image.split("/").pop()}</span>
                          </div>
                          <div className="admin-product-image-actions">
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => removeProductImage(index)}
                            >
                              Remove
                            </button>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                  </>)}
                </fieldset>
                </div>
              </div>
              <div className="admin-product-form-actions">
                <button
                  className={`btn btn-dark${
                    productStatus === "Saving..." || productStatus === "Publishing..."
                      ? " btn-loading"
                      : ""
                  }`}
                  disabled={
                    productStatus === "Saving..." ||
                    productStatus === "Publishing..." ||
                    !productChanged
                  }
                >
                  {(productStatus === "Saving..." ||
                    productStatus === "Publishing...") && (
                    <span className="btn-spinner" aria-hidden="true" />
                  )}
                  {editingProductId ? "Save changes" : "Publish product"}
                </button>
                {productStatus &&
                  productStatus !== "Saving..." &&
                  productStatus !== "Publishing..." && <span>{productStatus}</span>}
              </div>
            </form>
            {!productsLoaded ? (
              <CrumbLoader label="Loading products" />
            ) : (
            (() => {
              const findVariant = (product: (typeof orderedProducts)[number], key: (typeof sizeColumns)[number]["key"]) =>
                product.variants.find((item) => (key === "custom" ? ![1, 4, 6, 12].includes(item.quantity) : item.quantity === key));
              const renderProductTable = (tableProducts: typeof orderedProducts, isCustomTable: boolean) => {
                const visibleColumns = sizeColumns.filter((column) => tableProducts.some((product) => findVariant(product, column.key)));
                return (
            <table className={`table admin-pickup-table admin-product-table${isCustomTable ? " admin-custom-products-table" : ""}`}>
              <thead>
                <tr>
                  <th>{isCustomTable ? (tableProducts[0]?.name ?? "Custom box") : "Product"}</th>
                  {isCustomTable ? <th className="admin-product-price">Price</th> : visibleColumns.map((column) => (
                    <th className="admin-product-price" key={column.key}>{column.label}</th>
                  ))}
                  <th className="admin-table-action">
                    {isCustomTable && tableProducts[0] ? (() => {
                      const product = tableProducts[0];
                      return (
                        <div className="admin-kebab">
                          <button aria-expanded={orderMenuId === `product:${product.id}`} aria-haspopup="menu" aria-label={`${product.name} actions`} className="admin-kebab-trigger" type="button" onClick={() => setOrderMenuId((current) => (current === `product:${product.id}` ? null : `product:${product.id}`))}>
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="5" r="1.8" fill="currentColor" /><circle cx="12" cy="12" r="1.8" fill="currentColor" /><circle cx="12" cy="19" r="1.8" fill="currentColor" /></svg>
                          </button>
                          {orderMenuId === `product:${product.id}` && (
                            <div className="admin-kebab-menu" role="menu">
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); openProductLayout(); }}>Edit</button>
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); void setProductSoldOut(product, !product.soldOut); }}>{product.soldOut ? "Mark as available" : "Mark as sold out"}</button>
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); void setProductArchived(product, true); }}>Archive</button>
                              <button role="menuitem" type="button" className="is-danger" onClick={() => { setOrderMenuId(null); setDeleteTarget(product); }}>Delete</button>
                            </div>
                          )}
                        </div>
                      );
                    })() : <span className="sr-only">Actions</span>}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableProducts.length ? (
                  tableProducts.map((product, rowIndex) => (
                    <Fragment key={product.id}>
                    {!isCustomTable && (
                    <tr
                      data-product-id={product.id}
                      className={draggedProduct === product.id ? "is-dragging" : undefined}
                      onDragOver={(event) => {
                        if (!draggedProduct) return;
                        event.preventDefault();
                        moveProduct(draggedProduct, product.id);
                      }}
                      onDrop={(event) => event.preventDefault()}
                    >
                      <td>
                        <div className="admin-product-cell">
                          {product.id === heroProductId ? (
                            <span className="admin-drag-handle-spacer" aria-hidden="true" />
                          ) : (
                            <button
                              className="admin-drag-handle"
                              type="button"
                              aria-label={`Reorder ${product.name}. Use arrow keys to move.`}
                              onPointerDown={(event) => {
                                if (event.pointerType === "mouse" && event.button !== 0) return;
                                event.preventDefault();
                                if (touchDragRef.current) return;
                                touchDragRef.current = true;
                                setDraggedProduct(product.id);
                                const onMove = (move: PointerEvent) => {
                                  if (move.clientY < 80) window.scrollBy(0, -24);
                                  else if (move.clientY > window.innerHeight - 80) window.scrollBy(0, 24);
                                  const row = document
                                    .elementFromPoint(move.clientX, move.clientY)
                                    ?.closest<HTMLElement>("tr[data-product-id]");
                                  const targetId = row?.dataset.productId;
                                  if (targetId) moveProductRef.current(product.id, targetId);
                                };
                                const finish = (save: boolean) => {
                                  window.removeEventListener("pointermove", onMove);
                                  window.removeEventListener("pointerup", onUp);
                                  window.removeEventListener("pointercancel", onCancel);
                                  touchDragRef.current = false;
                                  setDraggedProduct(null);
                                  if (save) void saveProductOrder();
                                };
                                const onUp = () => finish(true);
                                const onCancel = () => finish(false);
                                window.addEventListener("pointermove", onMove);
                                window.addEventListener("pointerup", onUp);
                                window.addEventListener("pointercancel", onCancel);
                              }}
                              onKeyDown={(event) => {
                                const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                                if (!offset) return;
                                event.preventDefault();
                                const target = tableProducts[rowIndex + offset];
                                if (!target || target.id === heroProductId) return;
                                const tbody = event.currentTarget.closest("tbody");
                                moveProduct(product.id, target.id);
                                requestAnimationFrame(() => {
                                  tbody?.querySelectorAll<HTMLButtonElement>(".admin-drag-handle")[rowIndex - (heroProductId ? 1 : 0) + offset]?.focus();
                                  void saveProductOrder();
                                });
                              }}
                            >
                              <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
                                <circle cx="6" cy="4" r="1.1" />
                                <circle cx="10" cy="4" r="1.1" />
                                <circle cx="6" cy="8" r="1.1" />
                                <circle cx="10" cy="8" r="1.1" />
                                <circle cx="6" cy="12" r="1.1" />
                                <circle cx="10" cy="12" r="1.1" />
                              </svg>
                            </button>
                          )}
                          <div>
                            <div className="admin-product-name">
                              <span className={product.soldOut ? "admin-soldout-name" : undefined}>{product.name}</span>
                              {product.id === heroProductId && <span className="admin-hero-tag">Hero</span>}
                              {product.soldOut && <span className="admin-soldout-tag">Sold out</span>}
                            </div>
                            <div className="admin-product-description">
                              {product.description}
                            </div>
                          </div>
                        </div>
                      </td>
                      {isCustomTable ? (
                        <td className="admin-product-price" aria-hidden="true" />
                      ) : visibleColumns.map((column) => {
                        const variant = findVariant(product, column.key);
                        return (
                          <td className="admin-product-price" data-label={column.label} key={column.key}>
                            {variant ? (column.key === "custom" ? `${variant.quantity} · $${variant.price}` : `$${variant.price}`) : "—"}
                          </td>
                        );
                      })}
                      <td className="admin-table-action">
                        <div className="admin-kebab">
                          <button
                            aria-expanded={orderMenuId === `product:${product.id}`}
                            aria-haspopup="menu"
                            aria-label={`${product.name} actions`}
                            className="admin-kebab-trigger"
                            type="button"
                            onClick={() => setOrderMenuId((current) => (current === `product:${product.id}` ? null : `product:${product.id}`))}
                          >
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                              <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                              <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                            </svg>
                          </button>
                          {orderMenuId === `product:${product.id}` && (
                            <div className="admin-kebab-menu" role="menu">
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); editProduct(product); }}>Edit</button>
                              <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); void setProductSoldOut(product, !product.soldOut); }}>{product.soldOut ? "Mark as available" : "Mark as sold out"}</button>
                              {product.id !== heroProductId && (
                                <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); void setProductArchived(product, true); }}>Archive</button>
                              )}
                              <button role="menuitem" type="button" className="is-danger" onClick={() => { setOrderMenuId(null); setDeleteTarget(product); }}>Delete</button>
                            </div>
                          )}
                        </div>
                        {product.id === heroProductId && <span aria-hidden="true" className="admin-hero-tag admin-hero-tag-action">Hero</span>}
                      </td>
                    </tr>
                    )}
                    {isCustomTable && [...product.variants].sort((x, y) => x.quantity - y.quantity).map((item) => (
                      <tr className="admin-box-size-row" key={item.id}>
                        <td><div className="admin-product-name">{item.quantity} cookies</div></td>
                        <td className="admin-product-price" data-label="Price">${item.price}</td>
                        <td className="admin-table-action">
                          <button type="button" className="admin-box-size-remove" onClick={() => void removeBoxSize(product, item.id)}>Remove</button>
                        </td>
                      </tr>
                    ))}
                    </Fragment>
                  ))
                ) : (
                  <tr>
                    <td colSpan={isCustomTable ? 3 : visibleColumns.length + 2}>No products</td>
                  </tr>
                )}
              </tbody>
            </table>
                );
              };
              const customProducts = orderedProducts.filter((item) => item.customBox);
              const regularProducts = orderedProducts.filter((item) => !item.customBox);
              return (
                <>
                  {renderProductTable(regularProducts, false)}
                  {customProducts.length > 0 && renderProductTable(customProducts, true)}
                </>
              );
            })()
            )}
            {archivedProducts.length > 0 && (
              <AdminAccordion title={`Archived products (${archivedProducts.length})`}>
                <table className="table admin-pickup-table admin-product-table admin-products-table">
                  <tbody>
                    {archivedProducts.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <div className="admin-product-name">{product.name}</div>
                          <div className="admin-product-description">{product.description}</div>
                        </td>
                        <td className="admin-table-action">
                          <div className="admin-kebab">
                            <button
                              aria-expanded={orderMenuId === `product:${product.id}`}
                              aria-haspopup="menu"
                              aria-label={`${product.name} actions`}
                              className="admin-kebab-trigger"
                              type="button"
                              onClick={() => setOrderMenuId((current) => (current === `product:${product.id}` ? null : `product:${product.id}`))}
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                                <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                              </svg>
                            </button>
                            {orderMenuId === `product:${product.id}` && (
                              <div className="admin-kebab-menu" role="menu">
                                <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); editProduct(product); }}>Edit</button>
                                <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); void setProductArchived(product, false); }}>Restore</button>
                                <button role="menuitem" type="button" className="is-danger" onClick={() => { setOrderMenuId(null); setDeleteTarget(product); }}>Delete</button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </AdminAccordion>
            )}
            {cardSettings && managedProducts.length > 0 && (
              <AdminAccordion title="Product layout">
                <ProductLayoutSettings recipes={recipeOptions} products={managedProducts} initial={cardSettings} begin={beginAdminAction} finish={finishAdminAction} onPromoSaved={handlePromoSaved} onCustomSaved={(saved) => setManagedProducts((current) => (saved.archived ? current.filter((item) => item.id !== saved.id) : [...current.filter((item) => item.id !== saved.id), saved]))} />
              </AdminAccordion>
            )}
            {cardSettings && (
              <AdminAccordion title="Card settings">
                <CardSettings part="card" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />
              </AdminAccordion>
            )}
          </>
        )}
        {(tab === "pickup windows" || tab === "delivery windows") && (
          <>
            {deliveryTab && cardSettings && !deliveryOn && (
              <p className="admin-sync-note admin-delivery-off-note" role="note">
                <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="8" cy="8" r="6.25" />
                  <path d="M8 4.75V8l2.1 1.4" />
                </svg>
                <span>Delivery is turned off and won&apos;t display on the website.</span>
              </p>
            )}
            <form className="admin-modal admin-add-date" onSubmit={addPickupDate} noValidate>
              <div className="admin-modal-header">
                <h2>Add {dateNoun} window</h2>
                <label
                  className="btn btn-light admin-pickup-close"
                  htmlFor="pickup-modal-toggle"
                  aria-label="Close modal"
                  title="Close"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                    <path d="m5 5 10 10M15 5 5 15" />
                  </svg>
                </label>
              </div>
              <div className="admin-modal-body" key={pickupFormKey}>
              <div className={`field${pickupFieldErrors.date ? " has-error" : ""}`}>
                <label htmlFor="new-pickup-date">{deliveryTab ? "Delivery" : "Pickup"} window</label>
                <DatePicker
                  id="new-pickup-date"
                  value={newPickupDate}
                  onChange={setNewPickupDate}
                />
                {pickupFieldErrors.date && (
                  <p className="field-error" role="alert">{pickupFieldErrors.date}</p>
                )}
              </div>
              <div className="admin-time-range">
                <div className={`field${pickupFieldErrors.start ? " has-error" : ""}`}>
                  <label htmlFor="new-pickup-start">Start time</label>
                  <TimePicker
                    id="new-pickup-start"
                    label="Start time"
                    value={newPickupStart}
                    onChange={setNewPickupStart}
                  />
                  {pickupFieldErrors.start && (
                    <p className="field-error" role="alert">{pickupFieldErrors.start}</p>
                  )}
                </div>
                <div className={`field${pickupFieldErrors.end ? " has-error" : ""}`}>
                  <label htmlFor="new-pickup-end">End time</label>
                  <TimePicker
                    id="new-pickup-end"
                    label="End time"
                    value={newPickupEnd}
                    onChange={setNewPickupEnd}
                  />
                  {pickupFieldErrors.end && (
                    <p className="field-error" role="alert">{pickupFieldErrors.end}</p>
                  )}
                </div>
              </div>
              </div>
              <div className="admin-modal-actions">
                <button
                  className={`btn btn-dark${
                    pickupDateStatus === "Saving..." ? " btn-loading" : ""
                  }`}
                  disabled={pickupDateStatus === "Saving..."}
                >
                  {pickupDateStatus === "Saving..." && (
                    <span className="btn-spinner" aria-hidden="true" />
                  )}
                  {`Add ${dateNoun} window`}
                </button>
                {pickupDateStatus && pickupDateStatus !== "Saving..." && (
                  <span>{pickupDateStatus}</span>
                )}
              </div>
            </form>
            <div>
            <div className="admin-enquiry-filters admin-schedule-filters admin-window-filters">
              <div className="admin-enquiry-filter">
                <span id="window-filter-label">Status</span>
                <PremiumSelect
                  labelId="window-filter-label"
                  value={pickupFilter}
                  options={[
                    { value: "open", label: "Open windows" },
                    { value: "closed", label: "Closed windows" },
                    { value: "all", label: "All windows" },
                  ]}
                  placeholder="Open windows"
                  onChange={(value) => setPickupFilter(value as PickupFilter)}
                />
              </div>
              {pickupFilter !== "open" && (
                <button className="admin-filter-reset" type="button" onClick={() => setPickupFilter("open")}>
                  Reset filters
                </button>
              )}
            </div>
            {(() => {
              const visiblePickupDates = managedDates.filter(
                (pickupDate) =>
                  pickupFilter === "all" ||
                  (pickupFilter === "closed"
                    ? isDateClosed(pickupDate)
                    : !isDateClosed(pickupDate)),
              );
              return (
                <table className="table admin-pickup-table">
                  <thead>
                    <tr>
                      <th>Window</th>
                      <th>{deliveryTab ? "Delivery" : "Pickup"} window</th>
                      <th>Status</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePickupDates.length ? (
                      visiblePickupDates.map((pickupDate) => {
                        const closed = isDateClosed(pickupDate);
                        return (
                          <tr key={pickupDate.id}>
                            <td>{formatPickupDate(pickupDate.date)}</td>
                            <td>{pickupDate.window}</td>
                            <td>
                              <span
                                className={
                                  closed ? "status" : "status status-live"
                                }
                              >
                                {closed ? "Closed" : "Open"}
                              </span>
                            </td>
                            <td className="admin-table-action">
                              <div className="admin-kebab">
                                <button
                                  aria-expanded={orderMenuId === `window:${pickupDate.id}`}
                                  aria-haspopup="menu"
                                  aria-label={`${formatPickupDate(pickupDate.date)} actions`}
                                  className="admin-kebab-trigger"
                                  type="button"
                                  onClick={() => setOrderMenuId((current) => (current === `window:${pickupDate.id}` ? null : `window:${pickupDate.id}`))}
                                >
                                  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                                    <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                    <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                  </svg>
                                </button>
                                {orderMenuId === `window:${pickupDate.id}` && (
                                  <div className="admin-kebab-menu" role="menu">
                                    <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); startExtendDate(pickupDate); }}>Extend</button>
                                    {!closed && <button role="menuitem" type="button" onClick={() => { setOrderMenuId(null); setClosingDate(pickupDate); }}>Close</button>}
                                    <button role="menuitem" type="button" className="is-danger" onClick={() => { setOrderMenuId(null); requestPickupDateRemoval(pickupDate); }}>Remove</button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td className="admin-empty-row" colSpan={4}>No {dateNoun} windows</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              );
            })()}
            </div>
          </>
        )}
        {tab === "email templates" && !emailTemplateKey && (
          <table className="table admin-pickup-table admin-template-table">
            <thead>
              <tr>
                <th>Template</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {emailTemplates.map((template) => (
                <tr key={template.key}>
                  <td>{template.name}</td>
                  <td className="admin-table-action">
                    <button className="text-button" type="button" onClick={() => editEmailTemplate(template)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "email templates" && emailTemplateKey && (() => {
          const template = emailTemplates.find((item) => item.key === emailTemplateKey);
          if (!template) return null;
          const bodyMax = template.key === "gift" ? 400 : template.key === "subscribeConfirm" ? 600 : 3000;
          return <form className="enquiry-form admin-editor" onSubmit={saveContent}>
            <div className="admin-template-editor-heading"><button className="text-button" type="button" onClick={() => setEmailTemplateKey(null)}><svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m10 3-5 5 5 5" /></svg>Back to templates</button><h2>{template.name}</h2><p>{template.description}</p></div>
            <div className="admin-editor-fields">
              <div className="field"><label htmlFor="email-template-subject">Subject</label><textarea id="email-template-subject" rows={2} maxLength={140} style={{ resize: "none" }} value={content.fields[template.subjectField] || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, [template.subjectField]: event.target.value.replace(/\n/g, " ") } })} /><small className="admin-editor-count">{(content.fields[template.subjectField] || "").length} / 140</small></div>
              <div className="field"><label htmlFor="email-template-body">Body copy</label><textarea id="email-template-body" rows={template.key === "gift" ? 3 : template.key === "subscribeConfirm" ? 4 : 12} maxLength={bodyMax} value={content.fields[template.bodyField] || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, [template.bodyField]: event.target.value } })} /><div className="admin-editor-meta">{usesPickupAddress(template.bodyField) && <small className="admin-editor-hint">{pickupAddressToken} is always replaced with the pickup address in Settings.</small>}<small className="admin-editor-count">{(content.fields[template.bodyField] || "").length} / {bodyMax}</small></div></div>
              {template.key === "subscribeConfirm" && <>
                <div className="field"><label htmlFor="email-template-heading">Heading</label><input id="email-template-heading" maxLength={100} value={content.fields.subscribeHeading || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, subscribeHeading: event.target.value } })} /></div>
                <div className="field"><label htmlFor="email-template-confirm-button">Button text</label><input id="email-template-confirm-button" maxLength={40} value={content.fields.subscribeButtonLabel || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, subscribeButtonLabel: event.target.value } })} /></div>
                <div className="field"><label htmlFor="email-template-footer">Footer note</label><input id="email-template-footer" maxLength={200} value={content.fields.subscribeFooter || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, subscribeFooter: event.target.value } })} /></div>
              </>}
              {template.key === "gift" && <>
                {([["giftHeadline", "Headline", 140, false], ["giftSelfSubject", "Subject when buying for yourself", 140, false], ["giftSelfHeadline", "Headline when buying for yourself", 140, false], ["giftSelfBody", "Body copy when buying for yourself", 400, true], ["giftSteps", "How to use it (one step per line, leave blank to hide)", 400, true], ["giftButtonLabel", "Button text (leave blank for no button)", 40, false]] as const).map(([key, label, max, multiline]) => (
                  <div className="field" key={key}><label htmlFor={`email-template-${key}`}>{label}</label>{multiline
                    ? <textarea id={`email-template-${key}`} rows={key === "giftSteps" ? 4 : 3} maxLength={max} value={content.fields[key] ?? ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, [key]: event.target.value } })} />
                    : <input id={`email-template-${key}`} maxLength={max} value={content.fields[key] ?? ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, [key]: event.target.value } })} />}</div>
                ))}
                <div className="field">
                  <label>Header photo</label>
                  <p>Pick the photo shown at the top of the email. Photos come from the gift card page.</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "18px 0 24px" }}>
                    {(() => {
                      const all = Array.from(new Set([...defaultGiftImages, ...giftEmailPhotos]));
                      const current = content.fields.giftImage && all.includes(content.fields.giftImage) ? content.fields.giftImage : defaultGiftImages[1];
                      return all.map((src, index) => {
                        const active = src === current;
                        return (
                          <button key={src} type="button" aria-pressed={active} aria-label={`Use photo ${index + 1}`} onClick={() => setContent({ ...content, fields: { ...content.fields, giftImage: src } })} style={{ padding: 0, width: 96, height: 72, borderRadius: 10, overflow: "hidden", cursor: "pointer", background: "none", border: `2px solid ${active ? "#efcdaa" : "#4a433a"}`, opacity: active ? 1 : 0.7 }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              </>}
              {template.key === "welcome" && <>
                <div className="field"><label htmlFor="email-template-button-label">Button text (leave blank for no button)</label><input id="email-template-button-label" maxLength={60} value={content.fields.welcomeButtonLabel || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, welcomeButtonLabel: event.target.value } })} /></div>
                <div className="field"><label htmlFor="email-template-button-url">Button link</label><input id="email-template-button-url" type="url" maxLength={300} value={content.fields.welcomeButtonUrl || ""} onChange={(event) => setContent({ ...content, fields: { ...content.fields, welcomeButtonUrl: event.target.value } })} /></div>
                <fieldset className="admin-image-generator admin-welcome-discount">
                  <legend>Welcome discount code</legend>
                  <AdminSwitch
                    checked={(content.fields.welcomeDiscountEnabled ?? "true") !== "false"}
                    onChange={(checked) => setContent({ ...content, fields: { ...content.fields, welcomeDiscountEnabled: checked ? "true" : "false" } })}
                    label="Give new subscribers a one-use discount code in this email"
                  />
                  {(content.fields.welcomeDiscountEnabled ?? "true") !== "false" && <>
                    <div className="field"><label id="email-template-discount-type">Discount type</label><PremiumSelect labelId="email-template-discount-type" value={content.fields.welcomeDiscountType === "amount" ? "amount" : "percent"} options={[{ value: "percent", label: "Percentage off the order" }, { value: "amount", label: "Dollar amount off the order" }]} placeholder="Choose a type" onChange={(value) => setContent({ ...content, fields: { ...content.fields, welcomeDiscountType: value } })} /></div>
                    <div className="field"><label htmlFor="email-template-discount-value">{content.fields.welcomeDiscountType === "amount" ? "Dollars off (e.g. 5)" : "Percent off (e.g. 10)"}</label><input id="email-template-discount-value" inputMode="decimal" maxLength={8} value={content.fields.welcomeDiscountValue ?? "10"} onChange={(event) => setContent({ ...content, fields: { ...content.fields, welcomeDiscountValue: event.target.value.replace(/[^0-9.]/g, "") } })} /></div>
                    <small className="admin-editor-count">Each code works once, expires after 30 days, and is entered at checkout.</small>
                  </>}
                </fieldset>
              </>}
            </div>
            <div className="admin-editor-actions"><button className={`btn btn-light${contentStatus === "Saving..." ? " btn-loading" : ""}`} disabled={contentStatus === "Saving..." || !contentChanged}>{contentStatus === "Saving..." && <span className="btn-spinner" aria-hidden="true" />}Save changes</button>{contentStatus && contentStatus !== "Saving..." && <span>{contentStatus}</span>}</div>
          </form>;
        })()}
        {tab === "page content" && (
          <div ref={pageContentRef}>
            {[
              ...(cardSettings
                ? [
                    ["Crumbs", <CardSettings key="crumbs" part="custom" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />],
                    [
                      "Products",
                      <Fragment key="products">
                        <CardSettings part="page" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />
                        <hr className="admin-accordion-divider" />
                        <CardSettings part="banner" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />
                      </Fragment>,
                    ],
                    ["Delivery", <DeliverySettings key="delivery" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} onSaved={(next) => setCardSettings((current) => (current ? { ...current, ...next } : current))} />],
                    ["Gift card", <CardSettings key="gift" part="gift" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />],
                    ["Checkout", <MessageSettings key="checkout" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />],
                    ["Google listing", <CardSettings key="google" part="search" begin={beginAdminAction} finish={finishAdminAction} initial={cardSettings} />],
                  ]
                : []),
              ...pageContentModules.map(([key, title]) => [
                title,
                <Fragment key={key}>
                  {key === "homepage" && cardSettings && managedProducts.length > 0 && (
                    <>
                      <LandingHeroSettings products={managedProducts} initial={cardSettings} begin={beginAdminAction} finish={finishAdminAction} onSaved={(next) => setCardSettings((current) => (current ? { ...current, ...next } : current))} />
                      <hr className="admin-accordion-divider" />
                    </>
                  )}
                  <ContentEditor moduleName={key} begin={beginAdminAction} finish={finishAdminAction} />
                </Fragment>,
              ]),
            ]
              .sort((x, y) => (x[0] as string).localeCompare(y[0] as string))
              .map(([title, body]) => (
                <AdminAccordion key={title as string} title={title as string}>
                  {body}
                </AdminAccordion>
              ))}
          </div>
        )}
        {tab === "newsletter" && <NewsletterAdmin composing={composingNewsletter} onClose={() => setComposingNewsletter(false)} onOpen={() => setComposingNewsletter(true)} onSuccess={(message) => finishAdminAction(message)} />}
        {tab === "subscribers" && <SubscribersAdmin />}
        {tab === "dashboard" && <AdminFinance renderSaleMenu={renderSaleMenu} onNavigate={(next) => void selectTab(next)} onDeleted={() => finishAdminAction("Receipt deleted")} />}
        {tab === "receipts" && <ReceiptsAdmin onDeleted={() => finishAdminAction("Receipt deleted")} />}
        {tab === "gift cards" && <GiftCardsAdmin open={composingGift} onClose={() => setComposingGift(false)} />}
        {tab === "drops" && <DropsAdmin open={composingDrop} onClose={() => setComposingDrop(false)} />}
        {tab === "discounts" && <DiscountsAdmin open={composingDiscount} onClose={() => setComposingDiscount(false)} />}
        {tab === "recipes" && <RecipesAdmin open={composingRecipe} onClose={() => setComposingRecipe(false)} />}
        {tab === "ingredients" && <IngredientsAdmin open={composingIngredient} onClose={() => setComposingIngredient(false)} />}
        {tab === "settings" && config && (
          <div className="admin-config-grid">
            {Object.entries(config).sort(([a], [b]) => (configLabels[a as keyof Config] || a).localeCompare(configLabels[b as keyof Config] || b)).map(([name, ready]) => (
              <div className="admin-config-item" key={name}>
                <span>{configLabels[name as keyof Config] || name}</span>
                <strong className={ready ? "status status-live" : "status"}>
                  {ready ? "Configured" : name === "r2" ? "Local storage only" : "Missing"}
                </strong>
              </div>
            ))}
          </div>
        )}
        {tab === "settings" && config && (
          <div className="admin-config-finance">
            <FinanceSettings />
          </div>
        )}
      </section>
    </div>
  );
}
