import { describe, expect, it } from "vitest";
import type { BookingStatus } from "./bookings";
import { departureEditProblem, isCancellable } from "./departure-rules";

function booking(status: BookingStatus, participants = 2, netPaid = 0) {
  return {
    status,
    participants_count: participants,
    payment: {
      paid: netPaid > 0,
      receiptNumber: null,
      receiptUrl: null,
      anomaly: false,
      chargedTwice: false,
      amountRefunded: 0,
      netPaid,
    },
  };
}

const CURRENT = { trail_id: "trail-a", status: "open" as const };
const SAME = { ...CURRENT, max_capacity: 10 };

describe("isCancellable", () => {
  it.each([
    ["held", 0, true],
    ["confirmed", 300, true],
    ["expired", 0, false],
    ["expired", 300, true], // paid after the hold lapsed: the money must go back
    ["cancelled", 300, false],
  ] as const)("%s with %i paid -> %s", (status, netPaid, expected) => {
    expect(isCancellable(booking(status, 1, netPaid))).toBe(expected);
  });
});

describe("departureEditProblem", () => {
  it("allows an ordinary edit", () => {
    expect(
      departureEditProblem(CURRENT, SAME, [booking("confirmed")]),
    ).toBeNull();
  });

  it("refuses to cancel through the status field while bookings remain", () => {
    const next = { ...SAME, status: "cancelled" as const };
    expect(departureEditProblem(CURRENT, next, [booking("confirmed")])).toMatch(
      /ביטול היציאה/,
    );
    expect(
      departureEditProblem(CURRENT, next, [booking("cancelled")]),
    ).toBeNull();
  });

  it("still allows editing a departure that is already cancelled", () => {
    const cancelled = { ...CURRENT, status: "cancelled" as const };
    const next = { ...SAME, status: "cancelled" as const };
    expect(
      departureEditProblem(cancelled, next, [booking("expired", 1, 100)]),
    ).toBeNull();
  });

  it("refuses to swap the trail under live bookings", () => {
    const next = { ...SAME, trail_id: "trail-b" };
    expect(departureEditProblem(CURRENT, next, [booking("held")])).toMatch(
      /מסלול/,
    );
    expect(departureEditProblem(CURRENT, next, [])).toBeNull();
  });

  it("refuses a capacity below the seats taken, but allows exactly that many", () => {
    const bookings = [
      booking("confirmed", 3),
      booking("held", 2),
      booking("expired", 4),
    ];
    expect(
      departureEditProblem(CURRENT, { ...SAME, max_capacity: 4 }, bookings),
    ).toMatch(/5 משתתפים/);
    expect(
      departureEditProblem(CURRENT, { ...SAME, max_capacity: 5 }, bookings),
    ).toBeNull();
  });
});
