/**
 * schema.org JSON-LD builders shared by React pages (<SEO jsonLd={...} />) and the
 * build-time prerender (scripts/prerender-seo.ts). Relative imports only.
 */
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION, SUPPORT_EMAIL, absoluteUrl } from "../site";

type Json = Record<string, unknown>;

export const LOGO_URL = `${SITE_URL}/logo.png`;
export const SAME_AS = ["https://www.linkedin.com/company/clinicalhours", "https://www.instagram.com/clinicalhours"];

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export function organizationJsonLd(): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: { "@type": "ImageObject", url: LOGO_URL, width: 256, height: 256 },
    email: SUPPORT_EMAIL,
    description: SITE_DESCRIPTION,
    sameAs: SAME_AS,
  };
}

export function websiteJsonLd(): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    publisher: { "@id": ORG_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/opportunities?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbJsonLd(crumbs: Crumb[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.path),
    })),
  };
}

export interface Faq {
  q: string;
  a: string;
}

export function faqJsonLd(faqs: Faq[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function itemListJsonLd(items: Array<{ name: string; path: string }>, name?: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    ...(name ? { name } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      url: absoluteUrl(it.path),
    })),
  };
}

export function collectionPageJsonLd(opts: { name: string; description: string; path: string }): Json {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.path),
    isPartOf: { "@id": WEBSITE_ID },
    publisher: { "@id": ORG_ID },
  };
}

export function articleJsonLd(opts: {
  title: string;
  description: string;
  path: string;
  updated: string;
  published?: string;
}): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: opts.title,
    description: opts.description,
    mainEntityOfPage: absoluteUrl(opts.path),
    url: absoluteUrl(opts.path),
    datePublished: opts.published ?? opts.updated,
    dateModified: opts.updated,
    image: `${SITE_URL}/og-image.png`,
    author: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: { "@type": "ImageObject", url: LOGO_URL },
    },
  };
}

export function datasetJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  dateModified: string;
  variables?: string[];
}): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.path),
    dateModified: opts.dateModified,
    isAccessibleForFree: true,
    creator: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
    spatialCoverage: { "@type": "Place", name: "United States" },
    ...(opts.variables ? { variableMeasured: opts.variables } : {}),
    license: `${SITE_URL}/terms`,
  };
}

export function softwareAppJsonLd(opts: { name: string; description: string; path: string }): Json {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.path),
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": ORG_ID },
  };
}

/* ── Opportunity (Hospital / MedicalClinic / …) ───────────────────── */

export const OPPORTUNITY_TYPE_LABEL: Record<string, string> = {
  hospital: "Hospital",
  clinic: "Clinic",
  hospice: "Hospice",
  emt: "EMT program",
  volunteer: "Volunteer program",
};

export const OPPORTUNITY_TYPE_PLURAL: Record<string, string> = {
  hospital: "hospitals",
  clinic: "clinics",
  hospice: "hospices",
  emt: "EMT programs",
  volunteer: "volunteer programs",
};

const SCHEMA_TYPE: Record<string, string> = {
  hospital: "Hospital",
  clinic: "MedicalClinic",
  hospice: "MedicalOrganization",
  emt: "EducationalOrganization",
  volunteer: "Organization",
};

export interface OpportunityLdInput {
  name: string;
  slug: string;
  type: string;
  description?: string | null;
  city?: string | null;
  stateAbbr?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  website?: string | null;
  phone?: string | null;
  reviewCount?: number;
  ratingAvg?: number | null;
}

export function opportunityJsonLd(o: OpportunityLdInput): Json {
  const url = absoluteUrl(`/opportunities/${o.slug}`);
  const ld: Json = {
    "@context": "https://schema.org",
    "@type": SCHEMA_TYPE[o.type] ?? "MedicalOrganization",
    "@id": `${url}#place`,
    name: o.name,
    url,
  };
  if (o.description) ld.description = o.description;
  if (o.city || o.stateAbbr || o.address) {
    ld.address = {
      "@type": "PostalAddress",
      ...(o.address ? { streetAddress: o.address } : {}),
      ...(o.city ? { addressLocality: o.city } : {}),
      ...(o.stateAbbr ? { addressRegion: o.stateAbbr } : {}),
      addressCountry: "US",
    };
  }
  if (typeof o.latitude === "number" && typeof o.longitude === "number") {
    ld.geo = { "@type": "GeoCoordinates", latitude: o.latitude, longitude: o.longitude };
  }
  if (o.website && /^https?:\/\//i.test(o.website)) ld.sameAs = [o.website];
  if (o.phone) ld.telephone = o.phone;
  if (o.reviewCount && o.reviewCount > 0 && o.ratingAvg) {
    ld.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Math.round(o.ratingAvg * 10) / 10,
      reviewCount: o.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return ld;
}
