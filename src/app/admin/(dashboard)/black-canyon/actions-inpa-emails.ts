"use server";

import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import {
  applyInpaEmail,
  dismissInpaEmail,
} from "@/lib/admin/black-canyon/operations";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MISSING_RECORD_ERROR } from "./action-helpers";
import { runAsAdmin } from "./admin-client";
import { redirectWithError, redirectWithNotice } from "./flash-redirect";
import { inpaEmailsPath } from "./paths";

// Plain button forms on the INPA emails screen: every outcome comes back there as a banner.

async function handleEmail(
  emailId: string,
  operation: (client: SupabaseClient, emailId: string) => Promise<unknown>,
  notice: string,
): Promise<void> {
  if (!isUuidLike(emailId)) {
    return redirectWithError(inpaEmailsPath(), MISSING_RECORD_ERROR);
  }
  const error = await runAsAdmin((client) => operation(client, emailId));
  if (error) return redirectWithError(inpaEmailsPath(), error);
  return redirectWithNotice(inpaEmailsPath(), notice);
}

export async function applyInpaEmailAction(emailId: string): Promise<void> {
  return handleEmail(emailId, applyInpaEmail, "התיאום עודכן לפי המייל");
}

export async function dismissInpaEmailAction(emailId: string): Promise<void> {
  return handleEmail(emailId, dismissInpaEmail, "המייל סומן כטופל");
}
