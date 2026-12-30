import { boxesFromPrice, dateCloseTime, productCardImage, productCardIsPhoto } from "@/lib/catalog";
import Link from "next/link";
import { getImageProps } from "next/image";
import NewsletterSignup from "@/components/newsletter-signup";
import PromoBanner from "@/components/promo-banner";
import { getCountdown, getGiftPage, getHeroImage, getLanding, getPickupDates, getProducts, getPromo } from "@/lib/catalog-store";
import whiteLogo from "@/brand/latest-logos/new-text-logo/text-white.png";
import whiteVerticalLogo from "@/brand/latest-logos/new-text-logo/white-vertical-logo.png";
import FeatureHeroGate from "@/components/feature-hero-gate";
import HeroMedia from "@/components/hero-media";
import HeroCountdown from "@/components/hero-countdown";
import FeatureHeroTimer from "@/components/feature-hero-timer";
import ComingSoonCard from "@/components/coming-soon-card";
import ProductCookieImage from "@/components/product-cookie-image";
import { GiftCardTile } from "@/components/gift-card-buy";
import SectionReveal from "@/components/section-reveal";
import ReviewSpotlight from "@/components/review-spotlight";
import { ALL_REVIEWS_URL, getGoogleReviews, REVIEW_URL } from "@/lib/google-reviews";
import { getRecord } from "@/lib/store";

