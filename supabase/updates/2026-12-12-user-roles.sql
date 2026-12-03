-- User roles: Admin, Read & write (default), Read only.
--   profiles.is_admin  = admin (as before)
--   profiles.read_only = may look at everything but change nothing
-- can_write() is what every table's insert / update / delete rule now asks. An admin can always write. Safe to run twice.
alter table profiles add column if not exists read_only boolean not null default false;

create or replace function can_write() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or not read_only from public.profiles where user_id = auth.uid()), false);
$$;

-- Inserts and updates must pass can_write() (new rows); updates and deletes also go through the aa_read_only trigger below, which gives read-only users a clear error.
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname in ('write_all', 'update_all', 'delete_all') loop
    if p.policyname = 'write_all' then
      execute format('alter policy write_all on public.%I with check (public.can_write())', p.tablename);
    elsif p.policyname = 'update_all' then
      execute format('alter policy update_all on public.%I using (true) with check (public.can_write())', p.tablename);
    else
      execute format('alter policy delete_all on public.%I using (true)', p.tablename);   -- the aa_read_only trigger below refuses read-only users with a clear message
    end if;
  end loop;
end $$;

-- A read-only user who tries to save gets a clear message (a blocked update would otherwise just do nothing).
-- Direct database work with no signed-in user (the SQL Editor, the admin-users function) is never blocked.
create or replace function enforce_can_write() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_write() then
    raise exception 'Read-only access: ask an admin to give you read/write access.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  for t in select distinct tablename from pg_policies where schemaname = 'public' and policyname = 'write_all' loop
    execute format('drop trigger if exists aa_read_only on public.%I', t);
    execute format('create trigger aa_read_only before insert or update or delete on public.%I for each row execute function public.enforce_can_write()', t);
  end loop;
end $$;
