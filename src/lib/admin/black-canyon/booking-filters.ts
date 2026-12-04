import { SEAT_STATUS, type SeatStatus } from "./types";

// The bookings list and its CSV export read the same URL filters; parsing them in one place keeps
// the export identical to what the admin sees. Anything unrecognized is ignored, never trusted.

export interface BookingListFilters {
  search: string;
  seatStatus: SeatStatus | undefined;
  upcomingOnly: boolean;
}

const MAX_SEARCH_LENGTH = 100;

type SearchParams = Record<string, string | string[] | undefined>;

function singleValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function readBookingFilters(params: SearchParams): BookingListFilters {
  const status = singleValue(params.status);
  return {
    search: singleValue(params.q).trim().slice(0, MAX_SEARCH_LENGTH),
    seatStatus: Object.values(SEAT_STATUS).find((known) => known === status),
    upcomingOnly: singleValue(params.upcoming) === "1",
  };
}

/** The filters as a query string ("q=…&status=…"), empty when none are set. */
export function bookingFiltersQuery(filters: BookingListFilters): string {
  const query = new URLSearchParams();
  if (filters.search) query.set("q", filters.search);
  if (filters.seatStatus) query.set("status", filters.seatStatus);
  if (filters.upcomingOnly) query.set("upcoming", "1");
  return query.toString();
}
