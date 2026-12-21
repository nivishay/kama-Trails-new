import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, Gauge, Package, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  getDeparturesForTrail,
  getTrailBySlug,
  getTrails,
} from "@/lib/catalog";
import { isPastDate } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { DIFFICULTY_DOT_CLASS } from "@/lib/catalog/difficulty";
import { trailImageUrl } from "@/lib/catalog/trail-image";
import { TrailQuickFacts } from "@/components/catalog/trail-quick-facts";
import { TrailGallery } from "@/components/catalog/trail-gallery";
import { DepartureList } from "@/components/catalog/departure-list";
import { JsonLd } from "@/components/seo/json-ld";
import {
  trailBreadcrumbJsonLd,
  trailJsonLd,
} from "@/lib/seo/structured-data";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// See /trails: ISR-cache the detail page instead of rendering dynamically per
// request. Availability shown here re-checks the DB at booking time, so a
// briefly stale departure list is display-only, never an overbooking risk.
export const revalidate = 60;

/** Prerender every trail's detail page at build time so no visitor pays a
 * cold dynamic render; new slugs added later render on first request, then
 * cache per `revalidate`. */
export async function generateStaticParams() {
  const trails = await getTrails();
  return trails.map((trail) => ({ slug: trail.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/trails/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrailBySlug(slug);
  if (!trail) {
    return { title: "טיול לא נמצא" };
  }
  return {
    title: trail.name,
    description: trail.excerpt ?? undefined,
    alternates: { canonical: `/trails/${trail.slug}` },
  };
}

/** The lead prose block (trail description); renders nothing when empty. */
function TrailLead({ title, body }: { title: string; body: string | null }) {
  if (!body) {
    return null;
  }
  return (
    <section>
      <h2 className="mb-3 text-2xl font-bold text-ink">{title}</h2>
      <p className="text-lg leading-relaxed whitespace-pre-line text-ink/80">
        {body}
      </p>
    </section>
  );
}

/** Colour themes for the three trail info cards, so "equipment / difficulty /
 *  what's included" each read as a distinct, scannable block (Stav's request #12). */
const INFO_TONES = {
  gear: {
    Icon: Package,
    card: "border-sky-200 bg-sky-50",
    chip: "bg-sky-100 text-sky-700",
    title: "text-sky-900",
  },
  audience: {
    Icon: Gauge,
    card: "border-amber-200 bg-amber-50",
    chip: "bg-amber-100 text-amber-700",
    title: "text-amber-900",
  },
  included: {
    Icon: Wallet,
    card: "border-emerald-200 bg-emerald-50",
    chip: "bg-emerald-100 text-emerald-700",
    title: "text-emerald-900",
  },
} satisfies Record<
  string,
  { Icon: LucideIcon; card: string; chip: string; title: string }
>;

/** A colour-themed info card for the shorter detail sections, laid out in a grid
 *  so they fill the content width instead of stacking into a sparse tall column. */
function TrailInfoCard({
  title,
  body,
  tone,
}: {
  title: string;
  body: string | null;
  tone: keyof typeof INFO_TONES;
}) {
  if (!body) {
    return null;
  }
  const { Icon, card, chip, title: titleClass } = INFO_TONES[tone];
  return (
    <section className={cn("rounded-xl border p-5", card)}>
      <div className="mb-3 flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            chip,
          )}
        >
          <Icon className="size-5" />
        </span>
        <h2 className={cn("text-lg font-bold", titleClass)}>{title}</h2>
      </div>
      <p className="leading-relaxed whitespace-pre-line text-ink/70">{body}</p>
    </section>
  );
}

export default async function TrailDetailPage({
  params,
}: PageProps<"/trails/[slug]">) {
  const { slug } = await params;
  const trail = await getTrailBySlug(slug);
  if (!trail) {
    notFound();
  }

  const departures = (await getDeparturesForTrail(trail.id)).filter(
    (departure) => !isPastDate(departure.date),
  );

  // Fall back to the first gallery photo when a trail has no dedicated hero
  // image, so the header is a real photo instead of an empty gradient.
  const firstGalleryImage = trail.gallery[0] ?? null;
  const heroUrl =
    trailImageUrl(trail.hero_image) ??
    (firstGalleryImage ? trailImageUrl(firstGalleryImage) : null);
  const hasDetails = Boolean(trail.gear || trail.audience || trail.included);

  return (
    <div>
      <JsonLd
        data={[trailJsonLd(trail, heroUrl), trailBreadcrumbJsonLd(trail)]}
      />
      <section className="relative flex min-h-[400px] items-end overflow-hidden text-ink-foreground sm:min-h-[460px]">
        {heroUrl && (
          <Image
            src={heroUrl}
            alt={trail.name}
            fill
            sizes="100vw"
            className="z-0 object-cover"
            priority
          />
        )}
        <div className="absolute inset-0 z-10 bg-gradient-to-t from-ink/90 via-ink/50 to-ink/20" />
        <div className="relative z-20 mx-auto w-full max-w-6xl px-4 pb-10 text-right">
          <Link
            href="/trails"
            className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink-foreground"
          >
            <ChevronLeft className="size-4" />
            חזרה לכל הטיולים
          </Link>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            {trail.region_label && <span>{trail.region_label}</span>}
            {trail.difficulty && trail.difficulty_label && (
              <>
                <span aria-hidden>·</span>
                <span className="flex items-center gap-1.5">
                  {trail.difficulty_label}
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      DIFFICULTY_DOT_CLASS[trail.difficulty],
                    )}
                  />
                </span>
              </>
            )}
          </div>
          <h1 className="text-3xl font-bold break-words sm:text-5xl">
            {trail.name}
          </h1>
          {trail.excerpt && (
            <p className="mt-3 max-w-2xl text-base text-ink-foreground/90 sm:text-lg">
              {trail.excerpt}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button asChild variant="primary" size="lg">
              <Link href="#dates">
                לתאריכים זמינים
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
            <span className="text-sm text-ink-muted">
              החל מ־{formatPrice(trail.price)} לאדם
            </span>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-muted/40">
        <div className="mx-auto max-w-6xl px-4 py-6">
          <TrailQuickFacts trail={trail} />
        </div>
      </section>

      {/* `minmax(0,1fr)` (not the default `auto` track) and `min-w-0` stop wide
          content — e.g. the gallery's scrolling thumbnail strip — from stretching
          the column past the screen on phones, which made the whole page scroll
          sideways and cut off the text on the right. */}
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-12 lg:grid-cols-3">
        <div className="min-w-0 space-y-10 lg:col-span-2">
          <TrailLead title="על המסלול" body={trail.description ?? trail.excerpt} />
          <TrailGallery images={trail.gallery} trailName={trail.name} />
          {hasDetails && (
            <div className="grid gap-6 sm:grid-cols-2">
              <TrailInfoCard title="ציוד נדרש" body={trail.gear} tone="gear" />
              <TrailInfoCard
                title="רמת קושי ולמי מתאים"
                body={trail.audience}
                tone="audience"
              />
              <TrailInfoCard
                title="מה כלול במחיר"
                body={trail.included}
                tone="included"
              />
            </div>
          )}
        </div>

        <aside
          id="dates"
          className="min-w-0 scroll-mt-24 space-y-4 lg:sticky lg:top-20 lg:self-start"
        >
          <DepartureList departures={departures} />
          {/* Private-trip path on every trail page (#1): even with no open public
              dates, visitors can request this exact trail as a private group. */}
          <div className="rounded-xl border border-border bg-muted/40 p-5 text-center">
            <p className="mb-1 font-semibold text-ink">רוצים את הטיול הזה בתאריך משלכם?</p>
            <p className="mb-4 text-sm text-muted-foreground">
              אפשר להזמין את המסלול כטיול פרטי לקבוצה, גם ללא תאריך הרשמה פתוח.
            </p>
            <Button asChild variant="outline" size="md" className="w-full">
              <Link href="/contact">להזמנת טיול פרטי</Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
