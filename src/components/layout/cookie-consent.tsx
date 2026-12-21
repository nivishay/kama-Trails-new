"use client";

import { useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsClient } from "@/lib/use-is-client";
import {
  type ConsentChoice,
  readConsent,
  writeConsent,
} from "@/lib/analytics/consent";

/**
 * Cookie banner (replaces the WordPress cookie plugin from the old site). The
 * choice is remembered in localStorage so the banner shows only until the visitor
 * responds. Tracking is opt-in: "לאשר הכול" loads Google Tag Manager; "הכרחי
 * בלבד" loads nothing. Writing the choice (`writeConsent`) notifies the GTM
 * loader so it can start immediately without a reload.
 */

export function CookieConsent() {
  const isClient = useIsClient();
  const [dismissed, setDismissed] = useState(false);
  // Lazy init records whether a choice was already stored. On the server
  // localStorage is absent, so this is false there; the banner stays hidden
  // until `isClient` flips true after hydration, avoiding any mismatch.
  const [alreadyChosen] = useState(() => readConsent() !== null);

  const respond = (choice: ConsentChoice) => {
    writeConsent(choice);
    setDismissed(true);
  };

  if (!isClient || alreadyChosen || dismissed) return null;

  return (
    <div
      role="dialog"
      aria-label="הודעת עוגיות"
      className="fixed inset-x-0 bottom-0 z-[55] border-t border-white/10 bg-ink text-ink-foreground"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 size-6 shrink-0 text-primary" />
          <p className="text-sm text-ink-muted">
            אנחנו משתמשים בקובצי Cookie כדי לשפר את חוויית הגלישה שלך באתר. ניתן
            לקרוא עוד ב
            <Link
              href="/privacy"
              className="underline hover:text-ink-foreground"
            >
              מדיניות הפרטיות
            </Link>
            .
          </p>
        </div>
        <div className="flex shrink-0 gap-2 sm:ms-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => respond("necessary")}
            className="border-white/30 text-ink-foreground hover:bg-white/10 hover:text-ink-foreground"
          >
            הכרחי בלבד
          </Button>
          <Button size="sm" onClick={() => respond("accepted")}>
            לאשר הכול
          </Button>
        </div>
      </div>
    </div>
  );
}
