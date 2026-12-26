// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIRMED_EMAIL, REFERENCE } from "@/lib/inpa-email/fixtures";
import { POST } from "./route";

const upsert = vi.fn();
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: () => ({ from: () => ({ upsert }) }),
}));

const SECRET = "test-secret-that-is-long-enough-0123456789";
const SENDER = "noreply@inpa.example";

const EMAIL = {
  id: "18c0ffee18c0ffee",
  from: `"רשות" <${SENDER}>`,
  receivedAt: "2027-08-20T06:00:00.000Z",
  senderVerified: true,
  body: CONFIRMED_EMAIL,
  isHtml: false,
};

function post(body: unknown, secret: string | null = SECRET) {
  return POST(
    new Request("http://localhost/api/inpa-email", {
      method: "POST",
      headers: secret === null ? {} : { Authorization: `Bearer ${secret}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("INPA_EMAIL_SECRET", SECRET);
  vi.stubEnv(
    "INPA_EMAIL_SENDERS",
    ` ${SENDER.toUpperCase()} , other@x.example`,
  );
  upsert.mockResolvedValue({ error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  upsert.mockReset();
});

describe("POST /api/inpa-email", () => {
  it("stores the extracted facts and none of the email's text or addresses", async () => {
    const response = await post(EMAIL);

    expect(response.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      {
        gmail_message_id: EMAIL.id,
        received_at: EMAIL.receivedAt,
        sender_verified: true,
        kind: "confirmed",
        problem: null,
        reference: REFERENCE,
        tour_date: "2027-09-03",
        seats: 12,
        price_per_seat: null,
      },
      { onConflict: "gmail_message_id", ignoreDuplicates: true },
    );
  });

  it.each([
    ["no secret", null],
    ["a wrong secret", "wrong"],
    ["a prefix of the secret", SECRET.slice(0, -1)],
  ])("refuses a call with %s", async (_case, secret) => {
    expect((await post(EMAIL, secret)).status).toBe(401);
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each([
    ["the secret is missing", "INPA_EMAIL_SECRET", ""],
    ["the secret is too short", "INPA_EMAIL_SECRET", "short"],
    ["no sender is set", "INPA_EMAIL_SENDERS", " , "],
  ])("stays closed when %s", async (_case, name, value) => {
    vi.stubEnv(name, value);
    expect((await post(EMAIL, value || SECRET)).status).toBe(503);
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each([
    ["another sender", "someone@else.example"],
    ["the address only in the display name", `"${SENDER}" <a@else.example>`],
  ])("refuses an email from %s", async (_case, from) => {
    expect((await post({ ...EMAIL, from })).status).toBe(403);
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["a bad message id", { ...EMAIL, id: "../x" }],
    ["a bad date", { ...EMAIL, receivedAt: "yesterday" }],
    ["a missing body", { ...EMAIL, body: undefined }],
    ["a non-boolean verdict", { ...EMAIL, senderVerified: "true" }],
  ])("rejects %s", async (_case, body) => {
    expect((await post(body)).status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("rejects an oversized email", async () => {
    const body = "א".repeat(200_001);
    expect((await post({ ...EMAIL, body })).status).toBe(413);
  });

  it("asks for a retry when storing fails, without logging email content", async () => {
    upsert.mockResolvedValue({
      error: { code: "23514", message: `row contains ${REFERENCE}` },
    });

    expect((await post(EMAIL)).status).toBe(500);

    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("23514");
    expect(logged).not.toContain(REFERENCE);
  });
});
