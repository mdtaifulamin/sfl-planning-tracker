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

insert into sap_lines (style_id, sap_item, qty, po_no) select id, '1', 186, 'P1' from styles;
insert into sap_lines (style_id, sap_item, qty, po_no) select id, '2', 121, 'P2' from styles;
-- PO P1 has a saved PDF with 300 pcs: the PDF counts for P1, SAP still counts for P2
insert into pos (style_id, po_no) select id, 'P1' from styles;
insert into po_items (po_id, item_no) select id, '00010' from pos;
insert into po_item_qty (po_item_id, color_code, size, qty) select id, '001', 'S', 300 from po_items;
insert into flags (so_id, flag_key, kind) select id, 'k1', 'qty_differs' from sales_orders;
do $$ begin
  if (select total_qty from order_summary where so_no = '30003525') <> 421 then raise exception 'order_summary total_qty wrong'; end if;
  if (select open_flags from order_summary where so_no = '30003525') <> 1 then raise exception 'order_summary open_flags wrong'; end if;
  if (select buyer from order_summary) <> 'HUGO BOSS' then raise exception 'order_summary buyer wrong'; end if;
end $$;

-- Phase 3: ready-to-archive inputs. P2 (SAP only) has no PDF -> 1; a PDF item whose qty is all 0 (cancelled) is ignored for last_ihod
update po_items set ihod = '2026-10-20' where item_no = '00010';
insert into po_items (po_id, item_no, ihod) select id, '00020', '2026-12-30' from pos where po_no = 'P1';
insert into po_item_qty (po_item_id, color_code, size, qty) select id, '001', 'S', 0 from po_items where item_no = '00020';
do $$ begin
  if (select pos_without_pdf from order_summary where so_no = '30003525') <> 1 then raise exception 'pos_without_pdf wrong'; end if;
  if (select last_ihod from order_summary where so_no = '30003525') <> date '2026-10-20' then raise exception 'last_ihod must ignore cancelled (0 qty) items'; end if;
  if (select ready_manual from order_summary where so_no = '30003525') then raise exception 'ready_manual should default to false'; end if;
  if (select database_size()) <= 0 then raise exception 'database_size wrong'; end if;
end $$;
-- archive_log: planner may read but not write
do $$ begin
  begin
    insert into archive_log (so_no, file_name) values ('X', 'f');
    raise exception 'planner wrote archive_log';
  exception when insufficient_privilege or check_violation then null;
  end;
  if (select count(*) from archive_log) <> 0 then raise exception 'archive_log should be readable and empty'; end if;
end $$;

do $$ begin
  begin
    update sales_orders set ready_manual = true where so_no = '30003525';
    raise exception 'planner marked an SO ready';
  exception when insufficient_privilege then null;
  end;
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
insert into archive_log (so_no, buyer, styles, total_qty, file_name) values ('30003525', 'HUGO BOSS', 'PADDY PROX6736', 421, 'SO-30003525_2026-12-01.xlsx');
update archive_log set restored_at = now() where so_no = '30003525';
do $$ begin
  if (select archived_by from archive_log) <> '00000000-0000-0000-0000-00000000000a' then raise exception 'archived_by not stamped'; end if;
end $$;
update sales_orders set ready_manual = true where so_no = '30003525';
delete from sales_orders where so_no = '30003525';
do $$ begin
  if (select count(*) from fabrics) <> 0 then raise exception 'cascade delete failed'; end if;
end $$;
reset role;
select 'ALL SCHEMA CHECKS PASSED' as result;
