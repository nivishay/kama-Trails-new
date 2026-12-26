import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const FIELD_CLASS =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-ring";

interface FieldLabel {
  label: string;
  /** Small line under the control. */
  hint?: string;
}

export function Field({
  label,
  hint,
  children,
}: FieldLabel & { children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint ? (
        <span className="block text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

export function InputField({
  label,
  hint,
  className,
  ...input
}: FieldLabel & ComponentProps<"input">) {
  return (
    <Field label={label} hint={hint}>
      <input className={cn(FIELD_CLASS, className)} {...input} />
    </Field>
  );
}

/** A whole-number input with the numeric keypad on phones. */
export function NumberField(props: ComponentProps<typeof InputField>) {
  return <InputField type="number" inputMode="numeric" {...props} />;
}

/** A shekel amount: free text, so the server can word a clear error for a bad value. */
export function AmountField(props: ComponentProps<typeof InputField>) {
  return <InputField type="text" inputMode="decimal" {...props} />;
}

export function SelectField({
  label,
  hint,
  options,
  ...select
}: FieldLabel &
  ComponentProps<"select"> & {
    options: readonly (readonly [value: string, label: string])[];
  }) {
  return (
    <Field label={label} hint={hint}>
      <select className={FIELD_CLASS} {...select}>
        {options.map(([value, optionLabel]) => (
          <option key={value} value={value}>
            {optionLabel}
          </option>
        ))}
      </select>
    </Field>
  );
}
