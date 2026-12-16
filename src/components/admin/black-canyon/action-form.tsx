"use client";

import type { Route } from "next";
import Link from "next/link";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import type { BlackCanyonFormState } from "@/app/admin/(dashboard)/black-canyon/actions";

// A <form> wired to a Black Canyon server action: inline Hebrew error, disabled submit while
// saving, optional back link.
//
// Submitted through onSubmit rather than <form action>: React 19 resets a form after an action
// prop runs, which wiped everything the admin typed whenever validation failed. On success the
// action redirects, so there is nothing to reset. On error, focus moves to the message so it is
// seen (and announced) even when it sits below a long form.

export function ActionForm({
  action,
  submitLabel,
  cancelHref,
  children,
  className = "max-w-lg space-y-4",
  destructive = false,
}: {
  action: (
    state: BlackCanyonFormState,
    formData: FormData,
  ) => Promise<BlackCanyonFormState>;
  submitLabel: string;
  cancelHref?: string;
  children?: ReactNode;
  className?: string;
  /** Red submit for actions that cancel something, so it never looks like a routine save. */
  destructive?: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    BlackCanyonFormState,
    FormData
  >(action, {});
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.error) errorRef.current?.focus();
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={submit} className={className}>
      {children}
      {state.error ? (
        <p
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          disabled={pending}
          variant={destructive ? "destructive" : "primary"}
        >
          {pending ? "שומר…" : submitLabel}
        </Button>
        {cancelHref ? (
          <Link
            href={cancelHref as Route}
            className="text-sm font-medium text-muted-foreground hover:text-ink"
          >
            חזרה
          </Link>
        ) : null}
      </div>
    </form>
  );
}
