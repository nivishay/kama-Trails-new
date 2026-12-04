import {
  BOOKING_SOURCE,
  PAYMENT_STATUS,
  SEAT_STATUS,
  type BookingSource,
  type PaymentStatus,
  type SeatStatus,
} from "@/lib/admin/black-canyon/types";

// Plain (non-client) module: a server page may read these values. Exporting them from the client
// form component would hand the page an opaque client reference instead of the object.

export interface BookingFormValues {
  day: string;
  contact_name: string;
  /** As the admin should see it (e.g. 050-000-0101). */
  phone: string;
  participants: number;
  seat_status: SeatStatus;
  payment_status: PaymentStatus;
  price_total: number | null;
  amount_paid: number;
  source: BookingSource;
  notes: string;
}

const DEFAULT_PARTICIPANTS = 2;

export const NEW_BOOKING_DEFAULTS: Omit<BookingFormValues, "day"> = {
  contact_name: "",
  phone: "",
  participants: DEFAULT_PARTICIPANTS,
  seat_status: SEAT_STATUS.HELD,
  payment_status: PAYMENT_STATUS.UNPAID,
  price_total: null,
  amount_paid: 0,
  source: BOOKING_SOURCE.PHONE,
  notes: "",
};
