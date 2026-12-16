import { describe, expect, it } from "vitest";
import { bookingFiltersQuery, readBookingFilters } from "./booking-filters";

describe("readBookingFilters", () => {
  it("reads search and a known status", () => {
    expect(readBookingFilters({ q: " דנה ", status: "held" })).toEqual({
      search: "דנה",
      seatStatus: "held",
      upcomingOnly: true,
    });
  });

  it("shows upcoming bookings by default and all dates only on request", () => {
    expect(readBookingFilters({}).upcomingOnly).toBe(true);
    expect(readBookingFilters({ range: "all" }).upcomingOnly).toBe(false);
    expect(readBookingFilters({ range: "bogus" }).upcomingOnly).toBe(true);
  });

  it("ignores an unknown status", () => {
    expect(readBookingFilters({ status: "bogus" }).seatStatus).toBeUndefined();
  });

  it("takes the first of repeated params and caps the search length", () => {
    expect(readBookingFilters({ q: ["a", "b"] }).search).toBe("a");
    expect(readBookingFilters({ q: "x".repeat(500) }).search).toHaveLength(100);
  });
});

describe("bookingFiltersQuery", () => {
  it("round-trips the filters and encodes the text", () => {
    const filters = {
      search: "a&b=c",
      seatStatus: "confirmed" as const,
      upcomingOnly: false,
    };

    const query = bookingFiltersQuery(filters);

    expect(query).toBe("q=a%26b%3Dc&status=confirmed&range=all");
    expect(
      readBookingFilters(Object.fromEntries(new URLSearchParams(query))),
    ).toEqual(filters);
  });

  it("is empty for the defaults", () => {
    expect(
      bookingFiltersQuery({
        search: "",
        seatStatus: undefined,
        upcomingOnly: true,
      }),
    ).toBe("");
  });
});
