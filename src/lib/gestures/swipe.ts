/** Minimum horizontal finger travel, in CSS pixels, before a touch counts as a swipe.
 *  Below this a touch is treated as a tap (open the photo) or noise. */
export const SWIPE_MIN_DISTANCE_PX = 40;

export interface TouchPoint {
  x: number;
  y: number;
}

export type SwipeStep = "next" | "prev";

/**
 * Turns a finished touch gesture into a carousel step for a right-to-left page.
 *
 * In RTL the following photo sits to the left (the left arrow advances), so dragging
 * the finger to the right pulls it into view: a rightward swipe is "next" and a
 * leftward swipe is "prev". Gestures that are short, or more vertical than
 * horizontal, return null so ordinary page scrolling never flips the photo.
 */
export function rtlSwipeStep(start: TouchPoint, end: TouchPoint): SwipeStep | null {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;

  if (Math.abs(deltaX) < SWIPE_MIN_DISTANCE_PX) {
    return null;
  }
  if (Math.abs(deltaY) >= Math.abs(deltaX)) {
    return null;
  }
  return deltaX > 0 ? "next" : "prev";
}
