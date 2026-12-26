-- SECURITY FIX: any signed-up user could make themselves admin.
--
-- The baseline policy "profiles: update own or admin" lets a user update their own row with no
-- column restriction, and authenticated/anon held table-wide UPDATE/INSERT. So
--   PATCH /rest/v1/profiles?id=eq.<own id>  {"role":"admin"}
-- with the public anon key + the user's own JWT flipped is_admin() to true, opening every admin
-- RLS policy and admin RPC (customer PII, refunds, anonymization).
--
-- Two independent layers, so neither a future grant nor a future policy reopens it:
--   1. Privileges: anon gets nothing on profiles; authenticated may only read and update the
--      self-service columns (full_name, phone). Rows are created by the auth trigger
--      (handle_new_user, security definer), never by clients.
--   2. A trigger refuses any role change (or a non-default role on insert) unless the caller is an
--      admin or a privileged role (service_role / postgres, e.g. promote_to_admin()).

revoke all on table public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;

create or replace function public.profiles_guard_role()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- Only API callers carry an anon/authenticated JWT. Server-side code (the signup trigger run by
  -- the auth service, promote_to_admin from the SQL editor, service_role scripts) has no such
  -- claim and is trusted.
  if coalesce(auth.jwt() ->> 'role', '') not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' and new.role is distinct from 'user' and not public.is_admin() then
    raise exception 'only an admin can assign a role' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.role is distinct from old.role and not public.is_admin() then
    raise exception 'only an admin can change a role' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.profiles_guard_role() from public, anon, authenticated;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before insert or update on public.profiles
  for each row execute function public.profiles_guard_role();
