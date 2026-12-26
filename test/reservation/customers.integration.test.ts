import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fetchCustomerList } from '@/lib/admin/customer-list';
import { anon, admin, adminSession, createDeparture, signedUpUser } from './helpers';

// Integration coverage for the first-class deduplicated Customer entity (#25, DECISIONS #55).
// Runs against a local Supabase stack (`supabase start` + `db reset`) via the anon path,
// exactly as the website calls it. Inspects the customers table with the service role.

/** Book over the anon path with explicit contact details (the shared helper hard-codes them). */
function bookAs(
  departureId: string,
  contact: { name: string; phone: string; email: string },
  participants = 1,
  marketingOptIn = false,
) {
  return anon.rpc('book_trip', {
    p_departure_id: departureId,
    p_registrant_name: contact.name,
    p_phone: contact.phone,
    p_email: contact.email,
    p_participants_count: participants,
    p_accept_policy: true,
    p_sign_waiver: true,
    p_marketing_opt_in: marketingOptIn,
  });
}

/** Submit a contact-form lead over the anon path. */
function submitLead(contact: { name: string; phone: string; email: string; message?: string }) {
  return anon.rpc('submit_lead', {
    p_name: contact.name,
    p_email: contact.email,
    p_phone: contact.phone,
    p_message: contact.message ?? 'שאלה על הטיול',
  });
}

async function getCustomer(id: string) {
  const { data, error } = await admin.from('customers').select('*').eq('id', id).single();
  if (error) throw new Error(`getCustomer failed: ${error.message}`);
  return data;
}

/** A phone/email unique to this test run so parallel runs never dedup into each other. */
function uniqueContact(name = 'לקוח בדיקה') {
  const n = Math.floor(Math.random() * 1_000_000);
  // Israeli mobile shape 05X-XXXXXXX; the last digits are the unique part.
  const local = `050${String(n).padStart(7, '0')}`;
  return { name, phone: local, email: `cust-${randomUUID().slice(0, 8)}@example.com` };
}

describe('Customer entity — match-or-create (#25)', () => {
  it('creates a Customer for a new person and links the booking', async () => {
    const { departure } = await createDeparture();
    const contact = uniqueContact();

    const { data: booking, error } = await bookAs(departure.id, contact);
    expect(error).toBeNull();
    expect(booking!.customer_id).toBeTruthy();

    const customer = await getCustomer(booking!.customer_id);
    expect(customer.email).toBe(contact.email.toLowerCase());
    expect(customer.marketing_opt_in).toBe(false); // opted-out by default (#56)
    expect(customer.needs_review).toBe(false);
  });

  it('matches the same person by phone across different phone formats', async () => {
    const { departure: dep1 } = await createDeparture();
    const { departure: dep2 } = await createDeparture();
    const contact = uniqueContact();

    const first = await bookAs(dep1.id, contact);
    // Same number, different human formatting + an email typo → still one Customer (phone primary).
    const reformatted = { ...contact, phone: `+972-${contact.phone.slice(1)}`, email: 'typo@example.com' };
    const second = await bookAs(dep2.id, reformatted);

    expect(first.data!.customer_id).toBe(second.data!.customer_id);
  });

  it('matches by email when phone does not match', async () => {
    const { departure: dep1 } = await createDeparture();
    const { departure: dep2 } = await createDeparture();
    const contact = uniqueContact();

    const first = await bookAs(dep1.id, contact);
    // New phone, same email → email fallback match (#55).
    const sameEmail = { ...contact, phone: `052${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}` };
    const second = await bookAs(dep2.id, sameEmail);

    expect(first.data!.customer_id).toBe(second.data!.customer_id);
  });

  it('flags a cross-match conflict (phone→A, email→B) and resolves to phone', async () => {
    const { departure: depA } = await createDeparture();
    const { departure: depB } = await createDeparture();
    const { departure: depConflict } = await createDeparture();
    const personA = uniqueContact('פלוני');
    const personB = uniqueContact('אלמוני');

    const a = await bookAs(depA.id, personA);
    await bookAs(depB.id, personB);

    // Book with A's phone but B's email: must resolve to A (phone primary) and flag for review.
    const conflict = { name: 'פלוני', phone: personA.phone, email: personB.email };
    const c = await bookAs(depConflict.id, conflict);

    expect(c.data!.customer_id).toBe(a.data!.customer_id); // resolved to the phone match
    const customer = await getCustomer(c.data!.customer_id);
    expect(customer.needs_review).toBe(true);
    expect(customer.review_note).toContain(personB.email);
  });

  it('links a Lead to the same Customer as that person’s booking', async () => {
    const { departure } = await createDeparture();
    const contact = uniqueContact();

    const booking = await bookAs(departure.id, contact);
    const { data: leadId, error } = await submitLead(contact);
    expect(error).toBeNull();

    const { data: lead } = await admin.from('leads').select('customer_id').eq('id', leadId).single();
    expect(lead!.customer_id).toBe(booking.data!.customer_id);
  });

  it('does not expose the customers table to the anon role (RLS)', async () => {
    const { data } = await anon.from('customers').select('*').limit(1);
    // Admin-only RLS: anon sees zero rows (deny), never other people’s PII.
    expect(data).toEqual([]);
  });
});

describe('Admin customer list', () => {
  it('counts each customer’s bookings and leads', async () => {
    const { departure } = await createDeparture();
    const contact = uniqueContact();
    await bookAs(departure.id, contact);
    await submitLead(contact);
    await submitLead(contact);

    const customers = await fetchCustomerList(await adminSession(), contact.email);

    expect(customers).toHaveLength(1);
    expect(customers[0]).toMatchObject({ bookings_count: 1, leads_count: 2 });
  });

  // Regression: the history was looked up by sending every customer id in one URL, which the
  // gateway rejects (414) at about 200 customers, so the page crashed once the list grew.
  // Past 1,000 the response cap would silently drop customers instead.
  it('returns every customer when there are more than one response can hold', async () => {
    const total = 1050;
    const batchName = `bulk-${randomUUID()}`;
    const { error } = await admin
      .from('customers')
      .insert(Array.from({ length: total }, () => ({ full_name: batchName })));
    expect(error).toBeNull();

    try {
      const customers = await fetchCustomerList(await adminSession(), batchName);
      const everyone = await fetchCustomerList(await adminSession());

      expect(new Set(customers.map((customer) => customer.id)).size).toBe(total);
      expect(everyone.length).toBeGreaterThanOrEqual(total);
    } finally {
      await admin.from('customers').delete().eq('full_name', batchName);
    }
  });

  it('shows nothing to a signed-in user who is not an admin', async () => {
    const { client } = await signedUpUser();
    expect(await fetchCustomerList(client)).toEqual([]);
  });
});
