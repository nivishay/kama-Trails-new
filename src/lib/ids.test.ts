import { describe, expect, it } from "vitest";
import { isUuidLike } from "./ids";

describe("isUuidLike", () => {
  it("accepts a canonical UUID in any case", () => {
    expect(isUuidLike("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isUuidLike("123E4567-E89B-12D3-A456-426614174000")).toBe(true);
  });

  it.each([
    "",
    "abc",
    "123e4567e89b12d3a456426614174000",
    "123e4567-e89b-12d3-a456-42661417400z",
    "../etc/passwd",
    "1' or '1'='1",
  ])("rejects %j", (value) => {
    expect(isUuidLike(value)).toBe(false);
  });
});
