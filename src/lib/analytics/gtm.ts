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
