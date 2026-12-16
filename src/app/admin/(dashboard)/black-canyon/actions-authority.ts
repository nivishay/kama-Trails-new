"use server";

import { revalidatePath } from "next/cache";
import {
  parseChangeForm,
  parsePaymentForm,
  parseReservationEditForm,
} from "@/lib/admin/black-canyon/form-parsing-authority";
import { text } from "@/lib/admin/black-canyon/form-fields";
import {
  addChange,
  decideChange,
  recordAuthorityPayment,
  updateReservation,
} from "@/lib/admin/black-canyon/operations";
import { ils } from "@/lib/admin/black-canyon/money";
import {
  MISSING_RECORD_ERROR,
  attempt,
  failed,
  isUuid,
  type BlackCanyonFormState,
} from "./action-helpers";
import { NOT_ALLOWED_MESSAGE, adminClientOrNull } from "./admin-client";
import { BLACK_CANYON_ROOT, debtsPath, reservationPath } from "./paths";
import { redirectWithError, redirectWithNotice } from "./flash-redirect";

// Server actions for the authority side: reservation detail (edit, changes) and the debts
// payment form. Same shape as actions.ts: verified admin → parse → one RPC → redirect.

export async function updateReservationAction(
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuid(reservationId)) return failed(MISSING_RECORD_ERROR);
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const changes = parseReservationEditForm(formData);
  if (!changes.ok) return failed(changes.error);

  const error = await attempt(() =>
    updateReservation(client, reservationId, changes.value),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(reservationPath(reservationId), "התיאום עודכן");
}

export async function addChangeAction(
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuid(reservationId)) return failed(MISSING_RECORD_ERROR);
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const change = parseChangeForm(formData);
  if (!change.ok) return failed(change.error);

  const error = await attempt(() =>
    addChange(client, { reservationId, ...change.value }),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(reservationPath(reservationId), "השינוי נרשם");
}

/** Approve or reject a requested change. A plain button form: failures come back as a banner. */
export async function decideChangeAction(
  reservationId: string,
  changeId: string,
  decision: "approved" | "rejected",
): Promise<void> {
  const destination = reservationPath(reservationId);
  if (!isUuid(reservationId) || !isUuid(changeId)) {
    return redirectWithError(BLACK_CANYON_ROOT, MISSING_RECORD_ERROR);
  }
  const client = await adminClientOrNull();
  if (!client) return redirectWithError(destination, NOT_ALLOWED_MESSAGE);

  const error = await attempt(() => decideChange(client, changeId, decision));
  if (error) return redirectWithError(destination, error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(
    destination,
    decision === "approved" ? "השינוי אושר" : "השינוי נדחה",
  );
}

export async function recordPaymentAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);

  const reservationId = text(formData, "reservation_id");
  if (!isUuid(reservationId)) return failed("יש לבחור תיאום.");
  const payment = parsePaymentForm(formData);
  if (!payment.ok) return failed(payment.error);

  const error = await attempt(() =>
    recordAuthorityPayment(client, { reservationId, ...payment.value }),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  const label = payment.value.kind === "refund" ? "זיכוי" : "תשלום";
  return redirectWithNotice(
    debtsPath(),
    `נרשם ${label}: ${ils(payment.value.amount)}`,
  );
}
