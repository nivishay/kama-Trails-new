import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { InputField } from "@/components/admin/black-canyon/form-field";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { goToNewReservationAction } from "../../actions";
import { calendarPath } from "../../paths";

export default function NewTourDayPage() {
  const today = israelTodayIso();
  return (
    <div className="space-y-6">
      <BackLink href={calendarPath()} label="חזרה ללוח השנה" />
      <PageTitle
        title="תיאום חדש ברשות"
        subtitle="בחרו תאריך. היום עצמו נוצר עם התיאום הראשון."
      />
      <ActionForm action={goToNewReservationAction} submitLabel="המשך">
        <InputField
          label="תאריך הטיול"
          type="date"
          name="date"
          required
          min={today}
          defaultValue={today}
        />
      </ActionForm>
    </div>
  );
}
