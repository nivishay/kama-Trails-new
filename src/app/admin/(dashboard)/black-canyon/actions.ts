"use server";

import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  parseAttendanceForm,
  parseCancelForm,
  parseConfirmForm,
  parseDateField,
  validIsoDate,
  parseEditBookingForm,
  parseNewBookingForm,
  parseReservationForm,
} from "@/lib/admin/black-canyon/form-parsing";
import {
  addReservation,
  cancelByAuthority,
  confirmReservation,
  createBooking,
  fullCancel,
  partialCancel,
  recordAttendance,
  updateBooking,
} from "@/lib/admin/black-canyon/operations";
import { fetchBooking } from "@/lib/admin/black-canyon/queries";
import { participantsCount } from "@/lib/admin/black-canyon/day-view";
import {
  MISSING_RECORD_ERROR,
  attempt,
  failed,
  type BlackCanyonFormState,
} from "./action-helpers";
import {
  NOT_ALLOWED_MESSAGE,
  adminClientOrNull,
  runAsAdmin,
  saveAndRedirect,
} from "./admin-client";
import { BLACK_CANYON_ROOT, dayPath, newReservationPath } from "./paths";
import { redirectWithNotice } from "./flash-redirect";

// Server actions for the Black Canyon write screens. Each one: parse the form (friendly Hebrew
// errors) → call one RPC (the database enforces the rules and writes the audit trail) → redirect
// with a confirmation notice. A failure returns { error } for the form to show; it never throws
// raw database text at the admin.

export type { BlackCanyonFormState } from "./action-helpers";

// --- Tour day / reservations ----------------------------------------------------------------

export async function goToNewReservationAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const date = parseDateField(formData);
  if (!date.ok) return failed(date.error);
  redirect(newReservationPath(date.value));
}

export async function addReservationAction(
  date: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!validIsoDate(date)) return failed(MISSING_RECORD_ERROR);
  const input = parseReservationForm(formData);
  if (!input.ok) return failed(input.error);

  return saveAndRedirect(
    (client) => addReservation(client, date, input.value),
    dayPath(date),
    "התיאום נוסף",
  );
}

export async function confirmReservationAction(
  date: string,
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!validIsoDate(date) || !isUuidLike(reservationId)) {
    return failed(MISSING_RECORD_ERROR);
  }
  const seatsApproved = parseConfirmForm(formData);
  if (!seatsApproved.ok) return failed(seatsApproved.error);

  return saveAndRedirect(
    (client) => confirmReservation(client, reservationId, seatsApproved.value),
    dayPath(date),
    "האישור נרשם",
  );
}

export async function cancelByAuthorityAction(
  date: string,
  reservationId: string,
): Promise<BlackCanyonFormState> {
  if (!validIsoDate(date) || !isUuidLike(reservationId)) {
    return failed(MISSING_RECORD_ERROR);
  }

  return saveAndRedirect(
    (client) => cancelByAuthority(client, reservationId),
    dayPath(date),
    "נרשם ביטול על ידי הרשות",
  );
}

// --- Customer bookings ----------------------------------------------------------------------

export async function createBookingAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const input = parseNewBookingForm(formData);
  if (!input.ok) return failed(input.error);
  const { participants, contactName, day } = input.value;

  return saveAndRedirect(
    (client) => createBooking(client, input.value),
    dayPath(day),
    `ההזמנה של ${contactName} נשמרה (${participantsCount(participants)})`,
  );
}

export async function updateBookingAction(
  bookingId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(bookingId)) return failed(MISSING_RECORD_ERROR);
  const changes = parseEditBookingForm(formData);
  if (!changes.ok) return failed(changes.error);

  return saveAndRedirect(
    (client) => updateBooking(client, bookingId, changes.value),
    dayPath(changes.value.day),
    "ההזמנה עודכנה",
  );
}

export async function cancelBookingAction(
  bookingId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(bookingId)) return failed(MISSING_RECORD_ERROR);

  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const booking = await fetchBooking(client, bookingId);
  if (!booking) return failed(MISSING_RECORD_ERROR);

  const decision = parseCancelForm(formData, booking.participants);
  if (!decision.ok) return failed(decision.error);

  const cancellation = decision.value;
  const error = await attempt(() =>
    cancellation.kind === "full"
      ? fullCancel(client, bookingId)
      : partialCancel(client, bookingId, cancellation.newParticipants),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  const outcome =
    cancellation.kind === "full"
      ? "ביטול מלא נרשם"
      : `ביטול חלקי ${booking.participants} ← ${cancellation.newParticipants}`;
  return redirectWithNotice(
    dayPath(booking.tour_date),
    `${booking.contact_name}: ${outcome}`,
  );
}

export async function recordAttendanceAction(
  bookingId: string,
  participants: number,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(bookingId)) return failed(MISSING_RECORD_ERROR);
  const input = parseAttendanceForm(formData, participants);
  if (!input.ok) return failed(input.error);

  const error = await runAsAdmin((client) =>
    recordAttendance(client, bookingId, input.value),
  );
  return error ? failed(error) : { message: "נשמר" };
}
