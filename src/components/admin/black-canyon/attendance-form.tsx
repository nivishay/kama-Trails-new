"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { BlackCanyonFormState } from "@/app/admin/(dashboard)/black-canyon/actions";

// Records how many of a past booking's participants actually came, inline in the day table.
// Everyone came ⇒ the database clears the reason and note. onSubmit keeps what was typed when a
// save fails; `action` covers a submit before JavaScript loads (see action-form.tsx).

export function AttendanceForm({
  action,
  participants,
  attended,
  reasonId,
  note,
  reasons,
}: {
  action: (
    state: BlackCanyonFormState,
    formData: FormData,
  ) => Promise<BlackCanyonFormState>;
  participants: number;
  attended: number | null;
  reasonId: string | null;
  note: string;
  reasons: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState<
    BlackCanyonFormState,
    FormData
  >(action, {});
  const inputClass =
    "min-h-11 rounded-lg border border-border bg-background px-2 py-1 text-sm";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form
      action={formAction}
      onSubmit={submit}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="number"
        name="attended"
        inputMode="numeric"
        min={0}
        max={participants}
        defaultValue={attended ?? ""}
        aria-label="הגיעו"
        placeholder="הגיעו"
        className={`${inputClass} w-20`}
      />
      <select
        name="absence_reason_id"
        defaultValue={reasonId ?? ""}
        aria-label="סיבת אי-הגעה"
        className={`${inputClass} w-36`}
      >
        <option value="">—</option>
        {reasons.map((reason) => (
          <option key={reason.id} value={reason.id}>
            {reason.name}
          </option>
        ))}
      </select>
      <input
        type="text"
        name="absence_note"
        maxLength={200}
        defaultValue={note}
        aria-label="הערה"
        placeholder="אם הייתה"
        className={`${inputClass} w-32`}
      />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </Button>
      {state.saved ? (
        <span role="status" className="text-xs font-medium text-emerald-700">
          נשמר
        </span>
      ) : null}
      {state.error ? (
        <span role="alert" className="basis-full text-xs text-red-700">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
