import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site-url";

// Crawler rules for the live site. Public marketing + catalogue pages are
// crawlable; admin, the checkout/payment flow, and API routes are not (no SEO
// value and they carry booking/PII context). The sitemap points crawlers at
// the canonical list of indexable URLs.
export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/checkout", "/api"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
