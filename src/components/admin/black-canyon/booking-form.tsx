"use client";

import { useEffect, useState } from "react";
import { ActionForm, type BlackCanyonFormAction } from "./action-form";
import {
  AmountField,
  FIELD_CLASS,
  Field,
  InputField,
  NumberField,
  SelectField,
} from "./form-field";
import { StatusPill } from "./status-pill";
import type { BookingFormValues } from "./booking-form-values";
import type { AvailabilityResponse } from "@/app/admin/(dashboard)/black-canyon/bookings/availability/route";
import {
  BOOKING_SOURCE_LABEL,
  PAYMENT_STATUS_LABEL,
  SEAT_STATUS,
  SEAT_STATUS_LABEL,
} from "@/lib/admin/black-canyon/types";

const AVAILABILITY_URL = "/admin/black-canyon/bookings/availability";

interface LoadedAvailability {
  day: string;
  body: AvailabilityResponse;
}

/** What the tour day on the chosen date has left, so the admin sees it before saving. */
function AvailabilityStrip({ day }: { day: string }) {
  // Keyed by the day it answers, so a slow reply for an old date is never shown for a new one.
  const [loaded, setLoaded] = useState<LoadedAvailability | null>(null);

  useEffect(() => {
    if (!day) return;
    const controller = new AbortController();
    fetch(`${AVAILABILITY_URL}?day=${encodeURIComponent(day)}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: AvailabilityResponse | null) => {
        if (body) setLoaded({ day, body });
      })
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setLoaded(null);
      });
    return () => controller.abort();
  }, [day]);

  const availability = loaded?.day === day ? loaded.body : null;
  if (!availability) return null;
  if (!availability.exists) {
    return (
      <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
        אין עדיין תיאום ברשות לתאריך הזה.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
      <span>
        אושרו ברשות: <b>{availability.approved}</b>
      </span>
      <span>
        שמורים ללקוחות: <b>{availability.committed}</b>
      </span>
      <span>
        {(availability.balance ?? 0) < 0 ? "חסרים" : "פנויים"}:{" "}
        <b>{Math.abs(availability.balance ?? 0)}</b>
      </span>
      {availability.pill ? <StatusPill label={availability.pill} /> : null}
      {(availability.balance ?? 0) <= 0 ? (
        <p role="note" className="basis-full font-medium text-amber-800">
          אין מקומות פנויים ביום הזה. הזמנה נוספת תיצור חוסר מול הרשות.
        </p>
      ) : null}
    </div>
  );
}

export function BookingForm({
  action,
  initial,
  mode,
  submitLabel,
  cancelHref,
}: {
  action: BlackCanyonFormAction;
  initial: BookingFormValues;
  mode: "new" | "edit";
  submitLabel: string;
  cancelHref: string;
}) {
  const [day, setDay] = useState(initial.day);
  // Cancelling goes through the cancel screen (partial / full, with its own confirmation), so the
  // status list only offers "cancelled" to a booking that already is.
  const seatStatuses = Object.entries(SEAT_STATUS_LABEL).filter(
    ([status]) =>
      status !== SEAT_STATUS.CANCELLED ||
      initial.seat_status === SEAT_STATUS.CANCELLED,
  );

  return (
    <ActionForm
      action={action}
      submitLabel={submitLabel}
      cancelHref={cancelHref}
    >
      <AvailabilityStrip day={day} />
      <InputField
        label="תאריך הטיול"
        type="date"
        name="day"
        required
        value={day}
        onChange={(event) => setDay(event.target.value)}
      />
      <InputField
        label="שם איש הקשר"
        type="text"
        name="contact_name"
        required
        maxLength={120}
        defaultValue={initial.contact_name}
      />
      <InputField
        label="טלפון"
        type="tel"
        name="phone"
        required
        dir="ltr"
        inputMode="tel"
        defaultValue={initial.phone}
        className="text-start"
      />
      {mode === "new" ? (
        <NumberField
          label="משתתפים"
          name="participants"
          min={1}
          required
          defaultValue={initial.participants}
        />
      ) : (
        <InputField
          label="משתתפים"
          hint="לשינוי כמות השתמשו בביטול."
          readOnly
          value={initial.participants}
          className="bg-muted"
        />
      )}
      <SelectField
        label="סטטוס מקום"
        name="seat_status"
        defaultValue={initial.seat_status}
        options={seatStatuses}
      />
      <SelectField
        label="תשלום"
        name="payment_status"
        defaultValue={initial.payment_status}
        options={Object.entries(PAYMENT_STATUS_LABEL)}
      />
      <AmountField
        label="מחיר כולל (₪)"
        hint={
          mode === "new"
            ? "אם ריק, יחושב לפי המחיר למשתתף שבהגדרות (אם הוגדר)."
            : "אם ריק, ההזמנה תישאר ללא מחיר."
        }
        name="price_total"
        defaultValue={initial.price_total ?? ""}
      />
      <AmountField
        label="שולם עד כה (₪)"
        name="amount_paid"
        defaultValue={initial.amount_paid || ""}
      />
      <SelectField
        label="מקור הפנייה"
        name="source"
        defaultValue={initial.source}
        options={Object.entries(BOOKING_SOURCE_LABEL)}
      />
      <Field label="הערות">
        <textarea
          name="notes"
          rows={3}
          maxLength={2000}
          placeholder="מידע שחשוב לזכור לקראת הטיול"
          defaultValue={initial.notes}
          className={FIELD_CLASS}
        />
      </Field>
    </ActionForm>
  );
}
