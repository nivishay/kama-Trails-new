"use client";

import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { hasAnalyticsConsent } from "@/lib/analytics/consent";
import { pushConversionEvent, type ConversionEventName } from "@/lib/analytics/gtm";

type ConversionLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  /** The GTM dataLayer event to fire when this link is clicked. */
  event: ConversionEventName;
  children: ReactNode;
};

/**
 * An anchor that pushes a micro-conversion event (phone / WhatsApp tap) to the
 * GTM dataLayer on click — but only after the visitor accepted marketing cookies,
 * matching the consent gate on the booking conversion. A client island so a
 * server component (footer, contact page) can drop it in without turning client.
 */
export function ConversionLink({
  event,
  children,
  onClick,
  ...anchorProps
}: ConversionLinkProps) {
  const handleClick = (nativeEvent: MouseEvent<HTMLAnchorElement>) => {
    if (hasAnalyticsConsent()) pushConversionEvent(event);
    onClick?.(nativeEvent);
  };

  return (
    <a {...anchorProps} onClick={handleClick}>
      {children}
    </a>
  );
}
