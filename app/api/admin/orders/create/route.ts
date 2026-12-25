import { NextResponse } from "next/server";
import { z } from "zod";
import { getDeliveryDates, getPickupDates, getProducts } from "@/lib/catalog-store";
import { isAdmin } from "@/lib/session";
import { getRecord, saveRecord, setRecord } from "@/lib/store";

const slotSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), window: z.string().trim().min(1).max(60) });

const schema = z.object({
	id: z.string().trim().min(1).max(100).optional(),
	name: z.string().trim().min(1).max(120),
	email: z.string().trim().max(200).email().or(z.literal("")),
	phone: z.string().trim().max(40).optional().default(""),
	notes: z.string().trim().max(1000).optional().default(""),
	fulfilment: z.enum(["pickup", "delivery", "postage"]),
	lines: z
		.array(
			z.object({
				productId: z.string().min(1).optional(),
				variantId: z.string().min(1).optional(),
				customProduct: z.object({ name: z.string().trim().min(1), price: z.number().min(0).max(10000), boxSize: z.number().int().min(1).max(100).optional(), contents: z.array(z.object({ name: z.string().trim().min(1).max(120), quantity: z.number().int().min(1).max(100) })).max(40).optional() }).optional(),
				quantity: z.number().int().min(1).max(100),
				pickupDateId: z.string().optional(),
				customPickup: slotSchema.optional(),
			}),
		)
		.min(1)
		.max(30),
	delivery: z
		.object({
			name: z.string().trim().max(120).optional().default(""),
			street: z.string().trim().min(1).max(200),
			suburb: z.string().trim().min(1).max(100),
			postcode: z.string().trim().min(3).max(10),
		})
		.optional(),
	deliveryDateId: z.string().optional(),
	customDelivery: slotSchema.optional(),
	postageDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
	postageFee: z.number().min(0).max(1000).optional().default(0),
	pickupFee: z.number().min(0).max(1000).optional().default(0),
	deliveryFee: z.number().min(0).max(1000).optional().default(0),
});

