import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/layout/page-hero";
import { ContentSection } from "@/components/content/content-section";
import { PhotoGallerySection } from "@/components/content/photo-gallery-section";
import { PartnerLogosStrip } from "@/components/home/partner-logos-strip";
import { Button } from "@/components/ui/button";
import { tripPhotosPublicUrl } from "@/lib/catalog/trail-image";
import { getPartnerLogos } from "@/lib/content/partner-logos";
import { TESTIMONIALS_HERO, TESTIMONIALS_PHOTOS } from "@/lib/content/photos";

export const metadata: Metadata = {
  title: "המלצות",
  alternates: { canonical: "/testimonials" },
  description:
    "גאים לשרת את מאות לקוחותינו — טיולי סנפלינג, קניונינג ואתגר מודרכים לכל גיל.",
};

export default async function TestimonialsPage() {
  const partnerLogos = await getPartnerLogos();

  return (
    <div>
      <PageHero
        eyebrow="לקוחות ממליצים"
        title="המלצות"
        description="מה אומרים המשתתפים שיצאו איתנו לטיולי סנפלינג ואתגר."
        backgroundImage={tripPhotosPublicUrl(TESTIMONIALS_HERO)}
      />

      <ContentSection title="גאים לשרת את מאות לקוחותינו" centered>
        <p>
          לאורך השנים יצאנו לשטח עם משפחות, זוגות, בתי ספר, תנועות נוער וארגונים —
          וחזרנו עם חיוכים, אתגר וחוויה בלתי נשכחת. הנה חלק מהרגעים.
        </p>
      </ContentSection>

      <PhotoGallerySection images={TESTIMONIALS_PHOTOS} label="שבילי קמה" />

      <PartnerLogosStrip logos={partnerLogos} />

      <ContentSection centered>
        <div className="rounded-xl bg-muted/40 p-8">
          <h2 className="text-2xl font-bold text-ink">רוצים להיות הבאים בתור?</h2>
          <p className="mt-2 text-muted-foreground">
            הצטרפו לטיול פתוח או הזמינו טיול פרטי לקבוצה שלכם.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild variant="primary" size="lg">
              <Link href="/trails">לטיולים שלנו</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/contact">להזמנת טיול פרטי</Link>
            </Button>
          </div>
        </div>
      </ContentSection>
    </div>
  );
}
