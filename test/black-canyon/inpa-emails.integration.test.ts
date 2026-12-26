import { randomBytes, randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
import { approvedSeats } from "@/lib/admin/black-canyon/capacity";
import {
  addChange,
  addReservation,
  applyInpaEmail,
  cancelByAuthority,
  confirmReservation,
  decideChange,
  dismissInpaEmail,
} from "@/lib/admin/black-canyon/operations";
import { fetchReservation } from "@/lib/admin/black-canyon/queries";
import { CONFIRMED_EMAIL } from "@/lib/inpa-email/fixtures";
import { receiveInpaEmail } from "@/lib/inpa-email/intake";
import {
  POSTGRES_CHECK_VIOLATION,
  POSTGRES_INSUFFICIENT_PRIVILEGE,
  admin,
  adminSession,
  anon,
  nonAdminSession,
  randomIsoDate,
} from "./helpers";

// INPA emails: who may touch them, and what applying one does to its reservation.

const SEATS = 10;
const PRICE = 24;

function randomReference(): string {
  return `TEST-${randomInt(1_000_000, 9_999_999)}`;
}

async function storeEmail(fields: Record<string, unknown> = {}) {
  const { data, error } = await admin
    .from("bc_inpa_emails")
    .insert({
      gmail_message_id: randomBytes(8).toString("hex"),
      received_at: "2027-08-20T06:00:00Z",
      sender_verified: true,
      kind: "submitted",
      reference: randomReference(),
      tour_date: randomIsoDate(),
      seats: SEATS,
      ...fields,
    })
    .select()
    .single();
  if (error) throw new Error(`storeEmail failed: ${error.message}`);
  return data as { id: string; reference: string; tour_date: string };
}

/** A later email about the same reservation. */
function followUp(
  first: { reference: string; tour_date: string },
  fields: Record<string, unknown>,
) {
  const { reference, tour_date } = first;
  return storeEmail({ reference, tour_date, ...fields });
}

describe("access", () => {
  it("hides emails from anonymous visitors and signed-in non-admins", async () => {
    const email = await storeEmail();
    const read = (client: typeof anon) =>
      client.from("bc_inpa_emails").select("id").eq("id", email.id);

    expect((await read(anon)).error?.code).toBe(
      POSTGRES_INSUFFICIENT_PRIVILEGE,
    );
    expect((await read(await nonAdminSession())).data).toEqual([]);
    expect((await read(await adminSession())).data).toHaveLength(1);
  });

  it("lets nobody but an admin apply or dismiss", async () => {
    const email = await storeEmail();
    for (const client of [anon, await nonAdminSession()]) {
      await expect(applyInpaEmail(client, email.id)).rejects.toThrow();
      await expect(dismissInpaEmail(client, email.id)).rejects.toThrow();
    }
  });

  it("does not let even an admin write rows directly", async () => {
    const email = await storeEmail();
    const client = await adminSession();
    const updated = await client
      .from("bc_inpa_emails")
      .update({ seats: 99 })
      .eq("id", email.id);
    expect(updated.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });

  it("lets the intake role add rows but not change or delete them", async () => {
    const email = await storeEmail();
    const table = () => admin.from("bc_inpa_emails");
    const updated = await table().update({ seats: 99 }).eq("id", email.id);
    const deleted = await table().delete().eq("id", email.id);
    expect(updated.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
    expect(deleted.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });

  it("does not expose the internal steps", async () => {
    const client = await adminSession();
    const { error } = await client.rpc("bc_inpa_apply_cancelled", {
      p_email: null,
      p_reservation: null,
    });
    expect(error).not.toBeNull();
  });
});

describe("intake", () => {
  it("stores an email once, however often it is sent", async () => {
    const id = randomBytes(8).toString("hex");
    const payload = {
      id,
      from: "a@inpa.example",
      receivedAt: "2027-08-20T06:00:00Z",
      senderVerified: true,
      body: CONFIRMED_EMAIL,
      isHtml: false,
    };
    const send = () => receiveInpaEmail(admin, ["a@inpa.example"], payload);

    expect([await send(), await send()]).toEqual(["stored", "stored"]);

    const { data } = await admin
      .from("bc_inpa_emails")
      .select("kind, seats, status")
      .eq("gmail_message_id", id);
    expect(data).toEqual([{ kind: "confirmed", seats: 12, status: "pending" }]);
  });

  it("refuses a recognized email with missing facts", async () => {
    await expect(storeEmail({ seats: null })).rejects.toThrow(
      "inpa_email_request_has_seats",
    );
  });
});

describe("bc_apply_inpa_email", () => {
  it("creates a waiting reservation with the amount due", async () => {
    const client = await adminSession();
    const email = await storeEmail({ price_per_seat: PRICE });

    const reservation = await applyInpaEmail(client, email.id);

    expect(reservation).toMatchObject({
      status: "submitted",
      seats_requested: SEATS,
      seats_approved: null,
      reference: email.reference,
      amount_due: PRICE * SEATS,
      source: "email",
      external_id: email.reference,
    });
  });

  it("is idempotent", async () => {
    const client = await adminSession();
    const email = await storeEmail();
    const first = await applyInpaEmail(client, email.id);
    const second = await applyInpaEmail(client, email.id);
    expect(second.id).toBe(first.id);
  });

  it("creates one reservation when two emails are applied together", async () => {
    const client = await adminSession();
    const email = await storeEmail();
    const duplicate = await followUp(email, {});
    const [first, second] = await Promise.all([
      applyInpaEmail(client, email.id),
      applyInpaEmail(client, duplicate.id),
    ]);
    expect(second.id).toBe(first.id);
  });

  it("confirms the reservation the request created", async () => {
    const client = await adminSession();
    const request = await storeEmail();
    const created = await applyInpaEmail(client, request.id);
    const approval = await followUp(request, { kind: "confirmed" });

    const confirmed = await applyInpaEmail(client, approval.id);

    expect(confirmed).toMatchObject({
      id: created.id,
      status: "confirmed",
      seats_approved: SEATS,
    });
  });

  it("creates a confirmed reservation when the request email never arrived", async () => {
    const client = await adminSession();
    const approval = await storeEmail({ kind: "confirmed" });
    expect(await applyInpaEmail(client, approval.id)).toMatchObject({
      status: "confirmed",
      seats_approved: SEATS,
    });
  });

  it("links a reservation typed by hand, ignoring case and spaces", async () => {
    const client = await adminSession();
    const approval = await storeEmail({ kind: "confirmed" });
    const typed = await addReservation(client, approval.tour_date, {
      seats: SEATS,
      status: "confirmed",
      reference: ` ${approval.reference.toLowerCase()} `,
    });
    expect((await applyInpaEmail(client, approval.id)).id).toBe(typed.id);
  });

  it("counts approved changes when an approval arrives for a confirmed reservation", async () => {
    const client = await adminSession();
    const approval = await storeEmail({ kind: "confirmed" });
    const typed = await addReservation(client, approval.tour_date, {
      seats: SEATS + 2,
      status: "confirmed",
      reference: approval.reference,
    });
    await expect(applyInpaEmail(client, approval.id)).rejects.toThrow(
      "נתונים אחרים",
    );
    const change = await addChange(client, {
      reservationId: typed.id,
      kind: "reduce",
      seatsDelta: -2,
    });
    await decideChange(client, change.id, "approved");

    expect((await applyInpaEmail(client, approval.id)).id).toBe(typed.id);
  });

  it("zeroes the seats of a confirmed reservation but keeps the amount due", async () => {
    const client = await adminSession();
    const approval = await storeEmail({
      kind: "confirmed",
      price_per_seat: PRICE,
    });
    const { id } = await applyInpaEmail(client, approval.id);
    const cancellation = await followUp(approval, {
      kind: "cancelled_by_us",
      seats: null,
    });

    await applyInpaEmail(client, cancellation.id);

    const reservation = (await fetchReservation(client, id))!;
    expect(approvedSeats(reservation)).toBe(0);
    expect(reservation.status).toBe("confirmed");
    expect(reservation.amount_due).toBe(PRICE * SEATS);
  });

  it("approves a cancellation the admin had already recorded as requested", async () => {
    const client = await adminSession();
    const approval = await storeEmail({ kind: "confirmed" });
    const { id } = await applyInpaEmail(client, approval.id);
    await addChange(client, {
      reservationId: id,
      kind: "cancel",
      seatsDelta: 0,
    });
    const cancellation = await followUp(approval, {
      kind: "cancelled_by_us",
      seats: null,
    });

    await applyInpaEmail(client, cancellation.id);

    const { changes } = (await fetchReservation(client, id))!;
    expect(changes).toHaveLength(1);
    expect(changes[0].status).toBe("approved");
  });

  it("withdraws a request that was never approved, for good", async () => {
    const client = await adminSession();
    const request = await storeEmail();
    const { id } = await applyInpaEmail(client, request.id);
    const cancellation = await followUp(request, {
      kind: "cancelled_by_us",
      seats: null,
    });

    expect(await applyInpaEmail(client, cancellation.id)).toMatchObject({
      id,
      status: "cancelled_by_us",
    });
    await expect(confirmReservation(client, id, SEATS)).rejects.toThrow(
      "בוטל לבקשתכם",
    );
    await expect(cancelByAuthority(client, id)).rejects.toThrow("בוטל לבקשתכם");
  });

  it("refuses a cancellation of an unknown reservation and keeps it pending", async () => {
    const client = await adminSession();
    const email = await storeEmail({ kind: "cancelled_by_us", seats: null });
    await expect(applyInpaEmail(client, email.id)).rejects.toThrow(
      "לא נמצא תיאום",
    );
    const { data } = await client
      .from("bc_inpa_emails")
      .select("status")
      .eq("id", email.id)
      .single();
    expect(data?.status).toBe("pending");
  });

  it("refuses when the date or the seats disagree with the reservation", async () => {
    const client = await adminSession();
    const request = await storeEmail();
    await applyInpaEmail(client, request.id);
    const otherDate = await followUp(
      { ...request, tour_date: randomIsoDate() },
      { kind: "confirmed" },
    );
    const otherSeats = await followUp(request, { seats: SEATS + 1 });

    await expect(applyInpaEmail(client, otherDate.id)).rejects.toThrow(
      "התאריך",
    );
    await expect(applyInpaEmail(client, otherSeats.id)).rejects.toThrow(
      "מספר מקומות אחר",
    );
  });

  it("never applies an unrecognized email", async () => {
    const client = await adminSession();
    const email = await storeEmail({
      kind: "unrecognized",
      problem: "unknown_type",
    });
    await expect(applyInpaEmail(client, email.id)).rejects.toMatchObject({
      code: POSTGRES_CHECK_VIOLATION,
    });
  });
});

describe("bc_dismiss_inpa_email", () => {
  it("takes the email off the list, and it can no longer be applied", async () => {
    const client = await adminSession();
    const email = await storeEmail();
    await dismissInpaEmail(client, email.id);
    await dismissInpaEmail(client, email.id);
    await expect(applyInpaEmail(client, email.id)).rejects.toThrow("טופל");
  });

  it("refuses an email that was already applied", async () => {
    const client = await adminSession();
    const email = await storeEmail();
    await applyInpaEmail(client, email.id);
    await expect(dismissInpaEmail(client, email.id)).rejects.toThrow("עודכן");
  });
});
