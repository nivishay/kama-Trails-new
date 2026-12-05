// One-time banner messages ("ההזמנה נשמרה", or an error from a no-form action), carried from a
// server action to the next page in a short-lived cookie instead of the URL. In the URL they
// leaked customer names into history and access logs, and anyone could craft a link that showed
// an admin an official-looking banner. A cookie can only be set by this origin.

export const FLASH_COOKIE = "bc_flash";
/** Scoped to the section so the cookie is never sent anywhere else. */
export const FLASH_COOKIE_PATH = "/admin/black-canyon";
export const FLASH_MAX_AGE_SECONDS = 60;
export const MAX_FLASH_LENGTH = 200;

export type FlashKind = "notice" | "error";
export type Flash = { id: string; kind: FlashKind; text: string };

const FLASH_KINDS: readonly FlashKind[] = ["notice", "error"];

export function encodeFlash(flash: Flash): string {
  return encodeURIComponent(
    JSON.stringify({ ...flash, text: flash.text.slice(0, MAX_FLASH_LENGTH) }),
  );
}

/** The flash in a cookie value, or null when missing or malformed (never throws). */
export function decodeFlash(raw: string | undefined): Flash | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(raw));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { id, kind, text } = parsed as Record<string, unknown>;
  if (typeof id !== "string" || typeof text !== "string" || !text) return null;
  if (!FLASH_KINDS.includes(kind as FlashKind)) return null;
  return { id, kind: kind as FlashKind, text: text.slice(0, MAX_FLASH_LENGTH) };
}
