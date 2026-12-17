import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TrailGallery } from "./trail-gallery";

/** Matches the gallery's auto-advance interval. */
const AUTO_ADVANCE_MS = 5000;

/** Fires a one-finger touch gesture from one point to another on `element`. */
function swipe(
  element: Element,
  {
    fromX,
    toX,
    fromY = 100,
    toY = 100,
  }: { fromX: number; toX: number; fromY?: number; toY?: number },
) {
  fireEvent.touchStart(element, {
    touches: [{ clientX: fromX, clientY: fromY }],
  });
  fireEvent.touchEnd(element, {
    changedTouches: [{ clientX: toX, clientY: toY }],
  });
}

// next/image needs the Next runtime; stub it to a plain <img>.
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const IMAGES = ["a/1.jpg", "a/2.jpg", "a/3.jpg"];

describe("TrailGallery", () => {
  const originalEnv = process.env.NEXT_PUBLIC_SUPABASE_URL;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalEnv;
  });

  it("starts on the first photo with a thumbnail per image", () => {
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);

    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /מעבר לתמונה/ }),
    ).toHaveLength(3);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("advances and wraps around with the next control", async () => {
    const user = userEvent.setup();
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);

    const next = screen.getByRole("button", { name: "התמונה הבאה" });
    await user.click(next);
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    await user.click(next);
    await user.click(next);
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("goes back and wraps around with the previous control", async () => {
    const user = userEvent.setup();
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);

    await user.click(screen.getByRole("button", { name: "התמונה הקודמת" }));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
  });

  it("jumps to the photo chosen from the thumbnail strip", async () => {
    const user = userEvent.setup();
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);

    await user.click(
      screen.getByRole("button", { name: "מעבר לתמונה 3 מתוך 3" }),
    );
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
  });

  it("opens the lightbox on the current photo and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);

    await user.click(
      screen.getByRole("button", { name: "הגדלת תמונה 1 מתוך 3" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("advances on a rightward swipe and goes back on a leftward one (RTL)", () => {
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);
    const photo = screen.getByRole("button", { name: /הגדלת תמונה/ });

    swipe(photo, { fromX: 100, toX: 220 });
    expect(screen.getByText("2 / 3")).toBeInTheDocument();

    swipe(photo, { fromX: 220, toX: 100 });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("keeps the photo when the finger mostly scrolls the page vertically", () => {
    render(<TrailGallery images={IMAGES} trailName="מסלול" />);
    const photo = screen.getByRole("button", { name: /הגדלת תמונה/ });

    swipe(photo, { fromX: 100, toX: 160, fromY: 100, toY: 400 });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("stops auto-advancing once the gallery has been touched", () => {
    vi.useFakeTimers();
    try {
      render(<TrailGallery images={IMAGES} trailName="מסלול" />);
      const photo = screen.getByRole("button", { name: /הגדלת תמונה/ });

      act(() => {
        vi.advanceTimersByTime(AUTO_ADVANCE_MS);
      });
      expect(screen.getByText("2 / 3")).toBeInTheDocument();

      swipe(photo, { fromX: 100, toX: 105 });
      act(() => {
        vi.advanceTimersByTime(AUTO_ADVANCE_MS * 3);
      });
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders nothing when there are no images", () => {
    const { container } = render(
      <TrailGallery images={[]} trailName="מסלול" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
