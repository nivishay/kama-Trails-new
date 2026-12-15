import type { Metadata } from "next";
import { Heebo } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteChrome } from "@/components/layout/site-chrome";
import { GoogleTagManager } from "@/components/analytics/google-tag-manager";
import { JsonLd } from "@/components/seo/json-ld";
import {
  organizationJsonLd,
  webSiteJsonLd,
} from "@/lib/seo/structured-data";
import { getSiteUrl } from "@/lib/site-url";
import { Analytics } from "@vercel/analytics/next";

const heebo = Heebo({
  variable: "--font-heebo",
  subsets: ["hebrew", "latin"],
  display: "swap",
});

const SITE_DESCRIPTION =
  "שבילי קמה — טיולי סנפלינג, קניונינג ואתגר מודרכים ברחבי הארץ, למשפחות, זוגות, בתי ספר וארגונים.";

export const metadata: Metadata = {
  // Absolute base so per-page canonical + OG URLs resolve to the live origin
  // (https://kamatrails.co.il) instead of a relative path — required for SEO.
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "שבילי קמה - טיולי סנפלינג מודרכים לכל גיל",
    template: "%s | שבילי קמה",
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "he_IL",
    siteName: "שבילי קמה",
    title: "שבילי קמה - טיולי סנפלינג מודרכים לכל גיל",
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="he"
      dir="rtl"
      className={`${heebo.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <GoogleTagManager />
        <JsonLd data={[organizationJsonLd(), webSiteJsonLd()]} />
        <SiteChrome header={<SiteHeader />} footer={<SiteFooter />}>
          {children}
        </SiteChrome>
        <Analytics />
      </body>
    </html>
  );
}
