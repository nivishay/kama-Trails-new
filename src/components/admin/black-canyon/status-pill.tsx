import { cn } from "@/lib/utils";
import type { StatusLabel, Tone } from "@/lib/admin/black-canyon/types";

// A status pill always carries TEXT — colour alone is never the only signal (accessibility).

const TONE_CLASSES: Record<Tone, string> = {
  ok: "bg-emerald-100 text-emerald-700",
  amber: "bg-amber-100 text-amber-700",
  red: "bg-red-100 text-red-700",
  grey: "bg-muted text-muted-foreground",
};

/** Border colour for a day cell, matching the calendar legend. */
export const TONE_BORDER_CLASSES: Record<Tone, string> = {
  ok: "border-s-emerald-500",
  amber: "border-s-amber-400",
  red: "border-s-red-500",
  grey: "border-s-border",
};

export function StatusPill({
  label,
  className,
}: {
  label: StatusLabel;
  className?: string;
}) {
  if (label.tone === "" || label.text === "") return null;
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONE_CLASSES[label.tone],
        className,
      )}
    >
      {label.text}
    </span>
  );
}
