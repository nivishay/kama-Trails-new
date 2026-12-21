/**
 * Google Tag Manager wiring. The container id is the SAME one the old WordPress
 * site ran (`GTM-N3C4822`), so when `kamatrails.co.il` cuts over to this app the
 * existing Google Ads conversion (`AW-10815899598`) and any tags inside the
 * container keep working — no new ad accounts, no lost attribution. Re-point the
 * conversion trigger inside GTM to the `booking_confirmed` dataLayer event below.
 */

export const GTM_CONTAINER_ID = "GTM-N3C4822";

type DataLayerEvent = Record<string, unknown>;

declare global {
  interface Window {
    dataLayer?: DataLayerEvent[];
  }
}

/** Push an event onto the GTM dataLayer. Inert until GTM loads (i.e. after consent). */
export function pushToDataLayer(event: DataLayerEvent): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push(event);
}

/**
 * The simple (valueless) micro-conversion events Stav's Google Ads account tracks
 * as GA4 key events — a phone-link tap, a WhatsApp-link tap, and a contact-form
 * submit. Each name is the `event` a GTM Custom-Event trigger listens for; the
 * trigger fires the matching GA4 event tag, which Ads imports as the conversion.
 * (The paid-booking conversion is richer — see `trackBookingConfirmed` below.)
 */
export type ConversionEventName =
  | "tel_click"
  | "whatsapp_click"
  | "lead_form_submit";

/** Fire a simple micro-conversion event. Callers must check consent first. */
export function pushConversionEvent(name: ConversionEventName): void {
  pushToDataLayer({ event: name });
}

export interface BookingConfirmedEvent {
  /** Stable id (the booking access token) so GTM/Ads de-duplicates the conversion. */
  transactionId: string;
  value: number;
  trailName?: string;
  participants?: number;
}

/** Fire the booking-confirmed conversion event (checkout success, DECISIONS #37). */
export function trackBookingConfirmed(booking: BookingConfirmedEvent): void {
  pushToDataLayer({
    event: "booking_confirmed",
    transaction_id: booking.transactionId,
    value: booking.value,
    currency: "ILS",
    trail_name: booking.trailName,
    participants: booking.participants,
  });
}
