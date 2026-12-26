import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_LOOKBACK_DAYS,
  UPCOMING_WINDOW_DAYS,
  buildOverview,
  overviewRange,
} from "./overview";
import { DEFAULT_RULES, TODAY, makeBooking, makeDay } from "./testing";
import { addDays } from "./iso-dates";
import { RESERVATION_STATUS } from "./types";

describe("overviewRange", () => {
  it("looks back for missing attendance and ahead 30 days", () => {
    expect(overviewRange(TODAY)).toEqual({
      from: addDays(TODAY, -ATTENDANCE_LOOKBACK_DAYS),
      to: addDays(TODAY, UPCOMING_WINDOW_DAYS),
    });
  });
});

describe("buildOverview", () => {
  it("totals approved and committed seats over upcoming days only", () => {
    const days = [
      makeDay({
        offset: -3,
        seats: 50,
        bookings: [makeBooking(40, "confirmed", { attended_count: 40 })],
      }),
      makeDay({ offset: 10, seats: 20, bookings: [makeBooking(5)] }),
      makeDay({ offset: 12, seats: 10, bookings: [makeBooking(4)] }),
    ];

    const overview = buildOverview(days, TODAY, DEFAULT_RULES);

    expect(overview.upcoming).toHaveLength(2);
    expect(overview.approvedTotal).toBe(30);
    expect(overview.committedTotal).toBe(9);
  });

  it("includes today as upcoming", () => {
    const overview = buildOverview(
      [makeDay({ offset: 0 })],
      TODAY,
      DEFAULT_RULES,
    );

    expect(overview.upcoming).toHaveLength(1);
  });

  it("shows only the first four upcoming tours, oldest first", () => {
    const days = [20, 5, 9, 12, 15, 18].map((offset) => makeDay({ offset }));

    const overview = buildOverview(days, TODAY, DEFAULT_RULES);

    expect(overview.nextTours.map((tour) => tour.date)).toEqual(
      [5, 9, 12, 15].map((offset) => addDays(TODAY, offset)),
    );
  });

  it("lists attention items for every day that needs checking, past or upcoming", () => {
    const days = [
      makeDay({ offset: -3, bookings: [makeBooking(2)] }), // attendance missing
      makeDay({ offset: 20, seats: 10, bookings: [makeBooking(12)] }), // shortfall
      makeDay({ offset: 25, status: RESERVATION_STATUS.SUBMITTED }), // awaiting only — not an item
    ];

    const overview = buildOverview(days, TODAY, DEFAULT_RULES);

    expect(overview.attentionItems.map((item) => item.title)).toEqual([
      "לא נרשמה נוכחות",
      "חסרים 2 מקומות ברשות",
    ]);
  });

  it("is empty for no days", () => {
    const overview = buildOverview([], TODAY, DEFAULT_RULES);

    expect(overview).toMatchObject({
      upcoming: [],
      nextTours: [],
      approvedTotal: 0,
      committedTotal: 0,
      attentionItems: [],
    });
  });
});
