import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { htmlToText } from "./html-to-text";
import { parseInpaEmail } from "./parse";

// Intake of one INPA email: authenticate the caller, validate the payload, parse, store the facts.
// The email body lives only inside this call. It is never stored, logged or put in an error.

export interface IntakeConfig {
  secret: string;
  /** Lower-case addresses the INPA sends from. */
  senders: string[];
}

export interface EmailPayload {
  id: string;
  from: string;
  receivedAt: string;
  senderVerified: boolean;
  body: string;
  isHtml: boolean;
}

export type IntakeOutcome = "stored" | "invalid_payload" | "unknown_sender";

const MIN_SECRET_LENGTH = 32;
const BEARER_PREFIX = "Bearer ";
const GMAIL_MESSAGE_ID = /^[0-9a-f]{10,32}$/;
const ADDRESS_IN_BRACKETS = /<([^<>]+)>\s*$/;

/** The endpoint's settings, or null when they are missing or too weak — it then stays closed. */
export function readIntakeConfig(
  env: Record<string, string | undefined>,
): IntakeConfig | null {
  const secret = env.INPA_EMAIL_SECRET ?? "";
  const senders = (env.INPA_EMAIL_SENDERS ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
  if (secret.length < MIN_SECRET_LENGTH || senders.length === 0) return null;
  return { secret, senders };
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time check; hashing first gives both sides one length, so length does not leak. */
export function isAuthorized(
  authorizationHeader: string | null,
  secret: string,
): boolean {
  if (!authorizationHeader?.startsWith(BEARER_PREFIX)) return false;
  const presented = authorizationHeader.slice(BEARER_PREFIX.length);
  return timingSafeEqual(sha256(presented), sha256(secret));
}

export function parsePayload(payload: unknown): EmailPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const { id, from, receivedAt, senderVerified, body, isHtml } =
    payload as Record<string, unknown>;
  const isValid =
    typeof id === "string" &&
    GMAIL_MESSAGE_ID.test(id) &&
    typeof from === "string" &&
    typeof receivedAt === "string" &&
    !Number.isNaN(Date.parse(receivedAt)) &&
    typeof senderVerified === "boolean" &&
    typeof body === "string" &&
    typeof isHtml === "boolean";
  return isValid
    ? { id, from, receivedAt, senderVerified, body, isHtml }
    : null;
}

/** `"Name" <a@b>` → `a@b`. The display name is ignored: anyone can write anything in it. */
function senderAddress(from: string): string {
  return (ADDRESS_IN_BRACKETS.exec(from)?.[1] ?? from).trim().toLowerCase();
}

export async function receiveInpaEmail(
  client: SupabaseClient,
  senders: string[],
  rawPayload: unknown,
): Promise<IntakeOutcome> {
  const payload = parsePayload(rawPayload);
  if (!payload) return "invalid_payload";
  if (!senders.includes(senderAddress(payload.from))) return "unknown_sender";

  const email = parseInpaEmail(
    payload.isHtml ? htmlToText(payload.body) : payload.body,
  );
  const { error } = await client.from("bc_inpa_emails").upsert(
    {
      gmail_message_id: payload.id,
      received_at: new Date(payload.receivedAt).toISOString(),
      sender_verified: payload.senderVerified,
      kind: email.kind,
      problem: email.problem,
      reference: email.reference,
      tour_date: email.tourDate,
      seats: email.seats,
      price_per_seat: email.pricePerSeat,
    },
    // A resend is a no-op, even after the admin has handled the email.
    { onConflict: "gmail_message_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`Storing an INPA email failed (${error.code})`);
  return "stored";
}
