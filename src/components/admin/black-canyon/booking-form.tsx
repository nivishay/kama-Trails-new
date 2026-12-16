"use client";

import { useEffect, useState } from "react";
import { ActionForm } from "./action-form";
import { FIELD_CLASS, Field } from "./form-field";
import { StatusPill } from "./status-pill";
import type { BlackCanyonFormState } from "@/app/admin/(dashboard)/black-canyon/actions";
import type { BookingFormValues } from "./booking-form-values";
import type { AvailabilityResponse } from "@/app/admin/(dashboard)/black-canyon/bookings/availability/route";
import {
  BOOKING_SOURCE,
  BOOKING_SOURCE_LABEL,
  PAYMENT_STATUS,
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
  action: (
    state: BlackCanyonFormState,
    formData: FormData,
  ) => Promise<BlackCanyonFormState>;
  initial: BookingFormValues;
  mode: "new" | "edit";
  submitLabel: string;
  cancelHref: string;
}) {
  const [day, setDay] = useState(initial.day);
  // Cancelling goes through the cancel screen (partial / full, with its own confirmation), so the
  // status list only offers "cancelled" to a booking that already is.
  const seatStatuses = Object.values(SEAT_STATUS).filter(
    (status) =>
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
      <Field label="תאריך הטיול">
        <input
          type="date"
          name="day"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className={FIELD_CLASS}
        />
      </Field>
      <Field label="שם איש הקשר">
        <input
          type="text"
          name="contact_name"
          required
          maxLength={120}
          defaultValue={initial.contact_name}
          className={FIELD_CLASS}
        />
      </Field>
      <Field label="טלפון">
        <input
          type="tel"
          name="phone"
          required
          dir="ltr"
          inputMode="tel"
          defaultValue={initial.phone}
          className={`${FIELD_CLASS} text-start`}
        />
      </Field>
      {mode === "new" ? (
        <Field label="משתתפים">
          <input
            type="number"
            name="participants"
            inputMode="numeric"
            min={1}
            required
            defaultValue={initial.participants}
            className={FIELD_CLASS}
          />
        </Field>
      ) : (
        <Field label="משתתפים" hint="לשינוי כמות השתמשו בביטול.">
          <input
            type="text"
            readOnly
            value={initial.participants}
            className={`${FIELD_CLASS} bg-muted`}
          />
        </Field>
      )}
      <Field label="סטטוס מקום">
        <select
          name="seat_status"
          defaultValue={initial.seat_status}
          className={FIELD_CLASS}
        >
          {seatStatuses.map((status) => (
            <option key={status} value={status}>
              {SEAT_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="תשלום">
        <select
          name="payment_status"
          defaultValue={initial.payment_status}
          className={FIELD_CLASS}
        >
          {Object.values(PAYMENT_STATUS).map((status) => (
            <option key={status} value={status}>
              {PAYMENT_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="מחיר כולל (₪)"
        hint={
          mode === "new"
            ? "אם ריק, יחושב לפי המחיר למשתתף שבהגדרות (אם הוגדר)."
            : "אם ריק, ההזמנה תישאר ללא מחיר."
        }
      >
        <input
          type="text"
          name="price_total"
          inputMode="decimal"
          defaultValue={initial.price_total ?? ""}
          className={FIELD_CLASS}
        />
      </Field>
      <Field label="שולם עד כה (₪)">
        <input
          type="text"
          name="amount_paid"
          inputMode="decimal"
          defaultValue={initial.amount_paid || ""}
          className={FIELD_CLASS}
        />
      </Field>
      <Field label="מקור הפנייה">
        <select
          name="source"
          defaultValue={initial.source}
          className={FIELD_CLASS}
        >
          {Object.values(BOOKING_SOURCE).map((source) => (
            <option key={source} value={source}>
              {BOOKING_SOURCE_LABEL[source]}
            </option>
          ))}
        </select>
      </Field>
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
