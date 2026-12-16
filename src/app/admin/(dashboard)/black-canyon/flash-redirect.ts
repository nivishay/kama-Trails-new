import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  FLASH_COOKIE,
  FLASH_COOKIE_PATH,
  FLASH_MAX_AGE_SECONDS,
  decodeFlash,
  encodeFlash,
  type Flash,
  type FlashKind,
} from "@/lib/admin/black-canyon/flash";

// Server side of the one-time banner (see lib/admin/black-canyon/flash.ts for why a cookie).
// Not httpOnly on purpose: the banner clears it in the browser once shown, because a server
// component cannot delete cookies. It holds no secret, only the banner text.

async function redirectWithFlash(
  path: string,
  flash: { kind: FlashKind; text: string },
): Promise<never> {
  (await cookies()).set(
    FLASH_COOKIE,
    encodeFlash({ id: randomUUID(), ...flash }),
    {
      path: FLASH_COOKIE_PATH,
      maxAge: FLASH_MAX_AGE_SECONDS,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    },
  );
  redirect(path);
}

/** Redirect to `path` and show a green confirmation there. */
export function redirectWithNotice(path: string, text: string): Promise<never> {
  return redirectWithFlash(path, { kind: "notice", text });
}

/** Redirect to `path` and show a red error there (for actions without a form to show it in). */
export function redirectWithError(path: string, text: string): Promise<never> {
  return redirectWithFlash(path, { kind: "error", text });
}

/** The pending banner for this request, if any. */
export async function readFlash(): Promise<Flash | null> {
  return decodeFlash((await cookies()).get(FLASH_COOKIE)?.value);
}
