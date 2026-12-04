import { describe, expect, it } from "vitest";
import { bookingFiltersQuery, readBookingFilters } from "./booking-filters";

describe("readBookingFilters", () => {
  it("reads search, a known status and the upcoming flag", () => {
    expect(
      readBookingFilters({ q: " דנה ", status: "held", upcoming: "1" }),
    ).toEqual({ search: "דנה", seatStatus: "held", upcomingOnly: true });
  });

  it("ignores an unknown status and any upcoming value other than 1", () => {
    const filters = readBookingFilters({ status: "bogus", upcoming: "yes" });
    expect(filters.seatStatus).toBeUndefined();
    expect(filters.upcomingOnly).toBe(false);
  });

  it("takes the first of repeated params and caps the search length", () => {
    expect(readBookingFilters({ q: ["a", "b"] }).search).toBe("a");
    expect(readBookingFilters({ q: "x".repeat(500) }).search).toHaveLength(100);
  });

  it("returns empty filters for no params", () => {
    expect(readBookingFilters({})).toEqual({
      search: "",
      seatStatus: undefined,
      upcomingOnly: false,
    });
  });
});

describe("bookingFiltersQuery", () => {
  it("round-trips the filters and encodes the text", () => {
    const query = bookingFiltersQuery({
      search: "a&b=c",
      seatStatus: "confirmed",
      upcomingOnly: true,
    });
    expect(query).toBe("q=a%26b%3Dc&status=confirmed&upcoming=1");
  });

  it("is empty when nothing is set", () => {
    expect(
      bookingFiltersQuery({
        search: "",
        seatStatus: undefined,
        upcomingOnly: false,
      }),
    ).toBe("");
  });
});
