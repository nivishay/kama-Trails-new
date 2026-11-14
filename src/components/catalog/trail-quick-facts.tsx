import { Clock, Gauge, MapPin, Ruler } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Trail } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

/** Compact facts row on the trail detail page (area / difficulty / height / duration).
 *  Each fact gets its own colour chip so the row reads bright and scannable (#12). */
export function TrailQuickFacts({ trail }: { trail: Trail }) {
  const facts: {
    Icon: LucideIcon;
    label: string;
    value: string | null;
    chip: string;
  }[] = [
    {
      Icon: MapPin,
      label: "אזור",
      value: trail.region_label,
      chip: "bg-rose-100 text-rose-700",
    },
    {
      Icon: Gauge,
      label: "רמת קושי",
      value: trail.difficulty_label,
      chip: "bg-amber-100 text-amber-700",
    },
    {
      Icon: Ruler,
      label: "גובה הגלישה",
      value: trail.height,
      chip: "bg-sky-100 text-sky-700",
    },
    {
      Icon: Clock,
      label: "משך",
      value: trail.duration,
      chip: "bg-emerald-100 text-emerald-700",
    },
  ].filter((fact) => Boolean(fact.value));

  if (facts.length === 0) {
    return null;
  }

  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {facts.map(({ Icon, label, value, chip }) => (
        <div
          key={label}
          className="rounded-lg border border-border bg-card p-4 text-center"
        >
          <span
            className={cn(
              "mx-auto mb-2 flex size-9 items-center justify-center rounded-lg",
              chip,
            )}
          >
            <Icon className="size-5" />
          </span>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
