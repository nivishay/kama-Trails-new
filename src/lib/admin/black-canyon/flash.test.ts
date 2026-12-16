import { describe, expect, it } from "vitest";
import { MAX_FLASH_LENGTH, decodeFlash, encodeFlash } from "./flash";

describe("flash cookie", () => {
  it("round-trips a Hebrew notice", () => {
    const flash = {
      id: "a1",
      kind: "notice" as const,
      text: "ההזמנה נשמרה: ₪400",
    };

    expect(decodeFlash(encodeFlash(flash))).toEqual(flash);
  });

  it("caps the text length", () => {
    const flash = { id: "a1", kind: "error" as const, text: "א".repeat(500) };

    expect(decodeFlash(encodeFlash(flash))?.text).toHaveLength(
      MAX_FLASH_LENGTH,
    );
  });

  it.each([
    ["missing", undefined],
    ["not JSON", "%7Bnope"],
    ["bad URI encoding", "%E0%A4%A"],
    [
      "unknown kind",
      encodeURIComponent(JSON.stringify({ id: "1", kind: "html", text: "x" })),
    ],
    [
      "empty text",
      encodeURIComponent(JSON.stringify({ id: "1", kind: "notice", text: "" })),
    ],
    ["not an object", encodeURIComponent("42")],
  ])("ignores a %s value", (_label, raw) => {
    expect(decodeFlash(raw)).toBeNull();
  });
});
