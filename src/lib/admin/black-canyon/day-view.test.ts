import { describe, expect, it } from "vitest";
import {
  activeBookingsCount,
  deadlineLine,
  participantsText,
  participantsCount,
  pastDayCounts,
  referenceLabel,
  reservationLine,
} from "./day-view";
import { makeBooking, makeChange, makeDay, makeReservation } from "./testing";
import { CHANGE_KIND, CHANGE_STATUS, RESERVATION_STATUS } from "./types";

describe("reservationLine", () => {
  it("shows a confirmed reservation's seats and amount due", () => {
    const line = reservationLine(
      makeReservation({ reference: "A-17", amount_due: 2000 }),
    );

    expect(line).toEqual({
      title: "מקורי · A-17",
      struckSeats: null,
      seatsText: "20 מקומות",
      changesNote: null,
      amountDueText: "לתשלום ₪2,000",
    });
  });

  it("notes approved changes when the live seats differ from the approval", () => {
    const line = reservationLine(
      makeReservation({
        changes: [
          makeChange({
            kind: CHANGE_KIND.REDUCE,
            seats_delta: -4,
            status: CHANGE_STATUS.APPROVED,
          }),
        ],
      }),
    );

    expect(line.seatsText).toBe("16 מקומות");
    expect(line.changesNote).toBe("(אושרו 20, עם שינויים)");
  });

  it("strikes the former seats of an authority-cancelled reservation", () => {
    const line = reservationLine(
      makeReservation({
        status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
        seats_approved: 24,
      }),
    );

    expect(line).toMatchObject({ struckSeats: 24, seatsText: "0 מקומות" });
  });

  it("strikes the requested seats of a request we withdrew", () => {
    const line = reservationLine(
      makeReservation({
        status: RESERVATION_STATUS.CANCELLED_BY_US,
        seats_approved: null,
        seats_requested: 12,
      }),
    );

    expect(line).toMatchObject({ struckSeats: 12, seatsText: "0 מקומות" });
  });

  it("falls back to the requested seats for a cancelled reservation that was never approved", () => {
    const line = reservationLine(
      makeReservation({
        status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
        seats_approved: null,
        seats_requested: 12,
      }),
    );

    expect(line.struckSeats).toBe(12);
  });

  it("shows requested seats for a reservation still waiting", () => {
    const line = reservationLine(
      makeReservation({
        status: RESERVATION_STATUS.SUBMITTED,
        seats_approved: null,
        seats_requested: 16,
      }),
    );

    expect(line.seatsText).toBe("התבקשו 16 מקומות");
  });

  it("omits the amount while none is entered, but shows a real zero", () => {
    expect(
      reservationLine(makeReservation({ amount_due: null })).amountDueText,
    ).toBeNull();
    expect(
      reservationLine(makeReservation({ amount_due: 0 })).amountDueText,
    ).toBe("לתשלום ₪0");
  });

  it("labels a supplement", () => {
    expect(reservationLine(makeReservation({ kind: "supplement" })).title).toBe(
      "תוספת · ללא אסמכתה",
    );
  });
});

describe("referenceLabel", () => {
  it("uses a placeholder when there is no reference", () => {
    expect(referenceLabel("")).toBe("ללא אסמכתה");
    expect(referenceLabel("A-1")).toBe("A-1");
  });
});

describe("participantsText", () => {
  it("shows 'n of original' for a partial cancellation", () => {
    const booking = makeBooking(2, "confirmed", { original_participants: 3 });

    expect(participantsText(booking)).toBe("2 מתוך 3");
  });

  it("shows the plain count otherwise, including for a fully cancelled booking", () => {
    expect(participantsText(makeBooking(3))).toBe("3");
    expect(
      participantsText(
        makeBooking(2, "cancelled", { original_participants: 3 }),
      ),
    ).toBe("2");
  });
});

describe("deadlineLine", () => {
  const summary = { cancellationDeadline: "2027-07-01" };

  it("flags the cutoff hour as unverified while none is set", () => {
    expect(deadlineLine(summary, { cancellation_cutoff_time: null })).toBe(
      "מועד ביטול: 1 ביולי (שעה לא מאומתת)",
    );
  });

  it("shows the cutoff time without seconds when it is set", () => {
    expect(
      deadlineLine(summary, { cancellation_cutoff_time: "14:00:00" }),
    ).toBe("מועד ביטול: 1 ביולי, עד 14:00");
  });
});

describe("pastDayCounts", () => {
  it("counts planned, arrived and missing over non-cancelled bookings", () => {
    const day = makeDay({
      offset: -3,
      bookings: [
        makeBooking(5, "confirmed", { attended_count: 5 }),
        makeBooking(4, "confirmed", { attended_count: 2 }),
        makeBooking(3, "confirmed"), // attendance not recorded yet
        makeBooking(6, "cancelled"),
      ],
    });

    expect(pastDayCounts(day)).toEqual({ planned: 12, arrived: 7, missing: 5 });
  });

  it("ignores inquiries, which never held a seat", () => {
    const day = makeDay({
      offset: -3,
      bookings: [
        makeBooking(5, "inquiry"),
        makeBooking(2, "held", { attended_count: 2 }),
      ],
    });

    expect(pastDayCounts(day)).toEqual({ planned: 2, arrived: 2, missing: 0 });
  });

  it("is all zeros for a day without bookings", () => {
    expect(pastDayCounts(makeDay({ offset: -3 }))).toEqual({
      planned: 0,
      arrived: 0,
      missing: 0,
    });
  });
});

describe("activeBookingsCount", () => {
  it("counts every booking that is not cancelled", () => {
    const day = makeDay({
      bookings: [
        makeBooking(2),
        makeBooking(2, "held"),
        makeBooking(2, "inquiry"),
        makeBooking(2, "cancelled"),
      ],
    });

    expect(activeBookingsCount(day)).toBe(3);
  });
});

describe("participantsCount", () => {
  it("uses the singular for one participant", () => {
    expect(participantsCount(1)).toBe("משתתף אחד");
  });

  it("uses the plural otherwise", () => {
    expect(participantsCount(5)).toBe("5 משתתפים");
  });
});
