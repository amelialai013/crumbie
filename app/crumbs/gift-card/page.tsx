import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import GiftCardBuy from "@/components/gift-card-buy";
import HeroCarousel from "@/components/hero-carousel";
import ProductCarousel from "@/components/product-carousel";
import ProductCookieImage from "@/components/product-cookie-image";
import { boxesFromPrice, isProductSoldOut, productCardImage, productCardIsPhoto } from "@/lib/catalog";
import { getGiftPage, getPickupDates, getProducts } from "@/lib/catalog-store";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Gift card",
  description: "Send a Club Crumbie digital gift card by email, with a personal message.",
  alternates: { canonical: absoluteUrl("/crumbs/gift-card") },
};

export default async function GiftCardPage() {
  await connection();
  const [{ intro, images, physicalFee }, products, pickupDates] = await Promise.all([getGiftPage(), getProducts(), getPickupDates()]);
  const otherProducts = [...products].sort((a, b) => Number(isProductSoldOut(a, pickupDates)) - Number(isProductSoldOut(b, pickupDates)));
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
      {otherProducts.length > 0 && (
        <div className="shell">
          <ProductCarousel title="More from Club Crumbie">
            {otherProducts.map((other) => (
              <Link className={`product-carousel-card${isProductSoldOut(other, pickupDates) ? " is-sold-out" : ""}`} href={`/crumbs/${other.slug}`} key={other.id}>
                <div className="product-carousel-media">
                  <ProductCookieImage
                    image={productCardImage(other)}
                    photo={productCardIsPhoto(other)}
                    name={other.name}
                    variant={other.id === "product-seasonal" ? "biscoff" : "signature"}
                  />
                  {isProductSoldOut(other, pickupDates) && <span className="product-card-soldout">Sold out</span>}
                </div>
                <div className="product-carousel-body">
                  <div>
                    <h3>{other.name}</h3>
                    <span>Boxes from ${boxesFromPrice(other)}</span>
                  </div>
                  <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
                </div>
              </Link>
            ))}
          </ProductCarousel>
        </div>
      )}
    </section>
  );
}
