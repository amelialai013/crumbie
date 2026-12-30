import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/session";
import { getProducts } from "@/lib/catalog-store";
import { defaultProductAllergens, defaultProductIngredients, productSlugFromName } from "@/lib/catalog";
import { getRecord, saveRecord, setRecord } from "@/lib/store";
import { uploadMedia } from "@/lib/r2";
import type { Product } from "@/lib/catalog";

function refreshCatalogue() {
	revalidatePath("/");
	revalidatePath("/crumbs");
	revalidatePath("/crumbs/[slug]", "page");
	revalidatePath("/crumbs/gift-card");
}

function validProduct(value: unknown): value is Omit<Product, "images"> & { images?: string[] } {
	if (!value || typeof value !== "object") return false;
	const product = value as Partial<Product>;
	return typeof product.id === "string" && typeof product.slug === "string" && typeof product.name === "string" && typeof product.description === "string" && typeof product.ingredients === "string" && typeof product.allergens === "string" && Array.isArray(product.variants) && product.variants.every((variant) => variant && typeof variant.id === "string" && typeof variant.label === "string" && typeof variant.quantity === "number" && typeof variant.price === "number");
}

export async function GET() {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	return NextResponse.json(await getProducts({ includeArchived: true }));
}

export async function POST(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const form = await request.formData();
	const payload = JSON.parse(String(form.get("product") || "{}"));
	if (!validProduct(payload)) return NextResponse.json({ error: "Invalid product" }, { status: 400 });
	const slug = productSlugFromName(payload.name);
	const existing = await getRecord<Product>("product", payload.id);
	const images = [...(Array.isArray(payload.images) ? payload.images : existing?.images || [])];
	const galleryImages = Array.isArray(payload.galleryImages) ? payload.galleryImages.filter((image): image is string => typeof image === "string") : existing?.galleryImages || [];
	const heroImages = Array.isArray(payload.heroImages) ? payload.heroImages.filter((image): image is string => typeof image === "string") : existing?.heroImages || [];
	let cardImage = typeof payload.cardImage === "string" ? payload.cardImage : undefined;
	let uploadedImages = false;
	try {
		for (const entry of form.getAll("images")) {
			if (entry instanceof File && entry.size > 0) {
				if (!entry.type.startsWith("image/") || entry.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Images must be under 10MB" }, { status: 400 });
				images.push(await uploadMedia(`products/${slug}/${Date.now()}-${entry.name}`, new Uint8Array(await entry.arrayBuffer()), entry.type));
				uploadedImages = true;
			}
		}
		for (const entry of form.getAll("galleryFiles")) {
			if (entry instanceof File && entry.size > 0) {
				if (!entry.type.startsWith("image/") || entry.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Images must be under 10MB" }, { status: 400 });
				galleryImages.push(await uploadMedia(`products/${slug}/gallery/${Date.now()}-${galleryImages.length}-${entry.name}`, new Uint8Array(await entry.arrayBuffer()), entry.type));
			}
		}
		for (const entry of form.getAll("heroFiles")) {
			if (entry instanceof File && entry.size > 0) {
				if (!entry.type.startsWith("image/") || entry.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Images must be under 10MB" }, { status: 400 });
				heroImages.push(await uploadMedia(`products/${slug}/carousel/${Date.now()}-${heroImages.length}-${entry.name}`, new Uint8Array(await entry.arrayBuffer()), entry.type));
			}
		}
		const cardFile = form.get("cardFile");
		if (cardFile instanceof File && cardFile.size > 0) {
			if (!cardFile.type.startsWith("image/") || cardFile.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Images must be under 10MB" }, { status: 400 });
			cardImage = await uploadMedia(`products/${slug}/card/${Date.now()}-${cardFile.name}`, new Uint8Array(await cardFile.arrayBuffer()), cardFile.type);
		}
		const product: Product = {
			...payload,
			slug,
			variants: payload.variants.map((variant) => ({
				...variant,
				recipes: Array.isArray(variant.recipes)
					? variant.recipes
							.filter((r) => !!r && typeof r.recipeId === "string" && r.recipeId.length > 0)
							.slice(0, 20)
							.map((r) => ({ recipeId: r.recipeId.slice(0, 100), name: String(r.name ?? "").slice(0, 120), quantity: Math.min(1000, Math.max(1, Math.floor(Number(r.quantity)) || 1)) }))
					: undefined,
			})),
			ingredients: payload.ingredients.trim() || defaultProductIngredients,
			allergens: payload.allergens.trim() || defaultProductAllergens,
			images,
			galleryImages,
			heroImages,
			cardImage,
			archived: existing?.archived ? true : undefined,
			soldOut: existing?.soldOut ? true : undefined,
			soldOutDates: existing?.soldOutDates,
			customBox: payload.customBox && Array.isArray(payload.customBox.flavourIds)
				? { flavourIds: payload.customBox.flavourIds.filter((id): id is string => typeof id === "string").slice(0, 60), soldOut: payload.customBox.soldOut === "hide" || payload.customBox.soldOut === "allow" ? payload.customBox.soldOut : "disable" }
				: undefined,
			hideGallery: payload.hideGallery === true ? true : undefined,
			heroWeight: payload.heroMode === "dimensions" && typeof payload.heroWeight === "string" && payload.heroWeight.trim() ? payload.heroWeight.trim().slice(0, 12) : undefined,
			heroMode: payload.heroMode === "carousel" || payload.heroMode === "dimensions" ? payload.heroMode : undefined,
			imageMode: uploadedImages || payload.imageMode === "gallery" ? "gallery" : existing?.imageMode,
		};
		await saveRecord("product", product);
		refreshCatalogue();
		return NextResponse.json(product, { status: 201 });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to save product";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}

export async function PUT(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const body = await request.json().catch(() => null);
	const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown): id is string => typeof id === "string") : null;
	if (!ids) return NextResponse.json({ error: "Product order is required" }, { status: 400 });
	try {
		await setRecord("content", "product-order", { id: "product-order", ids });
		refreshCatalogue();
		return NextResponse.json({ ok: true });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to save order";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}

export async function PATCH(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const body = await request.json().catch(() => null);
	if (!body || typeof body.id !== "string" || (typeof body.archived !== "boolean" && typeof body.soldOut !== "boolean")) return NextResponse.json({ error: "Product id and archived or soldOut flag are required" }, { status: 400 });
	try {
		const product = (await getProducts({ includeArchived: true })).find((item) => item.id === body.id);
		if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
		await saveRecord("product", {
			...product,
			...(typeof body.archived === "boolean" ? { archived: body.archived ? true : undefined } : {}),
			...(typeof body.soldOut === "boolean" ? { soldOut: body.soldOut ? true : undefined } : {}),
		});
		refreshCatalogue();
		return NextResponse.json({ ok: true });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to update product";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}

export async function DELETE(request: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const id = new URL(request.url).searchParams.get("id");
	if (!id) return NextResponse.json({ error: "Product id is required" }, { status: 400 });
	try {
		await saveRecord("product", { id, slug: "", name: "", description: "", ingredients: "", allergens: "", images: [], variants: [], removed: true } as Product & { removed: boolean });
		refreshCatalogue();
		return NextResponse.json({ ok: true });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to remove product";
		return NextResponse.json({ error: message }, { status: 503 });
	}
}
