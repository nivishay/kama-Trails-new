import { describe, expect, it } from "vitest";
import { bookingsCsv, bookingsCsvFilename, csvCell } from "./csv";
import { makeBooking } from "./testing";
import type { BookingWithDate } from "./queries";

function withDate(overrides: Partial<BookingWithDate> = {}): BookingWithDate {
  return { ...makeBooking(), tour_date: "2027-07-20", ...overrides };
}

describe("csvCell", () => {
  it("leaves plain text alone and renders null as empty", () => {
    expect(csvCell("דנה")).toBe("דנה");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(0)).toBe("0");
  });

  it("quotes cells with commas, quotes and newlines, doubling inner quotes", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it.each(["=SUM(A1)", "+1+1", "-2", "@cmd", "\t=1", "\r=1"])(
    "neutralizes a formula-looking cell %j",
    (text) => {
      expect(csvCell(text).replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );

  it("neutralizes a formula hidden behind leading spaces", () => {
    expect(csvCell("  =1+1")).toBe("'  =1+1");
  });

  it("neutralizes the classic DDE payload and still quotes it", () => {
    expect(csvCell('=cmd|"/c calc"!A1')).toBe(`"'=cmd|""/c calc""!A1"`);
  });

  it("does not touch a sign that is not at the start", () => {
    expect(csvCell("a=b")).toBe("a=b");
  });
});

describe("bookingsCsv", () => {
  const reasons = new Map([["reason-1", "מחלה"]]);

  it("starts with a BOM and the headers, then one row per booking", () => {
    const csv = bookingsCsv([withDate()], reasons);
    const lines = csv.split("\r\n");
    expect(csv.startsWith("﻿")).toBe(true);
    expect(lines[0]).toBe(
      "﻿תאריך טיול,שם איש הקשר,טלפון,משתתפים,משתתפים במקור,סטטוס מקום,תשלום,מחיר כולל,שולם,מקור,הגיעו בפועל,סיבת אי-הגעה,הערות",
    );
    expect(lines).toHaveLength(3); // header, one row, trailing empty after the final CRLF
  });

  it("shows nulls as empty cells, the phone in local format, and the reason name", () => {
    const csv = bookingsCsv(
      [
        withDate({
          phone: "+972500000101",
          price_total: null,
          attended_count: 3,
          absence_reason_id: "reason-1",
        }),
      ],
      reasons,
    );
    const row = csv.split("\r\n")[1].split(",");
    expect(row[2]).toBe("050-000-0101");
    expect(row[7]).toBe(""); // no price recorded
    expect(row[10]).toBe("3");
    expect(row[11]).toBe("מחלה");
  });

  it("neutralizes customer-typed formula text in name and notes", () => {
    const csv = bookingsCsv(
      [withDate({ contact_name: '=HYPERLINK("http://evil")', notes: "@x" })],
      reasons,
    );
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'@x");
  });

  it("exports just the headers when there are no bookings", () => {
    expect(bookingsCsv([], reasons).split("\r\n")).toHaveLength(2);
  });
});

describe("bookingsCsvFilename", () => {
  it("embeds the given date", () => {
    expect(bookingsCsvFilename("2027-07-08")).toBe(
      "kamatrails-bookings-2027-07-08.csv",
    );
  });
});
