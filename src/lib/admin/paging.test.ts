import { describe, expect, it } from "vitest";
import { parsePageParam } from "./paging";

describe("parsePageParam", () => {
  it.each([
    ["3", 3],
    ["1", 1],
    [undefined, 1],
    ["", 1],
    ["0", 1],
    ["-2", 1],
    ["1.5", 1],
    ["abc", 1],
    ["1e400", 1],
    [["2", "3"], 1],
  ])("reads %j as page %i", (value, expected) => {
    expect(parsePageParam(value)).toBe(expected);
  });
});
