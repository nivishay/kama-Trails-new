import type { NextConfig } from "next";

// Host of the Supabase project this deployment targets (prod, preview, or local).
// Derived from the env so each environment allows images from its OWN storage
// bucket without hardcoding a host per project.
function supabaseImageHost(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

const supabaseHost = supabaseImageHost();

// SEO cutover (DECISIONS #3/#28): the old kamatrails.co.il URLs carry search
// equity. When we move to the live domain, every old URL must 301 to its new
// route so no link equity is lost. Keyed by the OLD path (from
// `meetings_docs/scrape_old.txt`); the value is the new App-Router route.
//
// Hebrew paths are matched in percent-encoded form because Next matches the
// `source` against the incoming request's already-encoded pathname — we encode
// each key below with `encodeURI` so the map stays readable. Trailing slashes:
// the old site served trailing-slash URLs; with `trailingSlash: false` (default)
// Next first strips the slash, so the slash-less source matches both forms.
const OLD_URL_REDIRECTS: Record<string, string> = {
  // Marketing / info pages.
  "/אודות": "/about",
  "/המלצות": "/testimonials",
  "/פארק-חבלים": "/rope-park",
  "/קורס-גולש-עצמאי": "/course",
  "/עמוד-מדיניות": "/privacy",
  // Upcoming-trips + the 3 region taxonomy pages all consolidate into the
  // single catalogue (no separate region views in the rebuild).
  "/comming-soon-trails": "/trails",
  "/trails-in-north": "/trails",
  "/trails-in-south": "/trails",
  "/trails-in-center": "/trails",
  // The 15 individual trail pages → their new ASCII `/trails/<slug>` routes.
  "/מצוק-דלתון": "/trails/mitzpe-dalton",
  "/מערת-קשת": "/trails/keshet-cave",
  "/סנפלינג-וטיפוס-במחצבות-קדומים": "/trails/kedumim-quarry",
  "/נחל-רחף": "/trails/nahal-rachaf",
  "/נחל-קומראן": "/trails/nahal-qumran",
  "/נחל-טור": "/trails/nahal-tur",
  "/סנפלינג-טיפוס-וויה-פרטה-ברכס-רמים": "/trails/via-ferrata-ramim",
  "/ויה-פרטה-רביד-שבילי-קמה": "/trails/via-ferrata-ravid",
  "/טיול-סנפלינג-רטוב-בנחל-גילבון-גלישת-צו": "/trails/nahal-gilbon",
  "/נחל-תמרים-סנפלינג-בדרום": "/trails/nahal-tmarim",
  "/מצוק-נחל-משאש": "/trails/mishash-cliff",
  "/סנפלינג-במצוק-גפת-בגלבוע": "/trails/gefet-cliff-gilboa",
  "/מצוק-שילת": "/trails/shilat-cliff",
  "/סנפלינג-במצוק-זנוח-טיפוס": "/trails/zanoah-cliff",
  "/טיול-סנפלינג-רטוב-בנקיק-השחור-זויתן-2": "/trails/nakik-shachor",
};

const nextConfig: NextConfig = {
  // Pin the workspace root to this repo (a stray lockfile exists in a parent dir).
  turbopack: { root: __dirname },
  // Don't let `next dev` append its agent-rules block to our CLAUDE.md.
  agentRules: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may frame ours and trick an admin or a customer into clicking (clickjacking).
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Booking links carry an access token in the URL: other sites only ever see our domain.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // The "טיולי סנפלינג" page duplicated the trails catalogue, so it was
      // removed; send its URL to the catalogue (permanent — no SEO equity lost).
      { source: "/rappelling", destination: "/trails", permanent: true },
      ...Object.entries(OLD_URL_REDIRECTS).map(([oldPath, destination]) => ({
        source: encodeURI(oldPath),
        destination,
        permanent: true,
      })),
    ];
  },
  images: {
    // Trail images live on base44 media (seed data) and Supabase Storage (admin uploads).
    // The Supabase host is env-driven so prod and the preview sandbox each serve from
    // their own bucket.
    remotePatterns: [
      { protocol: "https", hostname: "media.base44.com" },
      ...(supabaseHost
        ? [{ protocol: "https" as const, hostname: supabaseHost }]
        : []),
    ],
  },
};

export default nextConfig;
