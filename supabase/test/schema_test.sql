-- schema_test.sql — checks the rules in schema.sql: who/when stamping, change log, admin-only delete,
-- no self-promotion to admin, cascade delete. Each check raises an exception on failure.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'admin@sfl'),
                              ('00000000-0000-0000-0000-00000000000b', 'planner@sfl');
update profiles set is_admin = true where user_id = '00000000-0000-0000-0000-00000000000a';

-- act as the planner
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);

insert into sales_orders (so_no, buyer_id) select '30003525', id from buyers where name = 'HUGO BOSS';
insert into styles (so_id, sap_name) select id, 'PADDY PROX6736' from sales_orders where so_no = '30003525';
insert into fabrics (style_id, material, required) select id, 'M1', 759.26 from styles;
update fabrics set leftover = 10 where material = 'M1';

do $$ begin
  if (select updated_by from fabrics where material = 'M1') <> '00000000-0000-0000-0000-00000000000b' then
    raise exception 'updated_by not stamped'; end if;
  if (select count(*) from activity_log where table_name = 'fabrics') <> 2 then
    raise exception 'activity_log should have insert + update for fabrics'; end if;
  if (select (old->>'leftover')::numeric from activity_log where table_name = 'fabrics' and action = 'update') <> 0 then
    raise exception 'old value not logged'; end if;
end $$;

insert into sap_lines (style_id, sap_item, qty) select id, '1', 186 from styles;
insert into sap_lines (style_id, sap_item, qty) select id, '2', 121 from styles;
insert into flags (so_id, flag_key, kind) select id, 'k1', 'qty_differs' from sales_orders;
do $$ begin
  if (select total_qty from order_summary where so_no = '30003525') <> 307 then raise exception 'order_summary total_qty wrong'; end if;
  if (select open_flags from order_summary where so_no = '30003525') <> 1 then raise exception 'order_summary open_flags wrong'; end if;
  if (select buyer from order_summary) <> 'HUGO BOSS' then raise exception 'order_summary buyer wrong'; end if;
end $$;

-- planner cannot delete a sales order (RLS hides the row from delete -> 0 rows)
delete from sales_orders where so_no = '30003525';
do $$ begin
  if (select count(*) from sales_orders) <> 1 then raise exception 'planner deleted a sales order'; end if;
end $$;

-- planner cannot make themselves admin
do $$ begin
  begin
    update profiles set is_admin = true where user_id = auth.uid();
    raise exception 'planner promoted self';
  exception when insufficient_privilege then null;
  end;
end $$;

-- planner cannot write to the log directly
do $$ begin
  begin
    insert into activity_log (table_name, action) values ('x', 'y');
    raise exception 'planner wrote to activity_log';
  exception when insufficient_privilege then null;
  end;
end $$;

-- admin can delete; children cascade
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
delete from sales_orders where so_no = '30003525';
do $$ begin
  if (select count(*) from fabrics) <> 0 then raise exception 'cascade delete failed'; end if;
end $$;
reset role;
select 'ALL SCHEMA CHECKS PASSED' as result;