export default async function Home() {
  const [loadedProducts, promo, heroImage, landingSettings, countdown, pickupDates, googleReviews] = await Promise.all([getProducts(), getPromo(), getHeroImage(), getLanding(), getCountdown(), getPickupDates(), getGoogleReviews()]);
  // A product is sold out when flagged, or when none of its pickup windows are still open.
  const allProducts = loadedProducts.map((product) => product);
  const featured = promo ? allProducts.find((product) => product.id === promo.productId) : undefined;
  const products = (featured ? allProducts.filter((product) => product.id !== featured.id) : [...allProducts]).sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
  const giftImage = (await getGiftPage().catch(() => null))?.feature.image;
  const content = await getRecord<{ fields?: Record<string, string> }>("content", "homepage").catch(() => null);
  const f = content?.fields || {};
  const catalogHeading = f.catalogHeading && f.catalogHeading !== "Crumbs for every craving" ? f.catalogHeading : null;
  const logoProps = { alt: "Club Crumbie", quality: 100 };
  const { props: desktopLogo } = getImageProps({ ...logoProps, src: whiteLogo, sizes: "640px" });
  const { props: featureLogo } = getImageProps({ ...logoProps, src: whiteLogo, sizes: "(max-width: 900px) 480px, 640px" });
  const { props: featureMobileLogo } = getImageProps({ ...logoProps, src: whiteVerticalLogo, sizes: "340px" });
  const { props: mobileLogo } = getImageProps({ ...logoProps, src: whiteVerticalLogo, sizes: "340px" });
  // Server component: evaluated once per request, so the current time is intended here.
  // eslint-disable-next-line react-hooks/purity
  const countdownEnded = countdown.active && countdown.enabled && countdown.target <= Date.now() && allProducts.some((product) => product.id === countdown.nextProductId);
  const landingProduct = allProducts.find((product) => product.id === (countdownEnded ? countdown.nextProductId : landingSettings.productId));
  const mainPhoto = landingProduct?.heroMode === "carousel" ? landingProduct.heroImages?.[0] : undefined;
  const cardPhoto = landingProduct && productCardIsPhoto(landingProduct) ? productCardImage(landingProduct) : undefined;
  const sharesCopy = promo?.productId === landingProduct?.id;
  const landingCopy = {
    headline: sharesCopy ? promo?.headline ?? "" : "",
    blurb: sharesCopy ? promo?.blurb ?? "" : "",
    button: promo?.button || "Order now",
    layout: landingSettings.layout,
    pill: landingSettings.pill,
    items: landingSettings.items,
  };
  const landing = (landingSettings.enabled || countdownEnded) && landingProduct && mainPhoto ? { promo: landingCopy, product: landingProduct, mainPhoto, cardPhoto } : null;
  // Next ordering cutoff among the featured product's open pickup dates.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const nextClose = landingSettings.timer && landingProduct && !landingProduct.soldOut
    ? pickupDates
        .filter((date) => !date.soldOut && !landingProduct.soldOutDates?.includes(date.id))
        .map(dateCloseTime)
        .filter((time) => time > now)
        .sort((a, b) => a - b)[0]
    : undefined;
  const arrow = (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="m7 4.5 5.5 5.5L7 15.5" />
    </svg>
  );
  const logo = (
    <h1 className="feature-hero-logo">
      <picture>
        <source media="(max-width: 640px)" srcSet={featureMobileLogo.srcSet} sizes={featureMobileLogo.sizes} />
        <img {...featureLogo} alt={featureLogo.alt} className="hero-logo" loading="eager" fetchPriority="high" />
      </picture>
    </h1>
  );
  const heroSold = !!landing?.product.soldOut;
  const heroTag = heroSold ? <span className="fh-soldout" aria-hidden="true">Sold out</span> : null;
  const title = landing ? landing.promo.headline || landing.product.name : "";
  const blurb = landing ? landing.promo.blurb || landing.product.description : "";
  const renderProduct = (product: (typeof products)[number]) => (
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
  );
  return (
    <>
      {landing && landing.promo.layout === "split" ? (
        <section className={`feature-hero fh-split${heroSold ? " is-sold-out" : ""}`} id="feature-hero" data-gate="pending">
          <FeatureHeroGate targetId="feature-hero" />
          <div className="feature-hero-inner">
            <div className="feature-hero-copy">
              {logo}
              <h2>{title}</h2>
              <p>{blurb}</p>
              <div className="actions">
                {heroSold ? <a className="btn btn-dark btn-arrow" href="#newsletter">Subscribe for updates{arrow}</a> : <Link className="btn btn-dark btn-arrow" href={`/crumbs/${landing.product.slug}`}>{landing.promo.button}{arrow}</Link>}
                <Link className="btn btn-light" href="/crumbs">{f.heroPrimaryLabel || "Explore all crumbs"}</Link>
              </div>
            </div>
            <div className="fh-split-pic fh-item">
              <Link className="fh-split-main" href={`/crumbs/${landing.product.slug}`} aria-label={landing.product.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={landing.mainPhoto} alt={landing.product.name} fetchPriority="high" />
                {heroTag}
              </Link>
              {landing.cardPhoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="fh-split-card" src={landing.cardPhoto} alt="" />
              )}
            </div>
          </div>
        </section>
      ) : landing && landing.promo.layout === "triptych" ? (
        <section className={`feature-hero fh-tri${heroSold ? " is-sold-out" : ""}`} id="feature-hero" data-gate="pending">
          <FeatureHeroGate targetId="feature-hero" />
          <div className="feature-hero-inner">
            <div className="feature-hero-copy">
              {logo}
              <h2>{title}</h2>
            </div>
            <div className="fh-tri-grid">
              <div className="fh-tri-side fh-item">
                <p>{blurb}</p>
                <div className="actions">
                  {heroSold ? <a className="btn btn-dark btn-arrow" href="#newsletter">Subscribe for updates{arrow}</a> : <Link className="btn btn-dark btn-arrow" href={`/crumbs/${landing.product.slug}`}>{landing.promo.button}{arrow}</Link>}
                  <Link className="btn btn-light" href="/contact-us">{f.heroSecondaryLabel || "Make an enquiry"}</Link>
                </div>
              </div>
              <Link className="fh-tri-mid fh-item" href={`/crumbs/${landing.product.slug}`} aria-label={landing.product.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={landing.mainPhoto} alt={landing.product.name} fetchPriority="high" />
                {landing.promo.pill && <span className="fh-tri-cap">{landing.promo.pill}</span>}
                {heroTag}
              </Link>
              <div className="fh-tri-stack fh-item">
                <div className="fh-tri-list">
                  {(landing.promo.items.length ? landing.promo.items : landing.product.variants.map((variant) => variant.label)).map((item, index) => (
                    <div key={`${item}-${index}`}>{item}<span>{String(index + 1).padStart(2, "0")}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : landing ? (
        <section className={`feature-hero${heroSold ? " is-sold-out" : ""}`} id="feature-hero" data-gate="pending">
          <FeatureHeroGate targetId="feature-hero" />
          <div className="feature-hero-inner">
            <div className="feature-hero-copy">
              <h1 className="feature-hero-logo">
                <picture>
                  <source media="(max-width: 640px)" srcSet={featureMobileLogo.srcSet} sizes={featureMobileLogo.sizes} />
                  <img {...featureLogo} alt={featureLogo.alt} className="hero-logo" loading="eager" fetchPriority="high" />
                </picture>
              </h1>
              <h2>{landing.promo.headline || landing.product.name}</h2>
              <p>{landing.promo.blurb || landing.product.description}</p>
              <div className="actions">
                {heroSold ? (
                  <a className="btn btn-dark btn-arrow" href="#newsletter">
                    Subscribe for updates
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                      <path d="m7 4.5 5.5 5.5L7 15.5" />
                    </svg>
                  </a>
                ) : (
                <Link className="btn btn-dark btn-arrow" href={`/crumbs/${landing.product.slug}`}>
                  {landing.promo.button}
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                    <path d="m7 4.5 5.5 5.5L7 15.5" />
                  </svg>
                </Link>
                )}
                <Link className="btn btn-light" href="/crumbs">{f.heroPrimaryLabel || "Explore all crumbs"}</Link>
              </div>
              {nextClose && <FeatureHeroTimer target={nextClose} />}
            </div>
            <div className={`feature-hero-collage${landing.cardPhoto ? "" : " is-single"}`}>
              <Link className="feature-hero-photo feature-hero-main" href={`/crumbs/${landing.product.slug}`} aria-label={landing.product.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={landing.mainPhoto} alt={landing.product.name} fetchPriority="high" />
                {heroTag}
              </Link>
              {landing.cardPhoto && (
                <Link className="feature-hero-photo feature-hero-card" href={`/crumbs/${landing.product.slug}`} aria-label={landing.product.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={landing.cardPhoto} alt="" />
                  {heroTag}
                </Link>
              )}
              <div className="feature-hero-note fh-tri-list">
                {(landing.promo.items.length ? landing.promo.items : landing.product.variants.map((variant) => variant.label)).map((item, index) => (
                  <div key={`${item}-${index}`}>{item}<span>{String(index + 1).padStart(2, "0")}</span></div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
      <section className={`hero${countdown.active && countdown.enabled ? " hero-countdown-on" : ""}${countdown.active ? " hero-countdown-layout" : ""}`}>
        <HeroMedia image={heroImage} />
        <div className="hero-content">
          <h1 className="hero-logo-heading">
            <picture>
              <source media="(max-width: 640px)" srcSet={mobileLogo.srcSet} sizes={mobileLogo.sizes} />
              {/* eslint-disable-next-line jsx-a11y/alt-text -- alt is in desktopLogo */}
              <img {...desktopLogo} className="hero-logo" fetchPriority="high" />
            </picture>
          </h1>
          {countdown.active && countdown.enabled && <HeroCountdown refreshOnEnd={!!countdown.nextProductId} target={countdown.target} label={countdown.label} />}
          <div className="actions">
            <Link className="btn btn-dark btn-arrow" href="/crumbs">
              {f.heroPrimaryLabel || "Explore crumbs"}
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                <path d="m7 4.5 5.5 5.5L7 15.5" />
              </svg>
            </Link>
            <Link className="btn btn-light" href="/contact-us">{f.heroSecondaryLabel || "Make an enquiry"}</Link>
          </div>
        </div>
      </section>
      )}

      {f.homeSection === "dimensions" ? (
        <SectionReveal className="section size-showcase">
          <div className="shell">
            <div className="size-showcase-copy">
              <h2 className="size-showcase-heading">{f.dimHeading || "Ten centimetres of cookie"}</h2>
              <p className="size-showcase-body">{f.dimBody || "Thick, soft and made by hand. About 150 g each."}</p>
              <ul className="size-showcase-list">
                <li><span>Wide</span><b>{f.dimWide || "10 cm"}</b></li>
                <li><span>Thick</span><b>{f.dimThick || "2 cm"}</b></li>
                <li><span>Weight</span><b>{f.dimWeight || "150 g"}</b></li>
              </ul>
            </div>
            <div className="size-showcase-stage">
              <div className="size-showcase-side">
                <img src="/signature-hero/side-v2.png" alt="" />
                <div className="size-showcase-height">
                  <svg className="sa-line" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true"><path d="M5.2 1C4 25 6.3 50 4.8 75C4.5 85 5.4 92 5 99" vectorEffect="non-scaling-stroke" /></svg>
                  <svg className="sa-head sa-head-a" viewBox="0 0 16 12" aria-hidden="true"><path d="M2 10C5 7.4 7 4.6 8 2C9.2 5 11 8.2 14.2 10.2" /></svg>
                  <svg className="sa-head sa-head-b" viewBox="0 0 16 12" aria-hidden="true"><path d="M2 10C5 7.4 7 4.6 8 2C9.2 5 11 8.2 14.2 10.2" /></svg>
                </div>
                <span className="size-showcase-height-label">{f.dimThick || "2 cm"}</span>
                <div className="size-showcase-weight" aria-hidden="true"><svg viewBox="0 0 120 110">
                  <g stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M28 27C25 56 40 83 62 92" vectorEffect="non-scaling-stroke" />
                  </g>
                </svg>
                <svg className="sa-head sa-head-weight" viewBox="0 0 16 12" aria-hidden="true"><path d="M2 10C5 7.4 7 4.6 8 2C9.2 5 11 8.2 14.2 10.2" /></svg>
                <span>{f.dimWeight || "150 g"}</span>
                </div>
              </div>
              <div className="size-showcase-width">
                <svg className="sa-line" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M1 5.3C25 3.8 45 6.4 62 4.9C80 3.6 92 5.8 99 5" vectorEffect="non-scaling-stroke" /></svg>
                <svg className="sa-head sa-head-a" viewBox="0 0 16 12" aria-hidden="true"><path d="M2 10C5 7.4 7 4.6 8 2C9.2 5 11 8.2 14.2 10.2" /></svg>
                <svg className="sa-head sa-head-b" viewBox="0 0 16 12" aria-hidden="true"><path d="M2 10C5 7.4 7 4.6 8 2C9.2 5 11 8.2 14.2 10.2" /></svg>
                <span>{f.dimWide || "10 cm"}</span>
              </div>
            </div>
          </div>
        </SectionReveal>
      ) : (
        <SectionReveal className="section how-it-works">
          <div className="shell">
            <div className="split-heading">
              <div><h2>{f.howTitle || "How it works"}</h2></div>
            </div>
            <div className="steps">
              <div className="step">
                <h3>{f.stepOneTitle || "Choose your box"}</h3>
                <p>{f.stepOneBody || "Pick a curated collection in a box of four, six or twelve."}</p>
              </div>
              <div className="step">
                <h3>{f.stepTwoTitle || "Select pickup"}</h3>
                <p>{f.stepTwoBody || "Choose an available pickup window in Ivanhoe, Victoria."}</p>
              </div>
              <div className="step">
                <h3>{f.stepThreeTitle || "Pay securely"}</h3>
                <p>{f.stepThreeBody || "Complete payment and receive immediate confirmation."}</p>
              </div>
            </div>
            <div className="how-it-works-cta">
              <Link className="btn btn-dark btn-arrow" href="/crumbs">
                Order now
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                  <path d="m7 4.5 5.5 5.5L7 15.5" />
                </svg>
              </Link>
            </div>
          </div>
        </SectionReveal>
      )}

      <SectionReveal className="section section-warm cookie-catalog home-product-catalog" itemSelector=".product-card">
        <div className="shell">
          <div className="split-heading">
            <div><h2>{catalogHeading || <>Crumbs for<br />every craving</>}</h2></div>
          </div>
          {featured && promo && (
            <div className="home-promo-banner">
              <PromoBanner promo={promo} product={featured} />
            </div>
          )}
          <div className={`product-grid product-grid-${Math.min(4, Math.max(products.length, 1) + 1)}`}>
            {products.length === 0 && !featured && <ComingSoonCard />}
            {products.filter((product) => !product.soldOut).map(renderProduct)}
            <GiftCardTile image={giftImage} />
            {products.filter((product) => product.soldOut).map(renderProduct)}
          </div>
        </div>
      </SectionReveal>
      {googleReviews && <ReviewSpotlight data={googleReviews} reviewUrl={REVIEW_URL} allUrl={ALL_REVIEWS_URL} />}
      <SectionReveal className="section newsletter-section" id="newsletter">
        <div className="shell">
          <NewsletterSignup
            heading={f.newsletterHeading || "Join the Club"}
            body={f.newsletterBody || "New boxes, seasonal flavours and the odd treat, straight to your inbox."}
            wordTwo={f.newsletterWordTwo || "New boxes"}
            wordThree={f.newsletterWordThree || "Seasonal flavours"}
            wordFour={f.newsletterWordFour || "Early access"}
            button={f.newsletterButton || "Subscribe"}
            note={f.newsletterNote ?? "No spam. Unsubscribe any time."}
            doneTitle={f.newsletterDoneTitle || "Almost there"}
            doneBody={f.newsletterDoneBody || "Check your inbox and confirm your email to join."}
          />
        </div>
      </SectionReveal>
    </>
  );
}
