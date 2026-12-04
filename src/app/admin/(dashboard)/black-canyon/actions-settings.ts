"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  parseBusinessRulesForm,
  parseReasonName,
} from "@/lib/admin/black-canyon/form-parsing-settings";
import { anonymizeOldBookings } from "@/lib/admin/black-canyon/operations";
import { fetchAbsenceReasons } from "@/lib/admin/black-canyon/queries";
import {
  addAbsenceReason,
  moveReason,
  nextReasonOrder,
  renameAbsenceReason,
  setAbsenceReasonActive,
  setAbsenceReasonOrder,
  updateBusinessRules,
} from "@/lib/admin/black-canyon/settings";
import {
  MISSING_RECORD_ERROR,
  attempt,
  failed,
  isUuid,
  type BlackCanyonFormState,
} from "./action-helpers";
import { NOT_ALLOWED_MESSAGE, adminClientOrNull } from "./admin-client";
import { BLACK_CANYON_ROOT, settingsPath } from "./paths";
import { redirectWithError, redirectWithNotice } from "./flash-redirect";

// Server actions for the settings screen. Business rules drive the deadline flags and default
// prices, so every save goes through the verified-admin check and the parsers' bounds.

export async function updateBusinessRulesAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const rules = parseBusinessRulesForm(formData);
  if (!rules.ok) return failed(rules.error);

  const error = await attempt(() => updateBusinessRules(client, rules.value));
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(settingsPath(), "ההגדרות נשמרו");
}

export async function addAbsenceReasonAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const name = parseReasonName(formData);
  if (!name.ok) return failed(name.error);

  const error = await attempt(async () =>
    addAbsenceReason(
      client,
      name.value,
      nextReasonOrder(await fetchAbsenceReasons(client)),
    ),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(settingsPath(), "הסיבה נוספה");
}

export async function renameAbsenceReasonAction(
  reasonId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuid(reasonId)) return failed(MISSING_RECORD_ERROR);
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);
  const name = parseReasonName(formData);
  if (!name.ok) return failed(name.error);

  const error = await attempt(() =>
    renameAbsenceReason(client, reasonId, name.value),
  );
  if (error) return failed(error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(settingsPath(), "השם עודכן");
}

/** Hide or show a reason (never deletes: old bookings keep the reason they were given). */
export async function setReasonActiveAction(
  reasonId: string,
  isActive: boolean,
): Promise<void> {
  if (!isUuid(reasonId))
    return redirectWithError(settingsPath(), MISSING_RECORD_ERROR);
  const client = await adminClientOrNull();
  if (!client) return redirectWithError(settingsPath(), NOT_ALLOWED_MESSAGE);

  const error = await attempt(() =>
    setAbsenceReasonActive(client, reasonId, isActive),
  );
  if (error) return redirectWithError(settingsPath(), error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  return redirectWithNotice(
    settingsPath(),
    isActive ? "הסיבה מוצגת" : "הסיבה הוסתרה",
  );
}

export async function moveReasonAction(
  reasonId: string,
  direction: "up" | "down",
): Promise<void> {
  if (!isUuid(reasonId))
    return redirectWithError(settingsPath(), MISSING_RECORD_ERROR);
  const client = await adminClientOrNull();
  if (!client) return redirectWithError(settingsPath(), NOT_ALLOWED_MESSAGE);

  const error = await attempt(async () => {
    const reasons = await fetchAbsenceReasons(client);
    for (const update of moveReason(reasons, reasonId, direction)) {
      await setAbsenceReasonOrder(client, update.id, update.sort_order);
    }
  });
  if (error) return redirectWithError(settingsPath(), error);

  revalidatePath(BLACK_CANYON_ROOT, "layout");
  redirect(settingsPath());
}

/** Counts what the retention rule WOULD anonymize. A dry run: it changes nothing. */
export async function anonymizeDryRunAction(): Promise<BlackCanyonFormState> {
  const client = await adminClientOrNull();
  if (!client) return failed(NOT_ALLOWED_MESSAGE);

  let count = 0;
  const error = await attempt(async () => {
    count = await anonymizeOldBookings(client, true);
  });
  if (error) return failed(error);

  return {
    message:
      count === 0
        ? "אין הזמנות שיוסרו פרטיהן לפי כלל השמירה הנוכחי."
        : `לפי כלל השמירה הנוכחי, ${count} הזמנות ישנות היו מאבדות את פרטיהן האישיים. לא בוצע שינוי.`,
  };
}
