// Route builders for the Black Canyon section, so no page or action hand-writes a URL.

export const BLACK_CANYON_ROOT = "/admin/black-canyon";

export const NEW_TOUR_DAY_PATH = `${BLACK_CANYON_ROOT}/day/new`;

/** The month calendar; the current month when no month is given. */
export function calendarPath(target?: { year: number; month: number }): string {
  const root = `${BLACK_CANYON_ROOT}/calendar`;
  return target ? `${root}/${target.year}/${target.month}` : root;
}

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

/** The debts screen; with a reservation id, its payment form opens preselected on it. */
export function debtsPath(reservationId?: string): string {
  if (reservationId) {
    return `${BLACK_CANYON_ROOT}/debts?reservation=${encodeURIComponent(reservationId)}#payment`;
  }
  return `${BLACK_CANYON_ROOT}/debts`;
}

/** Emails from the INPA waiting for the admin's approval. */
export function inpaEmailsPath(): string {
  return `${BLACK_CANYON_ROOT}/inpa-emails`;
}

export function settingsPath(): string {
  return `${BLACK_CANYON_ROOT}/settings`;
}

export function exportBookingsPath(query: string): string {
  return `${BLACK_CANYON_ROOT}/export/bookings${query ? `?${query}` : ""}`;
}
