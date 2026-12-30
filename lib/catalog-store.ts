import "server-only";
import { products as catalogProducts, pickupDates as catalogPickupDates, productSlugFromName, type PickupDate, type Product } from "@/lib/catalog";
import { cardOptionFrom, countdownFrom, customOrderCopyFrom, exploreCopyFrom, galleryCopyFrom, galleryImagesFrom, giftPageFrom, landingFrom, promoFrom, unavailableMessageFrom, giftInvalidMessageFrom, type CardOption } from "@/lib/card";
import { deliveryFrom, type DeliveryOption } from "@/lib/delivery";
import { getRecord, listRecords } from "@/lib/store";

type ProductRecord = Product & { removed?: boolean };

/** Saved display order, with the promo (hero) product always first. */
function orderProducts(products: Product[], order: string[], heroId?: string) {
	const rank = new Map(order.map((id, index) => [id, index]));
	const sorted = products
		.map((product, index) => ({ product, index }))
		.sort((a, b) => (rank.get(a.product.id) ?? order.length) - (rank.get(b.product.id) ?? order.length) || a.index - b.index)
		.map((entry) => entry.product);
	const hero = sorted.find((product) => product.id === heroId);
	return hero ? [hero, ...sorted.filter((product) => product !== hero)] : sorted;
}

export async function getProductOrder(): Promise<string[]> {
	const record = await getRecord<{ ids?: string[] }>("content", "product-order");
	return Array.isArray(record?.ids) ? record.ids.filter((id): id is string => typeof id === "string") : [];
}

export async function getProducts(options: { includeArchived?: boolean } = {}): Promise<Product[]> {
	const [stored, order, settings] = await Promise.all([
		listRecords<ProductRecord>("product"),
		getProductOrder(),
		getRecord<{ fields?: Record<string, string> }>("content", "settings"),
	]);
	const heroId = promoFrom(settings?.fields)?.productId;
	const products = new Map(catalogProducts.map((product) => [product.id, product]));
	stored.forEach((product) => {
		if (product.removed) products.delete(product.id);
		else products.set(product.id, product);
	});
	const visible = Array.from(products.values()).filter((product) => options.includeArchived || !product.archived);
	const sharedCover = options.includeArchived ? undefined : galleryImagesFrom(settings?.fields)[0];
	const ordered = orderProducts(visible, order, options.includeArchived ? undefined : heroId);
	const display = options.includeArchived ? ordered : [...ordered.filter((product) => !product.customBox), ...ordered.filter((product) => product.customBox)];
	return display.map((product) => ({
		...product,
		cardImage: product.customBox ? sharedCover || product.cardImage : product.cardImage,
		slug: productSlugFromName(product.name),
		variants: product.variants.map((variant) => (variant.quantity === 1 && /^box of 1$/i.test(variant.label.trim()) ? { ...variant, label: "Single serve" } : variant)),
		imageMode:
		  product.imageMode ||
		  (product.images.some(
		    (image) =>
		      image.startsWith("/uploads/") || !image.includes("images.unsplash.com"),
		  )
		    ? "gallery"
		    : undefined),
	}));
}

/** Shared by the storefront, admin and checkout so availability cannot diverge. */
export async function getPickupDates(): Promise<PickupDate[]> {
  const stored = await listRecords<PickupDate & { removed?: boolean }>("pickup-date");
  const dates = new Map(catalogPickupDates.map((date) => [date.id, date]));
  for (const date of stored) {
    if (date.removed) dates.delete(date.id);
    else if (date.date) dates.set(date.id, date);
  }
  return Array.from(dates.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function getCardOption(): Promise<CardOption> {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return cardOptionFrom(settings?.fields);
}

export async function getDeliveryDates(): Promise<PickupDate[]> {
  const stored = await listRecords<PickupDate & { removed?: boolean }>("delivery-date");
  const dates = new Map<string, PickupDate>();
  for (const date of stored) {
    if (date.removed) dates.delete(date.id);
    else if (date.date) dates.set(date.id, date);
  }
  return Array.from(dates.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function getDelivery(): Promise<DeliveryOption> {
  const [settings, dates] = await Promise.all([getRecord<{ fields?: Record<string, string> }>("content", "settings"), getDeliveryDates()]);
  return deliveryFrom(settings?.fields, dates);
}

export async function getGalleryCopy() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return galleryCopyFrom(settings?.fields);
}

export async function getGalleryImages() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return galleryImagesFrom(settings?.fields);
}

export async function getPromo() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return promoFrom(settings?.fields);
}

export async function getLanding() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return landingFrom(settings?.fields);
}

export async function getCountdown() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return countdownFrom(settings?.fields);
}

export async function getExploreCopy() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return exploreCopyFrom(settings?.fields);
}

export async function getCustomOrderCopy() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return customOrderCopyFrom(settings?.fields);
}

export async function getGiftInvalidMessage() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return giftInvalidMessageFrom(settings?.fields);
}

export async function getUnavailableMessage() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return unavailableMessageFrom(settings?.fields);
}

export const defaultSearchImage = "/og-image.jpg";

export async function getSearchImage() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return settings?.fields?.searchImage?.trim() || defaultSearchImage;
}

export async function getHeroImage() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return settings?.fields?.heroImage?.trim() || "/hero-default.jpg";
}

export async function getGiftPage() {
  const settings = await getRecord<{ fields?: Record<string, string> }>("content", "settings");
  return giftPageFrom(settings?.fields);
}
