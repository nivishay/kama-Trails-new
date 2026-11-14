import { TrailGallery } from "@/components/catalog/trail-gallery";

/**
 * A photo-gallery band for the marketing pages — the same large auto-advancing
 * carousel (with thumbnails + lightbox) used on the trail pages, so the site's
 * photography reads as one system. Takes raw `trip_photos` bucket refs.
 */
export function PhotoGallerySection({
  images,
  label = "שבילי קמה",
}: {
  images: string[];
  label?: string;
}) {
  return (
    <section className="border-b border-border last:border-0">
      <div className="mx-auto max-w-4xl px-4 py-12">
        <TrailGallery images={images} trailName={label} />
      </div>
    </section>
  );
}
