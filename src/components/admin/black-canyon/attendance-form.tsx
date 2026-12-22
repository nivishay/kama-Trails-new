import { ActionForm, type BlackCanyonFormAction } from "./action-form";

const INPUT_CLASS =
  "min-h-11 rounded-lg border border-border bg-background px-2 py-1 text-sm";

// Records how many of a past booking's participants actually came, inline in the day table.
// Everyone came ⇒ the database clears the reason and note.

export function AttendanceForm({
  action,
  participants,
  attended,
  reasonId,
  note,
  reasons,
}: {
  action: BlackCanyonFormAction;
  participants: number;
  attended: number | null;
  reasonId: string | null;
  note: string;
  reasons: { id: string; name: string }[];
}) {
  return (
    <ActionForm
      action={action}
      submitLabel="שמירה"
      submitVariant="outline"
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="number"
        name="attended"
        inputMode="numeric"
        min={0}
        max={participants}
        defaultValue={attended ?? ""}
        aria-label="הגיעו"
        placeholder="הגיעו"
        className={`${INPUT_CLASS} w-20`}
      />
      <select
        name="absence_reason_id"
        defaultValue={reasonId ?? ""}
        aria-label="סיבת אי-הגעה"
        className={`${INPUT_CLASS} w-36`}
      >
        <option value="">—</option>
        {reasons.map((reason) => (
          <option key={reason.id} value={reason.id}>
            {reason.name}
          </option>
        ))}
      </select>
      <input
        type="text"
        name="absence_note"
        maxLength={200}
        defaultValue={note}
        aria-label="הערה"
        placeholder="אם הייתה"
        className={`${INPUT_CLASS} w-32`}
      />
    </ActionForm>
  );
}
