import Link from "next/link";
import type { Route } from "next";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { goToNewReservationAction } from "../../actions";
import { BLACK_CANYON_ROOT } from "../../paths";

export default function NewTourDayPage() {
  const today = israelTodayIso();
  return (
    <div className="space-y-6">
      <Link
        href={`${BLACK_CANYON_ROOT}/calendar` as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה ללוח השנה
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">תיאום חדש ברשות</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          בחרו תאריך. היום עצמו נוצר עם התיאום הראשון.
        </p>
      </div>
      <ActionForm action={goToNewReservationAction} submitLabel="המשך">
        <Field label="תאריך הטיול">
          <input
            type="date"
            name="date"
            required
            min={today}
            defaultValue={today}
            className={FIELD_CLASS}
          />
        </Field>
      </ActionForm>
    </div>
  );
}
