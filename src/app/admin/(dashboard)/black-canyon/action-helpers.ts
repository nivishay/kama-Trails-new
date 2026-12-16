import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { userMessage } from "@/lib/admin/black-canyon/errors";

// Small helpers shared by the Black Canyon server-action files. (A "use server" file may only
// export async functions, so the shared types and sync helpers live here.)

export type BlackCanyonFormState = {
  error?: string;
  saved?: boolean;
  message?: string;
};

export const MISSING_RECORD_ERROR = "הרשומה לא נמצאה.";

export const isUuid = isUuidLike;

export function failed(error: string): BlackCanyonFormState {
  return { error };
}

/** Runs `operation`; null on success, or the Hebrew message that is safe to show. */
export async function attempt(
  operation: () => Promise<unknown>,
): Promise<string | null> {
  try {
    await operation();
    return null;
  } catch (error) {
    return userMessage(error);
  }
}
