"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPaymentProvider } from "@/lib/payments";
import { getSiteUrl } from "@/lib/site-url";

/** Result surfaced back to the checkout form via useActionState. On success we redirect. */
export type CheckoutFormState = { error?: string };

interface CheckoutInput {
  departureId: string;
  registrantName: string;
  phone: string;
  email: string;
  participants: number;
  // Two mandatory booking consents (#31/#59); marketing is the optional newsletter opt-in (#33/#55).
  acceptedPolicy: boolean;
  signedWaiver: boolean;
  marketingOptIn: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Parse + validate the checkout form; throws a Hebrew message on invalid input. */
function parseCheckoutForm(formData: FormData): CheckoutInput {
  const departureId = String(formData.get("departure_id") ?? "").trim();
  const registrantName = String(formData.get("registrant_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const participants = Number(formData.get("participants"));
  // Two mandatory booking consents (#31/#59): the cancellation policy and the signed waiver.
  const acceptedPolicy = formData.get("consent_policy") === "on";
  const signedWaiver = formData.get("consent_waiver") === "on";
  // Optional newsletter opt-in (#33/#55) — never blocks booking; unticked = not opted in.
  const marketingOptIn = formData.get("consent_marketing") === "on";

  if (!departureId) throw new Error("חסר מזהה יציאה");
  if (!registrantName) throw new Error("יש להזין שם מלא");
  if (!phone) throw new Error("יש להזין מספר טלפון");
  if (!EMAIL_RE.test(email)) throw new Error("כתובת אימייל לא תקינה");
  if (!Number.isInteger(participants) || participants < 1) {
    throw new Error("יש לבחור לפחות משתתף אחד");
  }
  if (!acceptedPolicy || !signedWaiver) {
    throw new Error("יש לאשר את שני התנאים ולחתום על ההצהרה כדי להמשיך");
  }

  return {
    departureId,
    registrantName,
    phone,
    email,
    participants,
    acceptedPolicy,
    signedWaiver,
    marketingOptIn,
  };
}

interface HeldBooking {
  id: string;
  access_token: string;
  deposit_amount: number;
  trail_name: string;
}

/** Create the held booking via book_trip (records consents + the seat hold). */
async function createHeldBooking(input: CheckoutInput): Promise<HeldBooking> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("book_trip", {
    p_departure_id: input.departureId,
    p_registrant_name: input.registrantName,
    p_phone: input.phone,
    p_email: input.email,
    p_participants_count: input.participants,
    p_accept_policy: input.acceptedPolicy,
    p_sign_waiver: input.signedWaiver,
    p_marketing_opt_in: input.marketingOptIn,
  });
  if (error) throw new Error(error.message);

  const booking = data as unknown as HeldBooking;
  return booking;
}

/** Store the Cardcom session id on the held booking (token-guarded RPC, #38). */
async function attachSession(
  bookingId: string,
  accessToken: string,
  sessionId: string,
) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("attach_payment_session", {
    p_booking_id: bookingId,
    p_access_token: accessToken,
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message);
}

/** Free the seats again when the payment page couldn't be opened, so a retry isn't blocked by them. */
async function releaseHold(booking: HeldBooking): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_registration", {
    p_id: booking.id,
    p_access_token: booking.access_token,
  });
  // The hold still lapses by itself, so this must not hide the original failure.
  if (error) console.error("startCheckout: releasing the hold failed", error);
}

export async function startCheckout(
  _prev: CheckoutFormState,
  formData: FormData,
): Promise<CheckoutFormState> {
  let input: CheckoutInput;
  try {
    input = parseCheckoutForm(formData);
  } catch (error) {
    return { error: (error as Error).message };
  }

  let redirectUrl: string;
  let booking: HeldBooking | null = null;
  try {
    booking = await createHeldBooking(input);

    const base = getSiteUrl();
    const provider = getPaymentProvider();
    const session = await provider.createCheckout({
      bookingId: booking.id,
      amount: Number(booking.deposit_amount),
      customerName: input.registrantName,
      customerEmail: input.email,
      description: `השתתפות בטיול ${booking.trail_name}`,
      successUrl: `${base}/checkout/success?token=${booking.access_token}`,
      failedUrl: `${base}/checkout/failed?token=${booking.access_token}`,
      webhookUrl: `${base}/api/cardcom/webhook`,
    });

    await attachSession(booking.id, booking.access_token, session.sessionId);
    redirectUrl = session.redirectUrl;
  } catch (error) {
    if (booking) await releaseHold(booking);
    // book_trip capacity/closed errors carry a friendly Hebrew message; surface it.
    return { error: toCheckoutMessage((error as Error).message) };
  }

  // Redirect must live outside the try/catch (it throws NEXT_REDIRECT by design).
  redirect(redirectUrl);
}

/** Translate known book_trip errors to customer-facing Hebrew; keep the rest generic. */
function toCheckoutMessage(message: string): string {
  if (/seats remaining/.test(message))
    return "אין מספיק מקומות פנויים בתאריך שנבחר";
  if (/not open/.test(message)) return "התאריך שנבחר אינו פתוח להרשמה";
  if (/registration is closed/.test(message))
    return "ההרשמה לתאריך הזה כבר נסגרה";
  if (/too long/.test(message)) return "אחד הפרטים שהוזנו ארוך מדי";
  if (/consent/.test(message)) return "יש לאשר את שני התנאים כדי להמשיך";
  return "אירעה תקלה בהפעלת התשלום. נסו שוב או צרו קשר.";
}
