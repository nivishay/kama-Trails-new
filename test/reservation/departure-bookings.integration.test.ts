import { describe, it, expect, vi } from 'vitest';
import { getBookingsForDeparture } from '@/lib/admin/bookings';
import { admin, adminSession, book, createDeparture } from './helpers';

// The admin's bookings-of-a-departure read, through a signed-in admin (RLS applies).
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => adminSession(),
}));

async function bookOne(departureId: string): Promise<string> {
  const { data, error } = await book(departureId);
  if (error) throw new Error(`book failed: ${error.message}`);
  return data.id;
}

async function addPayment(
  bookingId: string,
  payment: { kind: string; status: string; document_number?: number; document_url?: string },
) {
  const { error } = await admin
    .from('payments')
    .insert({ booking_id: bookingId, amount: 100, provider: 'cardcom', ...payment });
  if (error) throw new Error(`addPayment failed: ${error.message}`);
}

describe('getBookingsForDeparture', () => {
  it('lists every booking and marks as paid only those with a succeeded charge', async () => {
    const { departure } = await createDeparture({ maxCapacity: 10 });
    const paid = await bookOne(departure.id);
    const unpaid = await bookOne(departure.id);
    const pending = await bookOne(departure.id);
    const refundOnly = await bookOne(departure.id);
    await addPayment(paid, {
      kind: 'deposit',
      status: 'succeeded',
      document_number: 77,
      document_url: 'https://example.com/77',
    });
    await addPayment(paid, { kind: 'refund', status: 'succeeded', document_number: 88 });
    await addPayment(pending, { kind: 'deposit', status: 'pending' });
    await addPayment(refundOnly, { kind: 'refund', status: 'succeeded' });

    const bookings = await getBookingsForDeparture(departure.id);

    expect(bookings.map((booking) => booking.id)).toEqual([paid, unpaid, pending, refundOnly]);
    expect(bookings.map((booking) => booking.payment.paid)).toEqual([true, false, false, false]);
    expect(bookings[0].payment).toMatchObject({
      receiptNumber: 77,
      receiptUrl: 'https://example.com/77',
    });
  });

  it('shows a double charge and what was refunded', async () => {
    const { departure } = await createDeparture();
    const booking = await bookOne(departure.id);
    await addPayment(booking, { kind: 'deposit', status: 'succeeded' });
    await addPayment(booking, { kind: 'deposit', status: 'succeeded', document_number: 2 });
    await addPayment(booking, { kind: 'refund', status: 'succeeded' });

    const [{ payment }] = await getBookingsForDeparture(departure.id);

    expect(payment).toMatchObject({
      chargedTwice: true,
      receiptNumber: 2,
      amountRefunded: 100,
      netPaid: 100,
    });
  });

  it('never exposes the raw access token or ledger rows', async () => {
    const { departure } = await createDeparture();
    await bookOne(departure.id);

    const [booking] = await getBookingsForDeparture(departure.id);

    expect(booking).not.toHaveProperty('access_token');
    expect(booking).not.toHaveProperty('payments');
  });

  it('returns an empty list for a departure without bookings', async () => {
    const { departure } = await createDeparture();
    expect(await getBookingsForDeparture(departure.id)).toEqual([]);
  });
});
