/**
 * Cookie-consent state shared by the banner and the tracking loaders. Tracking is
 * opt-in / blocking: nothing loads until the visitor chooses "לאשר הכול"
 * (`accepted`); "הכרחי בלבד" (`necessary`) and "no choice yet" both mean no
 * analytics/marketing cookies (GDPR + חוק הגנת הפרטיות). The single source of
 * truth is this localStorage key; a same-tab CustomEvent lets listeners react
 * immediately (the native `storage` event only fires in *other* tabs).
 */

export type ConsentChoice = "accepted" | "necessary";

export const CONSENT_STORAGE_KEY = "kama-cookie-consent";
export const CONSENT_CHANGE_EVENT = "kama-consent-change";

/** The stored choice, or null when the visitor has not responded yet. */
export function readConsent(): ConsentChoice | null {
  try {
    const value = localStorage.getItem(CONSENT_STORAGE_KEY);
    return value === "accepted" || value === "necessary" ? value : null;
  } catch {
    return null;
  }
}

/** Persist the choice and notify same-tab listeners so tracking can load at once. */
export function writeConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {
    // Storage unavailable (private mode / blocked) — still notify for this session.
  }
  try {
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: choice }));
  } catch {
    // No window (SSR) — callers only invoke this from the client.
  }
}

/** True only when the visitor has explicitly accepted analytics/marketing cookies. */
export function hasAnalyticsConsent(): boolean {
  return readConsent() === "accepted";
}
