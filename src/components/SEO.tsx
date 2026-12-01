import { Helmet } from "react-helmet-async";
import { DEFAULT_OG_IMAGE, SITE_NAME, absoluteUrl } from "@/lib/site";

export interface SEOProps {
  /** Page title without the brand suffix. Omit on the home page to use `SITE_NAME` alone. */
  title?: string;
  description?: string;
  /** Canonical path, e.g. "/opportunities". Query strings are stripped. */
  path?: string;
  /** Absolute or root-relative image for og:image / twitter:image. */
  image?: string;
  /** JSON-LD objects; each is rendered in its own <script type="application/ld+json">. */
  jsonLd?: Array<Record<string, unknown>>;
  /** true: robots noindex,nofollow (auth, dashboards, tools behind login). "follow": noindex,follow (thin public pages). */
  noindex?: boolean | "follow";
  /** og:type (default "website"; use "article" for guides). */
  type?: "website" | "article" | "profile";
  /** Set to false to keep the title exactly as given (no " | ClinicalHours"). */
  brandSuffix?: boolean;
}

/**
 * Per-page head tags. One <SEO> per route; later instances override earlier ones.
 *
 * <SEO title="Clinical volunteering in Texas" description="..." path="/clinical-volunteering/texas" />
 */
export function SEO({
  title,
  description,
  path,
  image,
  jsonLd,
  noindex,
  type = "website",
  brandSuffix = true,
}: SEOProps) {
  const fullTitle = title ? (brandSuffix ? `${title} | ${SITE_NAME}` : title) : SITE_NAME;
  const canonical = path !== undefined ? absoluteUrl(path) : undefined;
  const img = image ? absoluteUrl(image) : DEFAULT_OG_IMAGE;

  return (
    <Helmet prioritizeSeoTags>
      <title>{fullTitle}</title>
      {description && <meta name="description" content={description} />}
      {canonical && <link rel="canonical" href={canonical} />}
      <meta
        name="robots"
        content={noindex === "follow" ? "noindex, follow" : noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large"}
      />

      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      {description && <meta property="og:description" content={description} />}
      {canonical && <meta property="og:url" content={canonical} />}
      <meta property="og:image" content={img} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      {description && <meta name="twitter:description" content={description} />}
      <meta name="twitter:image" content={img} />

      {jsonLd?.map((obj, i) => (
        <script key={i} type="application/ld+json">
          {JSON.stringify(obj)}
        </script>
      ))}
    </Helmet>
  );
}

export default SEO;
