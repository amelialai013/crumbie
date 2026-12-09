import RevealImage from "@/components/reveal-image";

import signatureSide from "@/assets/cookies/choc-chip-cookie/catalog-normalized.png";
import biscoffSide from "@/assets/cookies/biscoff-white-chocolate-cookie/catalog-normalized.png";

export default function ProductCookieImage({
  alt,
  eager = false,
  image,
  name,
  photo = false,
  variant,
}: {
  alt?: string;
  eager?: boolean;
  image?: string;
  name: string;
  photo?: boolean;
  variant: "signature" | "biscoff";
}) {
  return (
    <RevealImage
      src={image || (variant === "biscoff" ? biscoffSide : signatureSide)}
      alt={alt ?? `${name} cookie`}
      className={`product-cookie-image product-cookie-image-${variant}${photo ? " product-cookie-image-photo" : image ? " product-cookie-image-generated" : ""}${!photo && image?.match(/\.png(?:$|\?)/i) ? " product-cookie-image-transparent" : ""}${!photo && image?.match(/\.jpe?g(?:$|\?)/i) ? " product-cookie-image-legacy-jpeg" : ""}`}
      fill
      loading={eager ? "eager" : undefined}
      unoptimized={Boolean(image)}
      sizes="(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 33vw"
    />
  );
}
