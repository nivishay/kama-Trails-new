import { NextResponse } from "next/server";
import {
  isAuthorized,
  readIntakeConfig,
  receiveInpaEmail,
  type IntakeOutcome,
} from "@/lib/inpa-email/intake";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// Receives INPA emails from the script in the business Gmail account (docs/inpa-email-setup.md).
// A privileged system path with no user session, hence the service role, whose only right on the
// table is to add rows. Nothing here changes a reservation: an admin approves every email.
// Responses and logs carry status codes only, never email content.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 200_000;

const STATUS_BY_OUTCOME: Record<IntakeOutcome, number> = {
  stored: 200,
  invalid_payload: 400,
  unknown_sender: 403,
};

function reply(result: string, status: number) {
  return NextResponse.json(
    { result },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const config = readIntakeConfig(process.env);
  if (!config) {
    console.error(
      "[inpa-email] INPA_EMAIL_SECRET / INPA_EMAIL_SENDERS not set",
    );
    return reply("not_configured", 503);
  }
  // Before reading the body, so a stranger cannot make the server do any work.
  if (!isAuthorized(request.headers.get("authorization"), config.secret)) {
    return reply("unauthorized", 401);
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_CHARS) {
    return reply("too_large", 413);
  }
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return reply("too_large", 413);

  try {
    const outcome = await receiveInpaEmail(
      createSupabaseServiceClient(),
      config.senders,
      parseJson(text),
    );
    return reply(outcome, STATUS_BY_OUTCOME[outcome]);
  } catch (error) {
    // The message holds an error code only. A 500 makes the script try again on its next run.
    console.error(
      "[inpa-email]",
      error instanceof Error ? error.message : "unknown error",
    );
    return reply("error", 500);
  }
}
