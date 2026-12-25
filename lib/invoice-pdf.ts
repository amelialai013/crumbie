import "server-only";
import { invoiceLogoBase64 } from "./invoice-logo";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type InvoiceItem = { name: string; note?: string; quantity: number; cents: number };
export type InvoiceInput = {
	number: string;
	name: string;
	email: string;
	reference: string;
	issued: Date;
	due: Date;
	items: InvoiceItem[];
};

export const bankDetails = { name: "Amelia Lai", bsb: "062 948", account: "75103690" };

const brown = rgb(0.102, 0.078, 0.051);
const ink = brown;
const soft = rgb(0.45, 0.4, 0.35);
const line = rgb(0.847, 0.78, 0.714);

const safe = (text: string) => text.replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022]/g, "");
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value: Date) => value.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });

export async function renderInvoicePdf(input: InvoiceInput) {
	const pdf = await PDFDocument.create();
	pdf.setTitle(`Club Crumbie invoice ${input.number}`);
	pdf.setAuthor("Club Crumbie");
	const sans = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

	const W = 595.28;
	const H = 841.89;
	const M = 56;
	let page = pdf.addPage([W, H]);

	const text = (value: string, x: number, y: number, size: number, font: PDFFont, color = ink, spacing = 0) => {
		const v = safe(value);
		if (!spacing) return page.drawText(v, { x, y, size, font, color });
		let cx = x;
		for (const ch of v) {
			page.drawText(ch, { x: cx, y, size, font, color });
			cx += font.widthOfTextAtSize(ch, size) + spacing;
		}
	};
	const right = (value: string, x: number, y: number, size: number, font: PDFFont, color = ink, spacing = 0) => {
		const v = safe(value);
		text(v, x - font.widthOfTextAtSize(v, size) - spacing * v.length, y, size, font, color, spacing);
	};
	const label = (value: string, x: number, y: number) => text(value, x, y, 9, sans, soft);
	const rule = (y: number) => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: line });

	const logo = await pdf.embedPng(Buffer.from(invoiceLogoBase64, "base64"));
	const logoW = 150;
	page.drawImage(logo, { x: W - M - logoW, y: H - 86, width: logoW, height: (logoW * logo.height) / logo.width });

	text("Invoice", M, H - 94, 46, sans, brown);
	text(`No. ${input.number}`, M, H - 122, 9, sans, soft);

	rule(H - 150);
	const cy = H - 176;
	const x2 = M + 300;
	const x3 = M + 300 + 110;
	const fit = (value: string, font: PDFFont, size: number, max: number) => {
		let v = safe(value);
		if (font.widthOfTextAtSize(v, size) <= max) return v;
		while (v.length > 1 && font.widthOfTextAtSize(`${v}...`, size) > max) v = v.slice(0, -1);
		return `${v}...`;
	};
	label("Billed to", M, cy);
	text(fit(input.name, bold, 10, 230), M, cy - 15, 10, bold);
	text(fit(input.email, sans, 10, 230), M, cy - 29, 10, sans);
	label("Issued", x2, cy);
	text(date(input.issued), x2, cy - 15, 10, sans);
	label("Due", x2, cy - 46);
	text(date(input.due), x2, cy - 61, 10, sans);
	label("Order", x3, cy);
	text(fit(`#${input.reference}`, sans, 10, W - M - x3), x3, cy - 15, 10, sans);
	rule(cy - 84);

	const qtyX = W - M - 90;
	let y = cy - 118;
	label("Item", M, y);
	right("Qty", qtyX, y, 9, sans, soft);
	right("Amount", W - M, y, 9, sans, soft);
	rule(y - 10);
	y -= 34;

	const continuePage = () => {
		page = pdf.addPage([W, H]);
		text(`Invoice No. ${input.number} (continued)`, M, H - 60, 9, sans, soft);
		const top = H - 94;
		label("Item", M, top);
		right("Qty", qtyX, top, 9, sans, soft);
		right("Amount", W - M, top, 9, sans, soft);
		rule(top - 10);
		return top - 34;
	};

	let total = 0;
	const maxName = qtyX - M - 60;
	const wrap = (value: string) => {
		const lines: string[] = [];
		let current = "";
		for (const word of value.split(/\s+/).filter(Boolean)) {
			const next = current ? `${current} ${word}` : word;
			if (current && sans.widthOfTextAtSize(next, 10) > maxName) {
				lines.push(current);
				current = word;
			} else current = next;
		}
		if (current) lines.push(current);
		return lines.length ? lines : [""];
	};
	for (const item of input.items) {
		const nameLines = wrap(safe(item.name));
		const step = 32 + 13 * (nameLines.length - 1) + (item.note ? 12 : 0);
		if (y - step < 60) y = continuePage();
		const amount = item.cents * item.quantity;
		total += amount;
		nameLines.forEach((part, i) => text(part, M, y - 13 * i, 10, sans));
		if (item.note) text(item.note, M, y - 13 * nameLines.length, 8, sans, soft);
		right(String(item.quantity), qtyX, y, 10, sans);
		right(money(amount), W - M, y, 10, sans);
		rule(y - step + 18);
		y -= step;
	}

	if (y < 260) y = continuePage();
	const totalLabelY = y - 6;
	right("Total due", W - M, totalLabelY, 9, sans, soft);
	right(money(total), W - M, totalLabelY - 34, 30, sans, brown);

	const panelH = 92;
	const panelY = 72;
	const pw = W - M * 2;
	const r = 14;
	page.drawSvgPath(`M ${r} 0 H ${pw - r} Q ${pw} 0 ${pw} ${r} V ${panelH - r} Q ${pw} ${panelH} ${pw - r} ${panelH} H ${r} Q 0 ${panelH} 0 ${panelH - r} V ${r} Q 0 0 ${r} 0 Z`, { x: M, y: panelY + panelH, borderColor: line, borderWidth: 0.8 });
	label("Pay by bank transfer", M + 20, panelY + panelH - 24);
	const rows: Array<[string, string]> = [["Account name", bankDetails.name], ["BSB", bankDetails.bsb], ["Account no.", bankDetails.account]];
	rows.forEach(([k, v], i) => {
		text(k, M + 20, panelY + panelH - 44 - i * 14, 9, sans, soft);
		text(v, M + 102, panelY + panelH - 44 - i * 14, 10, bold);
	});
	label("Reference", M + 300, panelY + panelH - 24);
	text(input.reference, M + 300, panelY + panelH - 44, 10, bold);

	return Buffer.from(await pdf.save());
}
