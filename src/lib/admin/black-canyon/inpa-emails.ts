import type { SupabaseClient } from "@supabase/supabase-js";
import type { InpaEmailKind, InpaEmailProblem } from "@/lib/inpa-email/parse";
import { israelCalendarDate } from "@/lib/format/timezone";
import { cancellationDeadline } from "./deadlines";
import { ils, fromAgorot, toAgorot } from "./money";
import { unwrapQuery } from "./rpc";
import type { DeadlineRules, ReservationStatus } from "./types";

// Emails from the INPA waiting for the admin: loading them, and wording what each would change.

export interface PendingInpaEmail {
  id: string;
  gmail_message_id: string;
  received_at: string;
  sender_verified: boolean;
  kind: InpaEmailKind;
  problem: InpaEmailProblem | null;
  reference: string | null;
  /** "YYYY-MM-DD" */
  tour_date: string | null;
  seats: number | null;
  price_per_seat: number | null;
}

/** The reservation an email's reference points to, as it is now. */
export interface MatchedReservation {
  id: string;
  reference: string;
  status: ReservationStatus;
}

const EMAIL_COLUMNS =
  "id, gmail_message_id, received_at, sender_verified, kind, problem, reference, tour_date, seats, price_per_seat";
const MAX_EMAILS_SHOWN = 100;

export async function countPendingInpaEmails(
  client: SupabaseClient,
): Promise<number> {
  const result = await client
    .from("bc_inpa_emails")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  unwrapQuery(result, "Failed to count INPA emails");
  return result.count ?? 0;
}

/** Oldest first: a request must be handled before its approval. */
export async function fetchPendingInpaEmails(
  client: SupabaseClient,
): Promise<PendingInpaEmail[]> {
  const result = await client
    .from("bc_inpa_emails")
    .select(EMAIL_COLUMNS)
    .eq("status", "pending")
    .order("received_at")
    .limit(MAX_EMAILS_SHOWN);
  return unwrapQuery(
    result,
    "Failed to load INPA emails",
  ) as unknown as PendingInpaEmail[];
}

export async function fetchReservationsByReference(
  client: SupabaseClient,
  references: string[],
): Promise<Map<string, MatchedReservation>> {
  if (references.length === 0) return new Map();
  const result = await client
    .from("bc_authority_reservations")
    .select("id, reference, status")
    .in("reference", references);
  const rows = unwrapQuery(
    result,
    "Failed to load reservations",
  ) as unknown as MatchedReservation[];
  return new Map(rows.map((row) => [row.reference, row]));
}

/** Opens the original in Gmail. The site keeps no copy of the text. */
export function gmailLink(messageId: string): string {
  return `https://mail.google.com/mail/#all/${encodeURIComponent(messageId)}`;
}

const TITLE: Record<InpaEmailKind, string> = {
  submitted: "הבקשה התקבלה וממתינה לאישור",
  confirmed: "הרשות אישרה את ההזמנה",
  cancelled_by_us: "ההזמנה בוטלה לבקשתכם",
  unrecognized: "מייל שצריך לטפל בו ידנית",
};

const PROBLEM_TEXT: Record<InpaEmailProblem, string> = {
  unknown_type: "סוג ההודעה לא מוכר (למשל דחייה או שינוי כמות).",
  other_site: "המייל לא מזכיר את הנקיק השחור.",
  missing_reference: "לא נמצא במייל מספר הזמנה.",
  missing_date: "לא נמצא במייל תאריך.",
  date_mismatch: "התאריך במייל לא תקין או לא מתאים ליום בשבוע.",
  missing_seats: "לא נמצא במייל מספר גולשים תקין.",
  conflicting_details: "יש במייל פרטים שסותרים זה את זה.",
};

export function emailTitle(email: PendingInpaEmail): string {
  return TITLE[email.kind];
}

/** What pressing "approve" would do, or why the email cannot be applied. */
export function emailProposal(
  email: PendingInpaEmail,
  match: MatchedReservation | undefined,
): string {
  switch (email.kind) {
    case "submitted":
      return match
        ? "התיאום כבר רשום במערכת. האישור רק יקשר אליו את המייל."
        : `ייווסף תיאום ל־${email.seats} מקומות בסטטוס "ממתין לאישור"${amountText(email)}.`;
    case "confirmed":
      return match
        ? `התיאום יסומן כמאושר עם ${email.seats} מקומות.`
        : `ייווסף תיאום מאושר עם ${email.seats} מקומות.`;
    case "cancelled_by_us":
      return match
        ? "התיאום יבוטל והמקומות שלו יירדו ל־0. הזמנות הלקוחות והסכום לתשלום לא ישתנו."
        : "לא נמצא תיאום עם מספר ההזמנה הזה. בדקו את המייל וסמנו אותו כטופל.";
    case "unrecognized":
      return email.problem ? PROBLEM_TEXT[email.problem] : "";
  }
}

function amountText(email: PendingInpaEmail): string {
  if (email.price_per_seat === null || email.seats === null) return "";
  const total = fromAgorot(toAgorot(email.price_per_seat) * email.seats);
  return `, לתשלום ${ils(total)}`;
}

/** Whether the email can be applied at all. The database decides again when it is. */
export function canApply(
  email: PendingInpaEmail,
  match: MatchedReservation | undefined,
): boolean {
  if (email.kind === "unrecognized") return false;
  return email.kind !== "cancelled_by_us" || match !== undefined;
}

export function emailWarnings(
  email: PendingInpaEmail,
  rules: DeadlineRules,
): string[] {
  const warnings: string[] = [];
  if (!email.sender_verified) {
    warnings.push("Gmail לא אימת שהמייל נשלח מהרשות. בדקו אותו לפני שמאשרים.");
  }
  const isLateCancellation =
    email.kind === "cancelled_by_us" &&
    email.tour_date !== null &&
    israelCalendarDate(email.received_at) >
      cancellationDeadline(email.tour_date, rules);
  if (isLateCancellation) {
    warnings.push("ביטול אחרי המועד האחרון: ייתכן שהרשות תחייב עליו.");
  }
  return warnings;
}
