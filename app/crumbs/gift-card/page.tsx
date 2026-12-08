import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import GiftCardBuy from "@/components/gift-card-buy";
import HeroCarousel from "@/components/hero-carousel";
import { getGiftPage } from "@/lib/catalog-store";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Gift card",
  description: "Send a Club Crumbie digital gift card by email, with a personal message.",
  alternates: { canonical: absoluteUrl("/crumbs/gift-card") },
};

export default async function GiftCardPage() {
  await connection();
  const { intro, images, physicalFee } = await getGiftPage();
  return (
    <section className="section section-warm product-detail-section">
      <nav className="shell breadcrumb" aria-label="Breadcrumb">
        <Link href="/crumbs">Crumbs</Link>
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
          <path d="m6 3.5 4.5 4.5L6 12.5" />
        </svg>
        <span aria-current="page">Gift card</span>
      </nav>
      <div className="shell product-detail-layout">
        <HeroCarousel images={images} name="Gift card" />
        <GiftCardBuy intro={intro} physicalFee={physicalFee} />
      </div>
    </section>
  );
}
