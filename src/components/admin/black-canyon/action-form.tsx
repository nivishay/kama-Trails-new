"use client";

import type { Route } from "next";
import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { BlackCanyonFormState } from "@/app/admin/(dashboard)/black-canyon/actions";

// A <form> wired to a Black Canyon server action: inline Hebrew error, disabled submit while
// saving, optional cancel link. Works without JavaScript's help beyond the action itself.

export function ActionForm({
  action,
  submitLabel,
  cancelHref,
  children,
  className = "max-w-lg space-y-4",
}: {
  action: (
    state: BlackCanyonFormState,
    formData: FormData,
  ) => Promise<BlackCanyonFormState>;
  submitLabel: string;
  cancelHref?: string;
  children?: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<
    BlackCanyonFormState,
    FormData
  >(action, {});

  return (
    <form action={formAction} className={className}>
      {children}
      {state.error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "שומר…" : submitLabel}
        </Button>
        {cancelHref ? (
          <Link
            href={cancelHref as Route}
            className="text-sm font-medium text-muted-foreground hover:text-ink"
          >
            ביטול
          </Link>
        ) : null}
      </div>
    </form>
  );
}
