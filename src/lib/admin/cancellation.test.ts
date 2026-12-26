import { describe, expect, it } from "vitest";
import {
  computeCancellationCharge,
  customerFeePercent,
  daysUntilDeparture,
  isSameDayPartialRefundBlocked,
} from "./cancellation";

// Fixed "now": 2026-09-01 local. Departure dates below are offsets from this day.
const NOW = new Date(2026, 8, 1, 10, 0, 0);

describe("daysUntilDeparture", () => {
  it("counts from the date in Israel, so the refund tier is right after midnight", () => {
    const justAfterMidnightInIsrael = new Date("2026-08-31T22:30:00Z");
    expect(daysUntilDeparture("2026-09-05", justAfterMidnightInIsrael)).toBe(4);
  });

  it("counts a departure later today as 0 days out", () => {
    expect(daysUntilDeparture("2026-09-01", NOW)).toBe(0);
  });

  it("counts whole calendar days regardless of time of day", () => {
    expect(daysUntilDeparture("2026-09-08", NOW)).toBe(7);
  });

  it("is negative for a past departure", () => {
    expect(daysUntilDeparture("2026-08-30", NOW)).toBe(-2);
  });
});

describe("customerFeePercent (percentage tiers)", () => {
  it("is 10% at 5+ days before (registration fee)", () => {
    expect(customerFeePercent(5)).toBe(10);
    expect(customerFeePercent(30)).toBe(10);
  });

  it("is 50% in the 72h–5 day band (3–4 days)", () => {
    expect(customerFeePercent(3)).toBe(50);
    expect(customerFeePercent(4)).toBe(50);
  });

  it("is 100% (no refund) under 72 hours", () => {
    expect(customerFeePercent(2)).toBe(100);
    expect(customerFeePercent(0)).toBe(100);
  });
});

describe("computeCancellationCharge — customer_request", () => {
  it("keeps a 10% registration fee 5+ days out", () => {
    const charge = computeCancellationCharge({
      departureDate: "2026-09-10", // 9 days
      participants: 3,
      amountPaid: 540,
      reason: "customer_request",
      now: NOW,
    });
    expect(charge.totalFee).toBe(54); // 10% of 540
    expect(charge.refundAmount).toBe(486);
    expect(charge.fullForfeit).toBe(false);
  });

  it("refunds 50% in the 72h–5 day band", () => {
    const charge = computeCancellationCharge({
      departureDate: "2026-09-04", // 3 days
      participants: 2,
      amountPaid: 360,
      reason: "customer_request",
      now: NOW,
    });
    expect(charge.totalFee).toBe(180); // 50% of 360
    expect(charge.refundAmount).toBe(180);
    expect(charge.fullForfeit).toBe(false);
  });

  it("forfeits the whole amount under 72 hours", () => {
    const charge = computeCancellationCharge({
      departureDate: "2026-09-02", // 1 day
      participants: 2,
      amountPaid: 360,
      reason: "customer_request",
      now: NOW,
    });
    expect(charge.totalFee).toBe(360);
    expect(charge.refundAmount).toBe(0);
    expect(charge.fullForfeit).toBe(true);
  });

  it("rounds the fee to whole agorot", () => {
    // 10% of 185 = 18.5 → fee 18.5, refund 166.5 (exact two-decimal money).
    const charge = computeCancellationCharge({
      departureDate: "2026-09-10", // 9 days
      participants: 1,
      amountPaid: 185,
      reason: "customer_request",
      now: NOW,
    });
    expect(charge.totalFee).toBe(18.5);
    expect(charge.refundAmount).toBe(166.5);
  });
});

describe("computeCancellationCharge — departure_cancelled (#58)", () => {
  it("refunds in full even within 48 hours (company cancel)", () => {
    const charge = computeCancellationCharge({
      departureDate: "2026-09-02", // 1 day
      participants: 2,
      amountPaid: 360,
      reason: "departure_cancelled",
      now: NOW,
    });
    expect(charge.totalFee).toBe(0);
    expect(charge.refundAmount).toBe(360);
    expect(charge.fullForfeit).toBe(false);
  });
});

describe("isSameDayPartialRefundBlocked", () => {
  // now = 2026-11-14 14:00 Israel (UTC+2 in winter).
  const NOW_ISO = new Date("2026-11-14T12:00:00Z");
  const partial = { refundAmount: 90, totalFee: 10 };

  it("blocks a partial refund on a charge made the same Israel day", () => {
    expect(
      isSameDayPartialRefundBlocked(partial, "2026-11-14T08:00:00Z", NOW_ISO),
    ).toBe(true);
  });

  it("treats a UTC-yesterday-late charge that is Israel-today as same-day", () => {
    // 2026-11-13T23:00Z → 2026-11-14 01:00 Israel → same calendar day as now.
    expect(
      isSameDayPartialRefundBlocked(partial, "2026-11-13T23:00:00Z", NOW_ISO),
    ).toBe(true);
  });

  it("allows a partial refund once the charge is from a previous Israel day", () => {
    expect(
      isSameDayPartialRefundBlocked(partial, "2026-11-13T09:00:00Z", NOW_ISO),
    ).toBe(false);
  });

  it("never blocks a full refund (it voids same-day)", () => {
    expect(
      isSameDayPartialRefundBlocked(
        { refundAmount: 100, totalFee: 0 },
        "2026-11-14T08:00:00Z",
        NOW_ISO,
      ),
    ).toBe(false);
  });

  it("never blocks when there is nothing to refund", () => {
    expect(
      isSameDayPartialRefundBlocked(
        { refundAmount: 0, totalFee: 0 },
        "2026-11-14T08:00:00Z",
        NOW_ISO,
      ),
    ).toBe(false);
  });
});

describe("computeCancellationCharge — guards", () => {
  it("rejects a zero-participant booking", () => {
    expect(() =>
      computeCancellationCharge({
        departureDate: "2026-09-10",
        participants: 0,
        amountPaid: 0,
        reason: "customer_request",
        now: NOW,
      }),
    ).toThrow(/participants/);
  });

  it("treats an unpaid booking as nothing to refund", () => {
    const charge = computeCancellationCharge({
      departureDate: "2026-09-02",
      participants: 1,
      amountPaid: 0,
      reason: "customer_request",
      now: NOW,
    });
    expect(charge.totalFee).toBe(0);
    expect(charge.refundAmount).toBe(0);
    expect(charge.fullForfeit).toBe(false);
  });
});
