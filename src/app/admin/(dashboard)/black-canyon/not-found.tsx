import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BLACK_CANYON_ROOT, bookingsPath } from "./paths";

/** A stale or mistyped link inside the section: stay in the admin chrome, in Hebrew, with a way on. */
export default function BlackCanyonNotFound() {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-background p-6">
      <h1 className="text-xl font-bold text-ink">הדף לא נמצא</h1>
      <p className="text-sm text-muted-foreground">
        ייתכן שהרשומה הוסרה או שהקישור שגוי.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={BLACK_CANYON_ROOT as Route}>לסקירה</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={bookingsPath() as Route}>להזמנות</Link>
        </Button>
      </div>
    </div>
  );
}
