import { describe, it, expect } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { SUPABASE_URL, ANON_KEY } from './env';
import { admin, adminSession } from './helpers';

// Regression for the self-promotion hole (migration 20261204150000_profiles_role_lockdown):
// a signed-up user could PATCH their own profiles.role to 'admin' with the public anon key.

async function signedUpUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `role-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`sign-in failed: ${signInError.message}`);
  return { client, userId: data.user.id };
}

async function roleOf(userId: string): Promise<string> {
  const { data, error } = await admin.from('profiles').select('role').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return data.role as string;
}

describe('profiles.role cannot be self-assigned', () => {
  it('refuses a signed-in user promoting themselves to admin', async () => {
    const { client, userId } = await signedUpUser();

    const { error } = await client.from('profiles').update({ role: 'admin' }).eq('id', userId);

    expect(error).not.toBeNull();
    expect(await roleOf(userId)).toBe('user');
    const { data: isAdmin } = await client.rpc('is_admin');
    expect(isAdmin).toBe(false);
  });

  it('refuses inserting a profile row with a role', async () => {
    const { client } = await signedUpUser();

    const { error } = await client
      .from('profiles')
      .insert({ id: randomUUID(), role: 'admin' });

    expect(error).not.toBeNull();
  });

  it('gives anonymous callers no write access to profiles', async () => {
    const { userId } = await signedUpUser();
    const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });

    await anon.from('profiles').update({ role: 'admin' }).eq('id', userId);

    expect(await roleOf(userId)).toBe('user');
  });

  it('still lets a user edit their own name and phone', async () => {
    const { client, userId } = await signedUpUser();

    const { error } = await client
      .from('profiles')
      .update({ full_name: 'בודק', phone: '0500000000' })
      .eq('id', userId);

    expect(error).toBeNull();
    const { data } = await admin.from('profiles').select('full_name').eq('id', userId).single();
    expect(data?.full_name).toBe('בודק');
  });

  it('still lets the service role promote a user (admin bootstrap)', async () => {
    const { userId } = await signedUpUser();

    const { error } = await admin.from('profiles').update({ role: 'admin' }).eq('id', userId);

    expect(error).toBeNull();
    expect(await roleOf(userId)).toBe('admin');
  });

  it('keeps existing admins working', async () => {
    const client = await adminSession();

    const { data: isAdmin } = await client.rpc('is_admin');

    expect(isAdmin).toBe(true);
  });
});
