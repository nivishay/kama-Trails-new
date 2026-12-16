"use client";

import { useEffect } from "react";
import {
  FLASH_COOKIE,
  FLASH_COOKIE_PATH,
  type Flash,
} from "@/lib/admin/black-canyon/flash";

const TONE = {
  notice: {
    role: "status",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  error: { role: "alert", className: "border-red-200 bg-red-50 text-red-800" },
} as const;

/** The one-time banner after an action. Shown once: the cookie is cleared as soon as it renders. */
export function FlashBanner({ flash }: { flash: Flash | null }) {
  const flashId = flash?.id;
  useEffect(() => {
    if (!flashId) return;
    document.cookie = `${FLASH_COOKIE}=; Max-Age=0; Path=${FLASH_COOKIE_PATH}; SameSite=Strict`;
  }, [flashId]);

  if (!flash) return null;
  const tone = TONE[flash.kind];
  return (
    <div
      role={tone.role}
      className={`rounded-xl border px-4 py-3 text-sm font-medium ${tone.className}`}
    >
      {flash.text}
    </div>
  );
}
