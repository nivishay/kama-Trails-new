import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { AnonymizeCheck } from "@/components/admin/black-canyon/anonymize-check";
import { ErrorBanner } from "@/components/admin/black-canyon/error-banner";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { NoticeBanner } from "@/components/admin/black-canyon/notice-banner";
import { Button } from "@/components/ui/button";
import {
  fetchAbsenceReasons,
  fetchBusinessRules,
} from "@/lib/admin/black-canyon/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  addAbsenceReasonAction,
  anonymizeDryRunAction,
  moveReasonAction,
  renameAbsenceReasonAction,
  setReasonActiveAction,
  updateBusinessRulesAction,
} from "../actions-settings";
import { readError, readNotice } from "../paths";

const CUTOFF_DISPLAY_LENGTH = 5; // "HH:MM" from the stored "HH:MM:SS"

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const client = await createSupabaseServerClient();
  const [rules, reasons] = await Promise.all([
    fetchBusinessRules(client),
    fetchAbsenceReasons(client),
  ]);

  return (
    <div className="space-y-8">
      <NoticeBanner message={readNotice(query)} />
      <ErrorBanner message={readError(query)} />
      <h1 className="text-2xl font-bold text-ink">הגדרות</h1>

      <section className="rounded-xl border border-border bg-background p-5">
        <h2 className="font-bold text-ink">כללים עסקיים</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          הערכים האלה עדיין לא אומתו מול הרשות. הם קובעים את מועד הביטול ואת
          התרעות ״מועד ביטול קרוב״ בלוח, ולכן כדאי לאמת אותם לפני שמסתמכים
          עליהם.
        </p>
        <ActionForm
          action={updateBusinessRulesAction}
          submitLabel="שמירת הגדרות"
          className="mt-4 max-w-lg space-y-4"
        >
          <Field label="ימי ביטול לפני הטיול">
            <input
              type="number"
              name="cancellation_days_before"
              inputMode="numeric"
              min={0}
              max={365}
              required
              defaultValue={rules.cancellation_days_before}
              className={FIELD_CLASS}
            />
          </Field>
          <Field label="שעת סיום לביטול" hint="אופציונלי. ריק = שעה לא מאומתת.">
            <input
              type="time"
              name="cancellation_cutoff_time"
              defaultValue={
                rules.cancellation_cutoff_time?.slice(
                  0,
                  CUTOFF_DISPLAY_LENGTH,
                ) ?? ""
              }
              className={FIELD_CLASS}
            />
          </Field>
          <Field label="כמה ימים מראש להתריע">
            <input
              type="number"
              name="deadline_warning_days"
              inputMode="numeric"
              min={0}
              max={365}
              required
              defaultValue={rules.deadline_warning_days}
              className={FIELD_CLASS}
            />
          </Field>
          <Field label="מחיר לרשות למקום (₪)" hint="ריק = לא הוגדר.">
            <input
              type="text"
              name="default_price_per_seat"
              inputMode="decimal"
              defaultValue={rules.default_price_per_seat ?? ""}
              className={FIELD_CLASS}
            />
          </Field>
          <Field label="מחיר ללקוח למשתתף (₪)" hint="ריק = לא הוגדר.">
            <input
              type="text"
              name="customer_price_per_person"
              inputMode="decimal"
              defaultValue={rules.customer_price_per_person ?? ""}
              className={FIELD_CLASS}
            />
          </Field>
          <Field
            label="תקופת שמירת הזמנות (חודשים)"
            hint="ריק = לעולם לא להסיר פרטים אישיים. כרגע אין הרצה אוטומטית."
          >
            <input
              type="number"
              name="booking_retention_months"
              inputMode="numeric"
              min={1}
              max={120}
              defaultValue={rules.booking_retention_months ?? ""}
              className={FIELD_CLASS}
            />
          </Field>
        </ActionForm>
      </section>

      <section className="rounded-xl border border-border bg-background p-5">
        <h2 className="font-bold text-ink">סיבות אי-הגעה</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          סיבה לא נמחקת: אפשר להסתיר אותה, והיא נשארת בהזמנות ישנות שנתנו אותה.
        </p>
        <ul className="mt-4 space-y-3">
          {reasons.map((reason, index) => (
            <li
              key={reason.id}
              className="flex flex-wrap items-start gap-3 rounded-lg border border-border p-3"
            >
              <ActionForm
                action={renameAbsenceReasonAction.bind(null, reason.id)}
                submitLabel="שינוי שם"
                className="flex flex-1 flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  name="name"
                  maxLength={60}
                  required
                  aria-label="שם הסיבה"
                  defaultValue={reason.name}
                  className={`${FIELD_CLASS} max-w-60`}
                />
              </ActionForm>
              <div className="flex items-center gap-2">
                <form action={moveReasonAction.bind(null, reason.id, "up")}>
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label="הזזה למעלה"
                  >
                    ↑
                  </Button>
                </form>
                <form action={moveReasonAction.bind(null, reason.id, "down")}>
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    disabled={index === reasons.length - 1}
                    aria-label="הזזה למטה"
                  >
                    ↓
                  </Button>
                </form>
                <form
                  action={setReasonActiveAction.bind(
                    null,
                    reason.id,
                    !reason.is_active,
                  )}
                >
                  <Button type="submit" size="sm" variant="outline">
                    {reason.is_active ? "הסתרה" : "הצגה"}
                  </Button>
                </form>
                {!reason.is_active ? (
                  <span className="text-xs text-muted-foreground">מוסתרת</span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <ActionForm
          action={addAbsenceReasonAction}
          submitLabel="הוספת סיבה"
          className="mt-4 flex max-w-lg flex-wrap items-end gap-3"
        >
          <Field label="סיבה חדשה">
            <input
              type="text"
              name="name"
              maxLength={60}
              required
              className={FIELD_CLASS}
            />
          </Field>
        </ActionForm>
      </section>

      <section className="rounded-xl border border-border bg-background p-5">
        <h2 className="font-bold text-ink">הסרת פרטים אישיים מהזמנות ישנות</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          לפי תקופת השמירה שהוגדרה. הכפתור רק סופר מה היה מושפע — הוא לא משנה
          כלום.
        </p>
        <AnonymizeCheck action={anonymizeDryRunAction} />
      </section>
    </div>
  );
}
