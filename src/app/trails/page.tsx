import type { Metadata } from "next";
import { getDeparturesForTrail, getTrails } from "@/lib/catalog";
import { nextUpcomingDeparture } from "@/lib/catalog/availability";
import type { DepartureAvailability, Trail } from "@/lib/catalog/types";
import { tripPhotosPublicUrl } from "@/lib/catalog/trail-image";
import { SITE_HERO_VIDEO, SITE_HERO_POSTER } from "@/lib/site";
import { PageHero } from "@/components/layout/page-hero";
import { CatalogGrid } from "@/components/catalog/catalog-grid";
import type {
  TrailCardItem,
  TrailCardTrail,
} from "@/components/catalog/trail-card";

// Catalog data changes rarely; serve statically and regenerate in the
// background (ISR) so visitors get a cached page instead of a fresh
// dynamic render + DB round-trips on every request. A short window keeps
// availability near-fresh; the booking flow re-checks the DB at reservation
// time, so a briefly stale card can never cause an overbooking. When booking
// ships, call `revalidatePath("/trails")` on booking events for instant
// freshness.
export const revalidate = 60;

export const metadata: Metadata = {
  title: "הטיולים שלנו",
  alternates: { canonical: "/trails" },
  description:
    "קטלוג מסלולי הסנפלינג של שבילי קמה — בחרו טיול, בדקו תאריכים זמינים והירשמו אונליין.",
};

/** Group departures by trail id for O(1) lookup when building cards. */
function groupByTrail(
  departures: DepartureAvailability[],
): Map<string, DepartureAvailability[]> {
  const byTrail = new Map<string, DepartureAvailability[]>();
  for (const departure of departures) {
    const list = byTrail.get(departure.trail_id) ?? [];
    list.push(departure);
    byTrail.set(departure.trail_id, list);
  }
  return byTrail;
}

/**
 * Only what a card shows. The grid is a client component, so everything passed to it is sent to
 * the browser inside the page, and the full trail carries long texts and a whole gallery.
 */
function toCardTrail(trail: Trail): TrailCardTrail {
  return {
    id: trail.id,
    slug: trail.slug,
    name: trail.name,
    region: trail.region,
    region_label: trail.region_label,
    difficulty: trail.difficulty,
    difficulty_label: trail.difficulty_label,
    price: trail.price,
    hero_image: trail.hero_image,
    gallery: trail.gallery.slice(0, 1), // the fallback photo
  };
}

export default async function TrailsPage() {
  const [trails, departures] = await Promise.all([
    getTrails(),
    getDeparturesForTrail(),
  ]);

  const byTrail = groupByTrail(departures);
  const items: TrailCardItem[] = trails.map((trail) => ({
    trail: toCardTrail(trail),
    nextDeparture: nextUpcomingDeparture(byTrail.get(trail.id) ?? []),
  }));

  return (
    <div>
      <PageHero
        eyebrow="קטלוג מסלולים"
        title="הטיולים שלנו"
        description="ניתן להצטרף לטיולים הפתוחים שלנו. היציאה לטיול מותנית במספר נרשמים; יש להירשם בעמוד הטיול ולהסדיר תשלום."
        videoSrc={tripPhotosPublicUrl(SITE_HERO_VIDEO)}
        posterSrc={tripPhotosPublicUrl(SITE_HERO_POSTER)}
      />
      <div className="mx-auto max-w-6xl px-4 py-14">
        <CatalogGrid items={items} />
      </div>
    </div>
  );
}