export async function POST(req: Request) {
	if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

	const parsed = schema.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Check the order details and try again" }, { status: 400 });
	const input = parsed.data;

	const [products, pickupDates, deliveryDates] = await Promise.all([getProducts({ includeArchived: true }), getPickupDates(), getDeliveryDates()]);

	let deliverySlot: { date: string; window: string } | null = null;
	if (input.fulfilment === "delivery") {
		if (!input.delivery) return NextResponse.json({ error: "Add a delivery address" }, { status: 400 });
		const slot = input.customDelivery ?? deliveryDates.find((item) => item.id === input.deliveryDateId);
		if (!slot) return NextResponse.json({ error: "Choose a delivery date" }, { status: 400 });
		deliverySlot = { date: slot.date, window: slot.window };
	}

	if (input.fulfilment === "postage") {
		if (!input.delivery) return NextResponse.json({ error: "Add a postage address" }, { status: 400 });
		if (!input.postageDate) return NextResponse.json({ error: "Choose a postage date" }, { status: 400 });
	}

	let existing: Record<string, unknown> | null = null;
	if (input.id) {
		existing = await getRecord<Record<string, unknown>>("order", input.id);
		if (!existing) return NextResponse.json({ error: "Order not found" }, { status: 404 });
	}
	const stripeOrder = Boolean(existing && !existing.manual);
	const allOldLines = (existing?.lines as Array<Record<string, unknown>> | undefined) ?? [];
	const giftLines = stripeOrder ? allOldLines.filter((line) => line.fulfilment === "gift") : [];
	const oldLines = stripeOrder ? allOldLines.filter((line) => line.fulfilment !== "gift") : allOldLines;

	for (const line of input.lines) {
		const box = line.customProduct;
		if (box?.boxSize && (box.contents ?? []).reduce((t, c) => t + c.quantity, 0) !== box.boxSize) return NextResponse.json({ error: `A custom box of ${box.boxSize} needs exactly ${box.boxSize} products` }, { status: 400 });
	}

	const lines = [];
	for (const [lineIndex, line] of input.lines.entries()) {
		const product = line.customProduct ? { id: "custom", name: line.customProduct.name } : products.find((item) => item.id === line.productId);
		const variant = line.customProduct
			? { id: "custom", label: line.customProduct.boxSize ? `Custom box of ${line.customProduct.boxSize}` : "Custom", price: line.customProduct.price }
			: products.find((item) => item.id === line.productId)?.variants.find((item) => item.id === line.variantId);
		if (!product || !variant) return NextResponse.json({ error: "One of the products is no longer available" }, { status: 400 });
		const base = {
			productId: product.id,
			productName: product.name,
			variantId: variant.id,
			variantLabel: variant.label,
			unitPrice: variant.price,
			quantity: line.quantity,
			status: typeof oldLines[lineIndex]?.status === "string" ? (oldLines[lineIndex].status as string) : "paid",
			readyNotifiedAt: oldLines[lineIndex]?.readyNotifiedAt ?? null,
			...(line.customProduct?.boxSize ? { boxSize: line.customProduct.boxSize, contents: line.customProduct.contents ?? [] } : {}),
		};
		if (input.fulfilment === "delivery") {
			lines.push({ ...base, fulfilment: "delivery" as const, deliverySlot });
			continue;
		}
		if (input.fulfilment === "postage") {
			lines.push({ ...base, fulfilment: "postage" as const, postageDate: input.postageDate });
			continue;
		}
		const pickup = line.customPickup ? { id: "custom", ...line.customPickup } : pickupDates.find((item) => item.id === line.pickupDateId);
		if (!pickup) return NextResponse.json({ error: `Choose a pickup date for ${product.name}.` }, { status: 400 });
		lines.push({ ...base, fulfilment: "pickup" as const, pickupDateId: pickup.id, pickupDate: pickup.date, pickupWindow: pickup.window });
	}

	const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
	const deliveryFee = input.fulfilment === "delivery" ? input.deliveryFee : 0;
	const pickupFee = input.fulfilment === "pickup" ? input.pickupFee : 0;
	const postageFee = input.fulfilment === "postage" ? input.postageFee : 0;
	const postageDate = input.fulfilment === "postage" ? input.postageDate : undefined;
	const hasAddress = input.fulfilment !== "pickup";
	if (existing && stripeOrder) {
		const original = (existing.original as Record<string, unknown> | undefined) ?? {
			customer: existing.customer,
			lines: existing.lines,
			fulfilment: existing.fulfilment,
			delivery: existing.delivery ?? null,
			deliverySlot: existing.deliverySlot ?? null,
			notes: existing.notes ?? "",
		};
		const delivery =
			hasAddress && input.delivery
				? { ...((existing.delivery as Record<string, unknown> | null) ?? {}), ...input.delivery, name: input.delivery.name || input.name }
				: null;
		const edited = {
			...existing,
			notes: input.notes,
			customer: { ...((existing.customer as Record<string, unknown>) ?? {}), name: input.name, email: input.email, phone: input.phone },
			lines: [...lines, ...giftLines],
			fulfilment: input.fulfilment,
			delivery,
			deliverySlot,
			postageDate,
			original,
			editedAt: new Date().toISOString(),
		};
		try {
			await setRecord("order", existing.id as string, edited);
		} catch {
			return NextResponse.json({ error: "Unable to save the order" }, { status: 503 });
		}
		return NextResponse.json(edited);
	}

	const order = {
		...(existing ?? {}),
		id: input.id ?? crypto.randomUUID(),
		manual: true,
		notes: input.notes,
		customer: { name: input.name, email: input.email, phone: input.phone },
		lines,
		card: null,
		fulfilment: input.fulfilment,
		delivery: hasAddress && input.delivery ? { ...input.delivery, name: input.delivery.name || input.name, source: "manual" as const } : null,
		deliveryFee,
		pickupFee,
		postageFee,
		postageDate,
		deliverySlot,
		paymentStatus: "manual",
		currency: "aud",
		amountTotal: Math.round((subtotal + deliveryFee + pickupFee + postageFee) * 100),
		amountTax: 0,
		automaticTaxStatus: null,
		createdAt: (existing?.createdAt as string | undefined) ?? new Date().toISOString(),
	};

	try {
		if (existing) await setRecord("order", order.id, order);
		else await saveRecord("order", order);
	} catch {
		return NextResponse.json({ error: "Unable to save the order" }, { status: 503 });
	}
	return NextResponse.json(order, { status: existing ? 200 : 201 });
}
