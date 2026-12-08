"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { GTM_CONTAINER_ID } from "@/lib/analytics/gtm";
import {
  CONSENT_CHANGE_EVENT,
  hasAnalyticsConsent,
} from "@/lib/analytics/consent";

/**
 * Loads Google Tag Manager ONLY after the visitor accepts cookies ("לאשר הכול").
 * No GTM / analytics / Ads cookie is injected on "הכרחי בלבד" or before a choice
 * is made — opt-in / blocking consent. Loads immediately (no reload) when the
 * banner dispatches the consent-change event, and on mount for returning visitors
 * who accepted earlier, or when consent was accepted in another tab.
 */
export function GoogleTagManager() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const enableIfConsented = () => {
      if (hasAnalyticsConsent()) setEnabled(true);
    };
    enableIfConsented();
    window.addEventListener(CONSENT_CHANGE_EVENT, enableIfConsented);
    window.addEventListener("storage", enableIfConsented); // accepted in another tab
    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, enableIfConsented);
      window.removeEventListener("storage", enableIfConsented);
    };
  }, []);

  if (!enabled) return null;

  return (
    <Script id="gtm-loader" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_CONTAINER_ID}');`}
    </Script>
  );
}
