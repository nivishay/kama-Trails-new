import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConversionLink } from "./conversion-link";
import * as consent from "@/lib/analytics/consent";

describe("ConversionLink", () => {
  beforeEach(() => {
    window.dataLayer = [];
  });
  afterEach(() => {
    window.dataLayer = undefined;
    vi.restoreAllMocks();
  });

  it("pushes the conversion event on click once consent is accepted", async () => {
    vi.spyOn(consent, "hasAnalyticsConsent").mockReturnValue(true);
    render(
      <ConversionLink event="whatsapp_click" href="https://wa.me/x">
        וואטסאפ
      </ConversionLink>,
    );

    await userEvent.click(screen.getByRole("link", { name: "וואטסאפ" }));

    expect(window.dataLayer).toEqual([{ event: "whatsapp_click" }]);
  });

  it("does not push anything when the visitor has not accepted marketing cookies", async () => {
    vi.spyOn(consent, "hasAnalyticsConsent").mockReturnValue(false);
    render(
      <ConversionLink event="tel_click" href="tel:0534844874">
        התקשרו
      </ConversionLink>,
    );

    await userEvent.click(screen.getByRole("link", { name: "התקשרו" }));

    expect(window.dataLayer).toEqual([]);
  });

  it("still runs a caller-supplied onClick handler", async () => {
    vi.spyOn(consent, "hasAnalyticsConsent").mockReturnValue(true);
    const onClick = vi.fn();
    render(
      <ConversionLink event="tel_click" href="tel:0534844874" onClick={onClick}>
        התקשרו
      </ConversionLink>,
    );

    await userEvent.click(screen.getByRole("link", { name: "התקשרו" }));

    expect(onClick).toHaveBeenCalledOnce();
  });
});
