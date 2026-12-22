import { describe, expect, it } from "vitest";
import { approvedSeats, seatCounts } from "./capacity";
import { makeBooking, makeChange, makeDay, makeReservation } from "./testing";
import {
  CHANGE_KIND,
  CHANGE_STATUS,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  SEAT_STATUS,
} from "./types";

// Ported from Django test_services.py ("capacity" section).

describe("seatCounts", () => {
  it("held unpaid booking counts as committed", () => {
    const day = makeDay({
      bookings: [
        makeBooking(6, SEAT_STATUS.HELD, {
          payment_status: PAYMENT_STATUS.UNPAID,
        }),
      ],
    });

    const counts = seatCounts(day);

    expect(counts.committed).toBe(6);
    expect(counts.committedUnpaid).toBe(6);
  });

  it.each([SEAT_STATUS.INQUIRY, SEAT_STATUS.CANCELLED])(
    "%s booking does not count as committed",
    (status) => {
      const day = makeDay({ bookings: [makeBooking(5, status)] });

      expect(seatCounts(day).committed).toBe(0);
    },
  );

  it("paid bookings are committed but not unpaid", () => {
    const day = makeDay({
      bookings: [
        makeBooking(3, SEAT_STATUS.CONFIRMED, {
          payment_status: PAYMENT_STATUS.PAID,
        }),
      ],
    });

    expect(seatCounts(day)).toMatchObject({ committed: 3, committedUnpaid: 0 });
  });

  it("multiple tours are counted against the day's reservations", () => {
    const day = makeDay({ seats: 20, bookings: [makeBooking(8)] });
    day.tours.push({ id: "tour-2", bookings: [makeBooking(5)] });

    const counts = seatCounts(day);

    expect(counts.committed).toBe(13);
    expect(counts.balance).toBe(7);
  });

  it("a supplement adds to the day total", () => {
    const day = makeDay({ seats: 20 });
    day.reservations.push(
      makeReservation({
        kind: "supplement",
        seats_requested: 6,
        seats_approved: 6,
      }),
    );

    expect(seatCounts(day).approved).toBe(26);
  });

  it("has a negative balance when committed exceeds approved", () => {
    const day = makeDay({ seats: 10, bookings: [makeBooking(12)] });

    expect(seatCounts(day).balance).toBe(-2);
  });

  it("has no seats at all on a day without reservations", () => {
    expect(seatCounts(makeDay({ seats: 0 }))).toEqual({
      approved: 0,
      committed: 0,
      committedUnpaid: 0,
      balance: 0,
    });
  });
});

describe("approvedSeats", () => {
  it.each([
    { status: RESERVATION_STATUS.SUBMITTED, seats_approved: null },
    { status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY },
  ])("is zero for a reservation that is $status", (fields) => {
    expect(approvedSeats(makeReservation(fields))).toBe(0);
  });

  const { REDUCE, INCREASE, CANCEL } = CHANGE_KIND;
  const { REQUESTED, APPROVED, REJECTED } = CHANGE_STATUS;
  it.each([
    [REQUESTED, CANCEL, 0, 20],
    [APPROVED, CANCEL, 0, 0],
    [APPROVED, REDUCE, -4, 16],
    [APPROVED, INCREASE, 3, 23],
    [REJECTED, REDUCE, -10, 20],
    [APPROVED, REDUCE, -99, 0], // never below zero
  ])("20 seats with a(n) %s %s of %i → %i", (status, kind, delta, seats) => {
    const change = makeChange({ kind, seats_delta: delta, status });

    expect(approvedSeats(makeReservation({ changes: [change] }))).toBe(seats);
  });
});
