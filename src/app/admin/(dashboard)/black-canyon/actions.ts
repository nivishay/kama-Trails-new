"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/admin/black-canyon/errors";
import {
  parseAttendanceForm,
  parseCancelForm,
  parseConfirmForm,
  parseDateField,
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
import {
  BLACK_CANYON_ROOT,
  dayPath,
  newReservationPath,
  withNotice,
} from "./paths";

// Server actions for the Black Canyon write screens. Each one: parse the form (friendly Hebrew
// errors) → call one RPC (the database enforces the rules and writes the audit trail) → redirect
// with a confirmation notice. A failure returns { error } for the form to show; it never throws
// raw database text at the admin.

export type BlackCanyonFormState = { error?: string; saved?: boolean };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MISSING_RECORD_ERROR = "הרשומה לא נמצאה.";

function failed(error: string): BlackCanyonFormState {
  return { error };
}

/** Runs `operation`; null on success, or the Hebrew message to show. */
async function attempt(
  operation: () => Promise<unknown>,
): Promise<string | null> {
  try {
    await operation();
    return null;
  } catch (error) {
    return userMessage(error);
  }
}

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
  const input = parseReservationForm(formData);
  if (!input.ok) return failed(input.error);

  const client = await createSupabaseServerClient();
  const error = await attempt(() => addReservation(client, date, input.value));
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  redirect(withNotice(dayPath(date), "התיאום נוסף"));
}

export async function confirmReservationAction(
  date: string,
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!UUID_PATTERN.test(reservationId)) return failed(MISSING_RECORD_ERROR);
  const seatsApproved = parseConfirmForm(formData);
  if (!seatsApproved.ok) return failed(seatsApproved.error);

  const client = await createSupabaseServerClient();
  const error = await attempt(() =>
    confirmReservation(client, reservationId, seatsApproved.value),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  redirect(withNotice(dayPath(date), "האישור נרשם"));
}

export async function cancelByAuthorityAction(
  date: string,
  reservationId: string,
): Promise<BlackCanyonFormState> {
  if (!UUID_PATTERN.test(reservationId)) return failed(MISSING_RECORD_ERROR);

  const client = await createSupabaseServerClient();
  const error = await attempt(() => cancelByAuthority(client, reservationId));
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  redirect(withNotice(dayPath(date), "נרשם ביטול על ידי הרשות"));
}

// --- Customer bookings ----------------------------------------------------------------------

export async function createBookingAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const input = parseNewBookingForm(formData);
  if (!input.ok) return failed(input.error);

  const client = await createSupabaseServerClient();
  const error = await attempt(() => createBooking(client, input.value));
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  const { participants, contactName, day } = input.value;
  redirect(
    withNotice(
      dayPath(day),
      `ההזמנה נשמרה: ${participants} מקומות ל${contactName}`,
    ),
  );
}

export async function updateBookingAction(
  bookingId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!UUID_PATTERN.test(bookingId)) return failed(MISSING_RECORD_ERROR);
  const changes = parseEditBookingForm(formData);
  if (!changes.ok) return failed(changes.error);

  const client = await createSupabaseServerClient();
  const error = await attempt(() =>
    updateBooking(client, bookingId, changes.value),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  // The form always submits a day; fall back to the section home rather than a broken URL.
  const landing = changes.value.day
    ? dayPath(changes.value.day)
    : BLACK_CANYON_ROOT;
  redirect(withNotice(landing, "ההזמנה עודכנה"));
}

export async function cancelBookingAction(
  bookingId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!UUID_PATTERN.test(bookingId)) return failed(MISSING_RECORD_ERROR);

  const client = await createSupabaseServerClient();
  const booking = await fetchBooking(client, bookingId);
  if (!booking) return failed(MISSING_RECORD_ERROR);

  const decision = parseCancelForm(formData, booking.participants);
  if (!decision.ok) return failed(decision.error);

  const isFull = decision.value.kind === "full";
  const error = await attempt(() =>
    decision.value.kind === "full"
      ? fullCancel(client, bookingId)
      : partialCancel(client, bookingId, decision.value.newParticipants),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  const notice = isFull
    ? `${booking.contact_name}: ביטול מלא נרשם`
    : `${booking.contact_name}: ביטול חלקי ${booking.participants} ← ${
        decision.value.kind === "partial" ? decision.value.newParticipants : ""
      }`;
  redirect(withNotice(dayPath(booking.tour_date), notice));
}

export async function recordAttendanceAction(
  bookingId: string,
  participants: number,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!UUID_PATTERN.test(bookingId)) return failed(MISSING_RECORD_ERROR);
  const input = parseAttendanceForm(formData, participants);
  if (!input.ok) return failed(input.error);

  const client = await createSupabaseServerClient();
  const error = await attempt(() =>
    recordAttendance(client, bookingId, input.value),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return { saved: true };
}
