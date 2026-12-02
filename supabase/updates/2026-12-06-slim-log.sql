-- Slim change log. The log used to keep a full JSON copy of every inserted / changed / deleted row (it was ~90% of the database).
-- Now: inserts are not logged (imports and uploads no longer fill it), a change keeps only the fields that really changed
-- (a save that changes nothing is not logged), a delete keeps who/when and the row id. Who and when of the latest change stay
-- on every row (updated_by / updated_at). Old log rows are trimmed to the last 90 days by trim_activity_log().
-- Safe to run twice. Run it once in Supabase -> SQL Editor.

create or replace function log_change() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; od jsonb := '{}'::jsonb; nd jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then return null; end if;
  if tg_op = 'DELETE' then
    o := to_jsonb(old);
    insert into activity_log (table_name, row_id, action, user_id) values (tg_table_name, coalesce(o->>'id', o->>'user_id'), 'delete', auth.uid());
    return null;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  for k in select jsonb_object_keys(n) loop
    if k in ('updated_at', 'updated_by') then continue; end if;
    if o->k is distinct from n->k then od := od || jsonb_build_object(k, o->k); nd := nd || jsonb_build_object(k, n->k); end if;
  end loop;
  if nd = '{}'::jsonb then return null; end if;
  insert into activity_log (table_name, row_id, action, old, new, user_id) values (tg_table_name, coalesce(n->>'id', n->>'user_id'), 'update', od, nd, auth.uid());
  return null;
end $$;

-- the app calls this when Settings opens; it only removes log rows older than the days given (at least 30)
create or replace function trim_activity_log(keep_days integer default 90) returns bigint language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  delete from activity_log where at < now() - make_interval(days => greatest(coalesce(keep_days, 90), 30));
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function trim_activity_log(integer) to authenticated;

-- one-time clean-up: keep only real changes and deletes of the last 90 days (without the big copies), then TRUNCATE to give the space back
drop table if exists activity_log_keep;
create table activity_log_keep as
  select table_name, row_id, action,
         case when action = 'delete' then null else old end as old,
         case when action = 'delete' then null else new end as new,
         user_id, at
  from activity_log
  where at >= now() - interval '90 days'
    and action <> 'insert'
    and (action = 'delete' or (old - 'updated_at' - 'updated_by') is distinct from (new - 'updated_at' - 'updated_by'));
truncate activity_log;
insert into activity_log (table_name, row_id, action, old, new, user_id, at) select table_name, row_id, action, old, new, user_id, at from activity_log_keep;
drop table activity_log_keep;
