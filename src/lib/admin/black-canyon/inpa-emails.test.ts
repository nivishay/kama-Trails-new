import { describe, expect, it } from "vitest";
import {
  canApply,
  emailProposal,
  emailWarnings,
  gmailLink,
  type MatchedReservation,
  type PendingInpaEmail,
} from "./inpa-emails";

const RULES = { cancellation_days_before: 7, deadline_warning_days: 2 };
const MATCH: MatchedReservation = {
  id: "r1",
  reference: "ABCD-123456",
  status: "submitted",
};

function email(overrides: Partial<PendingInpaEmail> = {}): PendingInpaEmail {
  return {
    id: "e1",
    gmail_message_id: "18c0ffee18c0ffee",
    received_at: "2027-08-20T06:00:00Z",
    sender_verified: true,
    kind: "submitted",
    problem: null,
    reference: "ABCD-123456",
    tour_date: "2027-09-04",
    seats: 12,
    price_per_seat: 24,
    ...overrides,
  };
}

describe("emailProposal", () => {
  it("shows the seats and the total of a new request", () => {
    const text = emailProposal(email(), undefined);
    expect(text).toContain("12 מקומות");
    expect(text).toContain("288");
  });

  it("leaves the amount out when the email has no price", () => {
    expect(
      emailProposal(email({ price_per_seat: null }), undefined),
    ).not.toContain("לתשלום");
  });

  it("explains why an unrecognized email is manual", () => {
    const manual = email({ kind: "unrecognized", problem: "missing_date" });
    expect(emailProposal(manual, undefined)).toContain("תאריך");
  });
});

describe("canApply", () => {
  it.each([
    ["a request with no reservation yet", email(), undefined, true],
    [
      "a cancellation of a known reservation",
      email({ kind: "cancelled_by_us" }),
      MATCH,
      true,
    ],
    [
      "a cancellation of an unknown one",
      email({ kind: "cancelled_by_us" }),
      undefined,
      false,
    ],
    ["an unrecognized email", email({ kind: "unrecognized" }), MATCH, false],
  ])("%s", (_case, candidate, match, expected) => {
    expect(canApply(candidate, match)).toBe(expected);
  });
});

describe("emailWarnings", () => {
  it("is silent for a verified, routine email", () => {
    expect(emailWarnings(email(), RULES)).toEqual([]);
  });

  it("flags an unverified sender", () => {
    expect(
      emailWarnings(email({ sender_verified: false }), RULES),
    ).toHaveLength(1);
  });

  it.each([
    ["on the last free day, Israel time", "2027-08-28T20:59:00Z", 0],
    ["after it, Israel time", "2027-08-28T21:01:00Z", 1],
  ])("a cancellation %s", (_case, received_at, count) => {
    const cancelled = email({ kind: "cancelled_by_us", received_at });
    expect(emailWarnings(cancelled, RULES)).toHaveLength(count);
  });
});

it("links to the original message in Gmail", () => {
  expect(gmailLink("18c0ffee")).toBe(
    "https://mail.google.com/mail/#all/18c0ffee",
  );
});
