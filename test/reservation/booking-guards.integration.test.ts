import { randomUUID } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { getAdminStats } from '@/lib/admin/stats';
import { getDepartureBookingCounts } from '@/lib/admin/bookings';
import {
  admin,
  adminSession,
  anon,
  book,
  createDeparture,
  createTrail,
  getBooking,
  getPayments,
  recordPaymentAndConfirm,
} from './helpers';

// Guards added by 20261226130000_booking_guards.sql, and admin totals past PostgREST's 1,000 rows.

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => adminSession(),
}));

async function createPrivateDeparture() {
  const { departure } = await createDeparture();
  await admin.from('departures').update({ is_private: true }).eq('id', departure.id);
  return departure;
}

describe('private departures', () => {
  it('are readable by an admin only', async () => {
    const departure = await createPrivateDeparture();
    const read = (client: typeof anon) =>
      client.from('departures').select('id').eq('id', departure.id);

    expect((await read(anon)).data).toEqual([]);
    expect((await read(await adminSession())).data).toHaveLength(1);
  });

  it('cannot be booked by the public even when their registration is open', async () => {
    const departure = await createPrivateDeparture();
    expect((await book(departure.id)).error?.message).toMatch(/not open/);
  });
});

describe('cancel_registration', () => {
  it('refuses a paid booking, which only the admin may cancel and refund', async () => {
    const { departure } = await createDeparture();
    const { data: booking } = await book(departure.id);
    await recordPaymentAndConfirm(booking.id, `charge-${randomUUID()}`, 100);

    const { error } = await anon.rpc('cancel_registration', {
      p_id: booking.id,
      p_access_token: booking.access_token,
    });

    expect(error).not.toBeNull();
    expect((await getBooking(booking.id)).status).toBe('confirmed');
  });
});

describe('moving a departure', () => {
  it('moves its live bookings along and leaves cancelled ones as they were', async () => {
    const { departure } = await createDeparture();
    const { data: live } = await book(departure.id);
    const { data: cancelled } = await book(departure.id);
    await admin.from('bookings').update({ status: 'cancelled' }).eq('id', cancelled.id);
    const newTrail = await createTrail();
    const client = await adminSession();

    const { error } = await client
      .from('departures')
      .update({ date: '2031-05-06', trail_id: newTrail.id })
      .eq('id', departure.id);

    expect(error).toBeNull();
    expect(await getBooking(live.id)).toMatchObject({
      trip_date: '2031-05-06',
      trail_id: newTrail.id,
      trail_name: newTrail.name,
    });
    expect((await getBooking(cancelled.id)).trip_date).toBe(departure.date);
  });
});

describe('admin_create_booking', () => {
  it('refuses a cancelled departure', async () => {
    const { departure } = await createDeparture({ status: 'cancelled' });
    const { error } = await (await adminSession()).rpc('admin_create_booking', {
      p_departure_id: departure.id,
      p_registrant_name: 'בדיקה',
      p_phone: '0500000000',
      p_email: 'late@example.com',
      p_participants_count: 1,
    });
    expect(error?.message).toMatch(/departure is cancelled/);
  });
});

describe('admin_record_refund', () => {
  it('records one refund even when it carries the charge’s own transaction id', async () => {
    const { departure } = await createDeparture();
    const { data: booking } = await book(departure.id);
    const chargeRef = `charge-${randomUUID()}`;
    await recordPaymentAndConfirm(booking.id, chargeRef, 100);
    const client = await adminSession();
    const refund = {
      p_booking_id: booking.id,
      p_refund_amount: 100,
      p_refund_provider_ref: chargeRef,
    };

    expect((await client.rpc('admin_record_refund', refund)).error).toBeNull();
    expect((await client.rpc('admin_record_refund', refund)).error).toBeNull();

    const refunds = (await getPayments(booking.id)).filter(({ kind }) => kind === 'refund');
    expect(refunds).toHaveLength(1);
    expect(Number(refunds[0].amount)).toBe(100);
  });
});

describe('text length limits', () => {
  it('refuses an oversized contact message and an oversized booking name', async () => {
    const lead = await anon.rpc('submit_lead', {
      p_name: 'בדיקה',
      p_email: 'long@example.com',
      p_phone: '0500000001',
      p_message: 'א'.repeat(5001),
    });
    expect(lead.error?.message).toMatch(/too long/);

    const { departure } = await createDeparture();
    const booking = await anon.rpc('book_trip', {
      p_departure_id: departure.id,
      p_registrant_name: 'א'.repeat(201),
      p_phone: '0500000001',
      p_email: 'long@example.com',
      p_participants_count: 1,
      p_accept_policy: true,
      p_sign_waiver: true,
    });
    expect(booking.error?.message).toMatch(/too long/);
  });
});

describe('admin totals past 1,000 bookings', () => {
  it('counts every booking', async () => {
    const total = 1050;
    const { trail, departure } = await createDeparture({ maxCapacity: 5000 });
    const { error } = await admin.from('bookings').insert(
      Array.from({ length: total }, () => ({
        departure_id: departure.id,
        trail_id: trail.id,
        trail_name: trail.name,
        registrant_name: 'בדיקה',
        phone: '0500000000',
        email: 'bulk@example.com',
        participants_count: 2,
        total_amount: 200,
        status: 'confirmed',
      })),
    );
    expect(error).toBeNull();

    try {
      const counts = (await getDepartureBookingCounts()).get(departure.id);
      const stats = await getAdminStats();

      expect(counts).toEqual({ bookings: total, confirmed: total, participants: total * 2 });
      expect(stats.confirmedBookings).toBeGreaterThanOrEqual(total);
      expect(stats.confirmedParticipants).toBeGreaterThanOrEqual(total * 2);
    } finally {
      await admin.from('bookings').delete().eq('departure_id', departure.id);
    }
  });
});
