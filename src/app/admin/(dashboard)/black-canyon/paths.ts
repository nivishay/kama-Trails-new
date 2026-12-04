// Route builders for the Black Canyon section, so no page or action hand-writes a URL.

export const BLACK_CANYON_ROOT = "/admin/black-canyon";
const NOTICE_PARAM = "notice";
const ERROR_PARAM = "error";
const MAX_NOTICE_LENGTH = 200;

export function dayPath(date: string): string {
  return `${BLACK_CANYON_ROOT}/day/${date}`;
}

export function newReservationPath(date: string): string {
  return `${dayPath(date)}/reservations/new`;
}

export function confirmReservationPath(date: string, id: string): string {
  return `${dayPath(date)}/reservations/${id}/confirm`;
}

export function authorityCancelPath(date: string, id: string): string {
  return `${dayPath(date)}/reservations/${id}/cancel`;
}

export function bookingsPath(): string {
  return `${BLACK_CANYON_ROOT}/bookings`;
}

export function newBookingPath(date?: string): string {
  return date
    ? `${bookingsPath()}/new?date=${encodeURIComponent(date)}`
    : `${bookingsPath()}/new`;
}

export function editBookingPath(id: string): string {
  return `${bookingsPath()}/${id}/edit`;
}

export function cancelBookingPath(id: string): string {
  return `${bookingsPath()}/${id}/cancel`;
}

export function reservationPath(id: string): string {
  return `${BLACK_CANYON_ROOT}/reservations/${id}`;
}

export function debtsPath(): string {
  return `${BLACK_CANYON_ROOT}/debts`;
}

export function settingsPath(): string {
  return `${BLACK_CANYON_ROOT}/settings`;
}

export function exportBookingsPath(query: string): string {
  return `${BLACK_CANYON_ROOT}/export/bookings${query ? `?${query}` : ""}`;
}

/** `path` with a one-time confirmation message the next page shows as a banner. */
export function withNotice(path: string, message: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${NOTICE_PARAM}=${encodeURIComponent(message)}`;
}

/** The banner message from a page's search params, capped so a crafted link can't flood the page. */
export function readNotice(
  searchParams: Record<string, string | string[] | undefined>,
): string | null {
  const raw = searchParams[NOTICE_PARAM];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value ? value.slice(0, MAX_NOTICE_LENGTH) : null;
}

/** `path` with an error message the next page shows as a red banner (for actions with no form). */
export function withError(path: string, message: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${ERROR_PARAM}=${encodeURIComponent(message)}`;
}

export function readError(
  searchParams: Record<string, string | string[] | undefined>,
): string | null {
  const raw = searchParams[ERROR_PARAM];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value ? value.slice(0, MAX_NOTICE_LENGTH) : null;
}
