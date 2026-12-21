import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pushConversionEvent, trackBookingConfirmed } from "./gtm";

describe("pushConversionEvent", () => {
  beforeEach(() => {
    window.dataLayer = [];
  });
  afterEach(() => {
    window.dataLayer = undefined;
  });

  it("pushes the micro-conversion event name onto the dataLayer", () => {
    pushConversionEvent("tel_click");
    pushConversionEvent("whatsapp_click");
    pushConversionEvent("lead_form_submit");

    expect(window.dataLayer).toEqual([
      { event: "tel_click" },
      { event: "whatsapp_click" },
      { event: "lead_form_submit" },
    ]);
  });

  it("initializes the dataLayer when GTM has not created it yet", () => {
    window.dataLayer = undefined;
    pushConversionEvent("lead_form_submit");
    expect(window.dataLayer).toEqual([{ event: "lead_form_submit" }]);
  });
});

describe("trackBookingConfirmed", () => {
  beforeEach(() => {
    window.dataLayer = [];
  });
  afterEach(() => {
    window.dataLayer = undefined;
  });

  it("pushes a booking_confirmed event with the transaction id, value and currency", () => {
    trackBookingConfirmed({
      transactionId: "tok-123",
      value: 330,
      trailName: "מצוק דלתון",
      participants: 2,
    });

    expect(window.dataLayer).toEqual([
      {
        event: "booking_confirmed",
        transaction_id: "tok-123",
        value: 330,
        currency: "ILS",
        trail_name: "מצוק דלתון",
        participants: 2,
      },
    ]);
  });
});
