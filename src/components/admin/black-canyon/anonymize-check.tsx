"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { BlackCanyonFormState } from "@/app/admin/(dashboard)/black-canyon/actions";

// "How many old bookings would lose their personal details?" — a dry run, it changes nothing.

export function AnonymizeCheck({
  action,
}: {
  action: (state: BlackCanyonFormState) => Promise<BlackCanyonFormState>;
}) {
  const [state, formAction, pending] = useActionState<
    BlackCanyonFormState,
    FormData
  >((previous) => action(previous), {});

  return (
    <form action={formAction} className="space-y-3">
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "בודק…" : "בדיקת הסרת פרטים"}
      </Button>
      {state.message ? (
        <p role="status" className="text-sm text-ink">
          {state.message}
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
