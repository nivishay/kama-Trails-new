/**
 * JSON-LD structured data (schema.org). The old WordPress site emitted Yoast
 * schema on every page; the rebuild had none, so this restores — and improves on
 * — that for SEO (richer entity data + per-trail price). Rendered server-side via
 * the <JsonLd> component. All URLs are absolute (resolved from getSiteUrl()).
 */

import type { Trail } from "@/lib/catalog/types";
import { CONTACT, SITE_NAME } from "@/lib/site";
import { getSiteUrl } from "@/lib/site-url";

/** Sitewide company identity — feeds Google's knowledge graph / brand panel. */
export function organizationJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: base,
    email: CONTACT.email,
    telephone: CONTACT.phoneHref.replace("tel:", ""),
    address: {
      "@type": "PostalAddress",
      streetAddress: CONTACT.address,
      addressCountry: "IL",
    },
    sameAs: [CONTACT.instagram, CONTACT.facebook],
  };
}

/** The site entity (name + canonical origin + language). */
export function webSiteJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: base,
    inLanguage: "he-IL",
  };
}

/**
 * A single trail as a bookable Product with a starting-price Offer, so Google can
 * surface the "החל מ־X₪" price. (Modelled as Product rather than TouristTrip
 * because Product+Offer is what earns the price rich result; swap if an SEO review
 * prefers TouristTrip/Event per dated departure.)
 */
export function trailJsonLd(trail: Trail, heroImageUrl: string | null) {
  const base = getSiteUrl();
  const url = `${base}/trails/${trail.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: trail.name,
    description: trail.excerpt ?? trail.description ?? undefined,
    image: heroImageUrl ?? undefined,
    brand: { "@type": "Brand", name: SITE_NAME },
    url,
    offers: {
      "@type": "Offer",
      price: trail.price,
      priceCurrency: "ILS",
      availability: "https://schema.org/InStock",
      url,
    },
  };
}

/** Breadcrumb trail (בית › הטיולים שלנו › <trail>) for the detail page. */
export function trailBreadcrumbJsonLd(trail: Trail) {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "בית", item: base },
      { "@type": "ListItem", position: 2, name: "הטיולים שלנו", item: `${base}/trails` },
      {
        "@type": "ListItem",
        position: 3,
        name: trail.name,
        item: `${base}/trails/${trail.slug}`,
      },
    ],
  };
}
