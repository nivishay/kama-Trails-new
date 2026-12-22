"use server";

import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { redirect } from "next/navigation";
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
  updateAbsenceReason,
  updateBusinessRules,
} from "@/lib/admin/black-canyon/settings";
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
import { settingsPath } from "./paths";
import { redirectWithError, redirectWithNotice } from "./flash-redirect";

// Server actions for the settings screen. Business rules drive the deadline flags and default
// prices, so every save goes through the verified-admin check and the parsers' bounds.

export async function updateBusinessRulesAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const rules = parseBusinessRulesForm(formData);
  if (!rules.ok) return failed(rules.error);

  return saveAndRedirect(
    (client) => updateBusinessRules(client, rules.value),
    settingsPath(),
    "ההגדרות נשמרו",
  );
}

export async function addAbsenceReasonAction(
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  const name = parseReasonName(formData);
  if (!name.ok) return failed(name.error);

  return saveAndRedirect(
    async (client) =>
      addAbsenceReason(
        client,
        name.value,
        nextReasonOrder(await fetchAbsenceReasons(client)),
      ),
    settingsPath(),
    "הסיבה נוספה",
  );
}

export async function renameAbsenceReasonAction(
  reasonId: string,
  _state: BlackCanyonFormState,
  formData: FormData,
): Promise<BlackCanyonFormState> {
  if (!isUuidLike(reasonId)) return failed(MISSING_RECORD_ERROR);
  const name = parseReasonName(formData);
  if (!name.ok) return failed(name.error);

  return saveAndRedirect(
    (client) => updateAbsenceReason(client, reasonId, { name: name.value }),
    settingsPath(),
    "השם עודכן",
  );
}

/** Hide or show a reason (never deletes: old bookings keep the reason they were given). */
export async function setReasonActiveAction(
  reasonId: string,
  isActive: boolean,
): Promise<void> {
  if (!isUuidLike(reasonId))
    return redirectWithError(settingsPath(), MISSING_RECORD_ERROR);
  const error = await runAsAdmin((client) =>
    updateAbsenceReason(client, reasonId, { is_active: isActive }),
  );
  if (error) return redirectWithError(settingsPath(), error);
  return redirectWithNotice(
    settingsPath(),
    isActive ? "הסיבה מוצגת" : "הסיבה הוסתרה",
  );
}

export async function moveReasonAction(
  reasonId: string,
  direction: "up" | "down",
): Promise<void> {
  if (!isUuidLike(reasonId))
    return redirectWithError(settingsPath(), MISSING_RECORD_ERROR);
  const error = await runAsAdmin(async (client) => {
    const reasons = await fetchAbsenceReasons(client);
    await Promise.all(
      moveReason(reasons, reasonId, direction).map(({ id, sort_order }) =>
        updateAbsenceReason(client, id, { sort_order }),
      ),
    );
  });
  if (error) return redirectWithError(settingsPath(), error);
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
