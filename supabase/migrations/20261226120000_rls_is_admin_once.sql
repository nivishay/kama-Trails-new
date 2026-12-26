-- RLS: evaluate is_admin() / auth.uid() once per query instead of once per row.
--
-- A bare function call in a policy runs for every row scanned. Wrapped in a scalar subquery, Postgres
-- runs it once and reuses the result (18 ms -> under 1 ms on 1,443 customers). Who may read or write
-- what does not change. Safe to run twice: already wrapped policies are skipped.

do $$
declare
  p record;
  v_using text;
  v_check text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and concat(qual, with_check) like '%is_admin()%'
      and concat(qual, with_check) not ilike '%select%is_admin()%'
  loop
    v_using := regexp_replace(p.qual, '(public\.)?is_admin\(\)', '(select public.is_admin())', 'g');
    v_using := replace(v_using, 'auth.uid()', '(select auth.uid())');
    v_check := regexp_replace(p.with_check, '(public\.)?is_admin\(\)', '(select public.is_admin())', 'g');
    v_check := replace(v_check, 'auth.uid()', '(select auth.uid())');

    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || v_using || ')', '')
      || coalesce(' with check (' || v_check || ')', '');
  end loop;
end;
$$;
