import { boxesFromPrice, isProductSoldOut, productCardImage, productCardIsPhoto } from "@/lib/catalog";
import type { Metadata } from "next";
import Link from "next/link";
import ProductCookieImage from "@/components/product-cookie-image";
import GiftCardFeature from "@/components/gift-card-feature";
import AmbientOrbs from "@/components/ambient-orbs";
import PromoBanner from "@/components/promo-banner";
import { getCustomOrderCopy, getGiftPage, getPickupDates, getProducts, getPromo } from "@/lib/catalog-store";

export const metadata: Metadata = { title: "Crumbs", description: "Browse Club Crumbie small-batch cookie boxes and order for pickup in Ivanhoe, Victoria." };

export default async function Crumbs() {
  const [loaded, pickupDates] = await Promise.all([getProducts(), getPickupDates()]);
  const products = loaded.map((product) => (isProductSoldOut(product, pickupDates) && !product.soldOut ? { ...product, soldOut: true } : product));
  const promo = await getPromo();
  const custom = await getCustomOrderCopy();
  const gift = await getGiftPage();
  const featured = promo ? products.find((product) => product.id === promo.productId) : undefined;
  const gridProducts = (featured ? products.filter((product) => product.id !== featured.id) : products).sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
  return (
    <>
      <section className="page-hero">
        <div className="shell">
          <h1 className="page-title">Crumb selection</h1>
        </div>
      </section>
      {featured && promo && (
        <section className="promo-banner-section">
          <div className="shell">
            <PromoBanner promo={promo} product={featured} />
          </div>
        </section>
      )}
      <section className={`section section-warm cookie-catalog crumbs-catalog${gridProducts.length === 0 ? " crumbs-catalog-empty" : ""}`}>
        <div className="shell">
          <div className={`product-grid product-grid-${Math.min(4, gridProducts.length)}`}>
            {gridProducts.map((product) => (
              <Link className={`product-card${product.soldOut ? " is-sold-out" : ""}`} href={`/crumbs/${product.slug}`} key={product.id}>
                <div className="relative product-card-render">
                  <ProductCookieImage
                    eager
                    image={productCardImage(product)}
                    photo={productCardIsPhoto(product)}
                    name={product.name}
                    variant={product.id === "product-seasonal" ? "biscoff" : "signature"}
                  />
                  {product.soldOut && <span className="product-card-soldout">Sold out</span>}
                </div>
                <div className="product-card-body">
                  <div className="product-card-heading">
                    <h2>{product.name}</h2>
                  </div>
                  <div className="product-card-footer">
                    <span className="price">Boxes from ${boxesFromPrice(product)}</span>
                    <span className="product-card-action">
                      Order now
                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                        <path d="m7 4.5 5.5 5.5L7 15.5" />
                      </svg>
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <GiftCardFeature feature={gift.feature} />
          <div className="explore-crumbs custom-order-banner">
            <AmbientOrbs contained />
            <div className="explore-crumbs-copy">
              <h2>{custom.title}</h2>
              {custom.subtext && <p>{custom.subtext}</p>}
            </div>
            <Link className="btn btn-light btn-arrow" href={custom.link}>
              {custom.button}
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                <path d="m7 4.5 5.5 5.5L7 15.5" />
              </svg>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
