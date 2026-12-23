import ProductCookieImage from "@/components/product-cookie-image";
import { productCardImage, productCardIsPhoto } from "@/lib/catalog";
import { getProducts } from "@/lib/catalog-store";

// Stands in for the product grid when no cookies are currently available.
export default async function ComingSoonCard() {
  const all = await getProducts({ includeArchived: true }).catch(() => []);
  const product = all.find((item) => item.slug === "signature-crumbie") ?? all[0];
  return (
    <a className="product-card is-coming-soon" href="#newsletter">
      <div className="relative product-card-render">
        <ProductCookieImage
          eager
          image={product ? productCardImage(product) : undefined}
          photo={product ? productCardIsPhoto(product) : false}
          name={product?.name ?? "Signature Crumbie"}
          variant="signature"
        />
        <span className="product-card-soldout">Coming soon</span>
      </div>
      <div className="product-card-body">
        <div className="product-card-heading">
          <h2>{product?.name ?? "Signature Crumbie"}</h2>
        </div>
        <div className="product-card-footer">
          <span className="price">Crumbs in the oven</span>
          <span className="product-card-action">
            Get notified
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
              <path d="m7 4.5 5.5 5.5L7 15.5" />
            </svg>
          </span>
        </div>
      </div>
    </a>
  );
}
