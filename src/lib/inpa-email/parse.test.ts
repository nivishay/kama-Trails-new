import { describe, expect, it } from "vitest";
import {
  CANCELLED_EMAIL,
  CONFIRMED_EMAIL,
  REFERENCE,
  SUBMITTED_EMAIL,
} from "./fixtures";
import { htmlToText } from "./html-to-text";
import { parseInpaEmail } from "./parse";

describe("parseInpaEmail", () => {
  it("reads a request that awaits approval", () => {
    expect(parseInpaEmail(SUBMITTED_EMAIL)).toEqual({
      kind: "submitted",
      problem: null,
      reference: REFERENCE,
      tourDate: "2027-09-03",
      seats: 12,
      pricePerSeat: 24,
    });
  });

  it("reads an approval", () => {
    expect(parseInpaEmail(CONFIRMED_EMAIL)).toEqual({
      kind: "confirmed",
      problem: null,
      reference: REFERENCE,
      tourDate: "2027-09-03",
      seats: 12,
      pricePerSeat: null,
    });
  });

  it("reads a cancellation at our request, which names no site or seats", () => {
    expect(parseInpaEmail(CANCELLED_EMAIL)).toEqual({
      kind: "cancelled_by_us",
      problem: null,
      reference: REFERENCE,
      tourDate: "2027-09-04",
      seats: null,
      pricePerSeat: null,
    });
  });

  it("ignores hidden direction marks, odd spaces and quote styles", () => {
    const messy = CONFIRMED_EMAIL.replace(/ /g, "\u00A0")
      .replace(/׳/g, "\u2019")
      .replace("ל-12", "\u200Fל\u05BE\u200E12");

    expect(parseInpaEmail(messy)).toMatchObject({
      kind: "confirmed",
      seats: 12,
      tourDate: "2027-09-03",
    });
  });

  it.each([
    ["ינו׳ 1, 2027", "ו׳", "2027-01-01"],
    ["פבר׳ 1, 2027", "ב׳", "2027-02-01"],
    ["מרץ 1, 2027", "ב׳", "2027-03-01"],
    ["אפר׳ 1, 2027", "ה׳", "2027-04-01"],
    ["מאי 1, 2027", "שבת", "2027-05-01"],
    ["יוני 1, 2027", "ג׳", "2027-06-01"],
    ["יולי 1, 2027", "ה׳", "2027-07-01"],
    ["אוג׳ 1, 2027", "א׳", "2027-08-01"],
    ["אוקטובר 1, 2027", "שישי", "2027-10-01"],
    ["נוב׳ 1, 2027", "ב׳", "2027-11-01"],
    ["דצמ׳ 1, 2027", "ד׳", "2027-12-01"],
  ])("reads the date %s", (date, weekday, iso) => {
    const email = CONFIRMED_EMAIL.replace(
      "ו׳ ספט׳ 3, 2027",
      `${weekday} ${date}`,
    );
    expect(parseInpaEmail(email).tourDate).toBe(iso);
  });

  it.each([
    ["an empty email", "", "unknown_type"],
    [
      "a refusal",
      CONFIRMED_EMAIL.replace("אושרה הזמנתך", "לא אושרה הזמנתך"),
      "unknown_type",
    ],
    [
      "an approval for another site",
      CONFIRMED_EMAIL.replace("בנקיק השחור", "בנחל אחר"),
      "other_site",
    ],
    [
      "no reference",
      CONFIRMED_EMAIL.replace(REFERENCE, ""),
      "missing_reference",
    ],
    [
      "no date",
      CONFIRMED_EMAIL.replace("ביום ו׳ ספט׳ 3, 2027", ""),
      "missing_date",
    ],
    [
      "a weekday that contradicts the date",
      CONFIRMED_EMAIL.replace("ו׳ ספט׳", "ה׳ ספט׳"),
      "date_mismatch",
    ],
    [
      "a date that does not exist",
      CONFIRMED_EMAIL.replace("ספט׳ 3", "ספט׳ 31"),
      "date_mismatch",
    ],
    ["no seats", CONFIRMED_EMAIL.replace("ל-12 גולשים", ""), "missing_seats"],
    [
      "zero seats",
      CONFIRMED_EMAIL.replace("12 גולשים", "0 גולשים"),
      "missing_seats",
    ],
    [
      "too many seats",
      CONFIRMED_EMAIL.replace("12 גולשים", "999 גולשים"),
      "missing_seats",
    ],
    [
      "two references",
      `${CONFIRMED_EMAIL}\nEFGH-123456`,
      "conflicting_details",
    ],
    [
      "two kinds of message in one email",
      `${CONFIRMED_EMAIL}\n${SUBMITTED_EMAIL}`,
      "conflicting_details",
    ],
  ])("leaves %s for manual handling", (_case, email, problem) => {
    expect(parseInpaEmail(email)).toMatchObject({
      kind: "unrecognized",
      problem,
    });
  });
});

describe("htmlToText", () => {
  it("lets an HTML email parse like the plain one", () => {
    const html = `<html><head><style>p { color: red }</style></head><body dir="rtl">${SUBMITTED_EMAIL.split(
      "\n\n",
    )
      .map((line) => `<p>${line.replace(/"/g, "&quot;")}&nbsp;</p>`)
      .join("")}</body></html>`;

    expect(parseInpaEmail(htmlToText(html))).toEqual(
      parseInpaEmail(SUBMITTED_EMAIL),
    );
  });

  it("decodes numeric entities and drops invalid ones", () => {
    expect(htmlToText("&#1488;&#x5D1;&#9999999;")).toBe("אב ");
  });
});
