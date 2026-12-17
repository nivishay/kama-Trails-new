import { describe, expect, it } from "vitest";
import { rtlSwipeStep, SWIPE_MIN_DISTANCE_PX } from "./swipe";

const ORIGIN = { x: 200, y: 300 };

describe("rtlSwipeStep", () => {
  it("treats a rightward swipe as next (RTL: the next photo is on the left)", () => {
    expect(rtlSwipeStep(ORIGIN, { x: 300, y: 310 })).toBe("next");
  });

  it("treats a leftward swipe as previous", () => {
    expect(rtlSwipeStep(ORIGIN, { x: 100, y: 290 })).toBe("prev");
  });

  it("ignores a movement shorter than the swipe threshold", () => {
    const almost = SWIPE_MIN_DISTANCE_PX - 1;
    expect(rtlSwipeStep(ORIGIN, { x: ORIGIN.x + almost, y: ORIGIN.y })).toBeNull();
  });

  it("counts a movement exactly at the threshold as a swipe", () => {
    expect(
      rtlSwipeStep(ORIGIN, { x: ORIGIN.x - SWIPE_MIN_DISTANCE_PX, y: ORIGIN.y }),
    ).toBe("prev");
  });

  it("ignores a mostly vertical gesture so page scrolling never flips the photo", () => {
    expect(rtlSwipeStep(ORIGIN, { x: 260, y: 500 })).toBeNull();
  });

  it("ignores a perfectly diagonal gesture", () => {
    expect(rtlSwipeStep(ORIGIN, { x: 300, y: 400 })).toBeNull();
  });

  it("ignores a tap that did not move", () => {
    expect(rtlSwipeStep(ORIGIN, ORIGIN)).toBeNull();
  });
});
