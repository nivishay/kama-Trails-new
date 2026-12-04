import type { MetadataRoute } from "next";
import { getTrails } from "@/lib/catalog";
import { getSiteUrl } from "@/lib/site-url";

// Public, indexable marketing + legal routes (no admin/checkout/API — those are
// disallowed in robots.ts). Keep in sync with the public pages under src/app.
const STATIC_PATHS = [
  "/",
  "/trails",
  "/about",
  "/testimonials",
  "/rope-park",
  "/course",
  "/contact",
  "/privacy",
  "/accessibility",
  "/cancellation-policy",
] as const;

// Marketing/legal pages change rarely; the catalogue and trail pages change
// when trails/departures are edited. These are hints for crawlers, not guarantees.
const STATIC_CHANGE_FREQUENCY = "monthly" as const;
const TRAIL_CHANGE_FREQUENCY = "weekly" as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const lastModified = new Date();

  const staticEntries: MetadataRoute.Sitemap = STATIC_PATHS.map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified,
    changeFrequency: STATIC_CHANGE_FREQUENCY,
    priority: path === "/" ? 1 : 0.7,
  }));

  const trails = await getTrails();
  const trailEntries: MetadataRoute.Sitemap = trails.map((trail) => ({
    url: `${siteUrl}/trails/${trail.slug}`,
    lastModified,
    changeFrequency: TRAIL_CHANGE_FREQUENCY,
    priority: 0.8,
  }));

  return [...staticEntries, ...trailEntries];
}
