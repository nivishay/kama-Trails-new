import type { Metadata } from "next";
import { Mail, MapPin, Phone } from "lucide-react";
import { PageHero } from "@/components/layout/page-hero";
import { PhotoGallerySection } from "@/components/content/photo-gallery-section";
import { SocialLinks } from "@/components/layout/social-links";
import { ConversionLink } from "@/components/analytics/conversion-link";
import { tripPhotosPublicUrl } from "@/lib/catalog/trail-image";
import { CONTACT_HERO, TESTIMONIALS_PHOTOS } from "@/lib/content/photos";
import { CONTACT } from "@/lib/site";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = {
  title: "צור קשר",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div>
      <PageHero
        eyebrow="נשמח לשמוע מכם"
        title="צור קשר"
        description="לכל שאלה על טיול, קבוצה או תאריך — דברו איתנו."
        backgroundImage={tripPhotosPublicUrl(CONTACT_HERO)}
      />
      <div className="mx-auto max-w-3xl px-4 py-16">
        <ul className="space-y-4 text-ink">
          <li className="flex items-center gap-3">
            <Phone className="size-5 text-primary" />
            <ConversionLink
              event="tel_click"
              href={CONTACT.phoneHref}
              className="hover:text-primary"
            >
              {CONTACT.phone}
            </ConversionLink>
          </li>
          <li className="flex items-center gap-3">
            <Mail className="size-5 text-primary" />
            <a href={`mailto:${CONTACT.email}`} className="hover:text-primary">
              {CONTACT.email}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <MapPin className="size-5 text-primary" />
            <span>{CONTACT.address}</span>
          </li>
        </ul>
        <SocialLinks className="mt-6 text-ink" />
        <div className="mt-10 border-t border-border pt-10">
          <h2 className="mb-4 text-xl font-semibold text-ink">
            השאירו פרטים ונחזור אליכם
          </h2>
          <ContactForm />
        </div>
      </div>
      <PhotoGallerySection images={TESTIMONIALS_PHOTOS} />
    </div>
  );
}
