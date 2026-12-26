"use server";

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
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { ils } from "@/lib/admin/black-canyon/money";
import {
  MISSING_RECORD_ERROR,
  failed,
  type BlackCanyonFormState,
} from "./action-helpers";
import { runAsAdmin, saveAndRedirect } from "./admin-client";
import { BLACK_CANYON_ROOT, debtsPath, reservationPath } from "./paths";
import { redirectWithError, redirectWithNotice } from "./flash-redirect";

// Server actions for the authority side: reservation detail (edit, changes) and the debts
// payment form. Same shape as actions.ts: parse → one RPC as a verified admin → redirect.

export async function updateReservationAction(
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(reservationId)) return failed(MISSING_RECORD_ERROR);
  const changes = parseReservationEditForm(formData);
  if (!changes.ok) return failed(changes.error);

  return saveAndRedirect(
    (client) => updateReservation(client, reservationId, changes.value),
    reservationPath(reservationId),
    "התיאום עודכן",
  );
}

export async function addChangeAction(
  reservationId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(reservationId)) return failed(MISSING_RECORD_ERROR);
  const change = parseChangeForm(formData);
  if (!change.ok) return failed(change.error);

  return saveAndRedirect(
    (client) => addChange(client, { reservationId, ...change.value }),
    reservationPath(reservationId),
    "השינוי נרשם",
  );
}

/** Approve or reject a requested change. A plain button form: failures come back as a banner. */
export async function decideChangeAction(
  reservationId: string,
  changeId: string,
  decision: "approved" | "rejected",
): Promise<void> {
  const destination = reservationPath(reservationId);
  if (!isUuidLike(reservationId) || !isUuidLike(changeId)) {
    return redirectWithError(BLACK_CANYON_ROOT, MISSING_RECORD_ERROR);
  }
  const error = await runAsAdmin((client) =>
    decideChange(client, changeId, decision),
  );
  if (error) return redirectWithError(destination, error);
  return redirectWithNotice(
    destination,
    decision === "approved" ? "השינוי אושר" : "השינוי נדחה",
  );
}

export async function recordPaymentAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const reservationId = text(formData, "reservation_id");
  if (!isUuidLike(reservationId)) return failed("יש לבחור תיאום.");
  const payment = parsePaymentForm(formData);
  if (!payment.ok) return failed(payment.error);

  const label = payment.value.kind === "refund" ? "זיכוי" : "תשלום";

  return saveAndRedirect(
    (client) =>
      recordAuthorityPayment(client, { reservationId, ...payment.value }),
    debtsPath(),
    `נרשם ${label}: ${ils(payment.value.amount)}`,
  );
}
