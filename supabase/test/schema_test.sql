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
  if (select count(*) from activity_log where table_name = 'fabrics') <> 1 then
    raise exception 'activity_log should have only the update for fabrics (inserts are not logged)'; end if;
  if (select (old->>'leftover')::numeric from activity_log where table_name = 'fabrics' and action = 'update') <> 0 then
    raise exception 'old value not logged'; end if;
  if (select (new->>'leftover')::numeric from activity_log where table_name = 'fabrics' and action = 'update') <> 10 then
    raise exception 'new value not logged'; end if;
  if (select old ? 'material' from activity_log where table_name = 'fabrics' and action = 'update') then
    raise exception 'log should keep only the changed fields'; end if;
end $$;

-- slim log: a save that changes nothing is not logged; a delete keeps who/when and the row id only; trim keeps recent rows
update fabrics set leftover = 10 where material = 'M1';
do $$ begin
  if (select count(*) from activity_log where table_name = 'fabrics') <> 1 then raise exception 'an unchanged save must not be logged'; end if;
end $$;
reset role;
insert into activity_log (table_name, row_id, action, at) values ('x', '1', 'update', now() - interval '200 days'), ('x', '2', 'update', now() - interval '10 days');
do $$ begin
  if trim_activity_log(90) <> 1 then raise exception 'trim should remove only the old row'; end if;
  if trim_activity_log(1) <> 0 then raise exception 'trim keeps at least 30 days'; end if;
end $$;
delete from activity_log where table_name = 'x';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);

-- Shipments (step 1): item type defaults to Polo; planners can write plan lines/uploads/changes but not delete them
do $$ begin
  if (select item_type from styles limit 1) <> 'Polo' then raise exception 'item_type default should be Polo'; end if;
end $$;
update fabrics set expected_delivery = '2026-11-25' where material = 'M1';
insert into shipment_uploads (file_name, line_count) values ('plan.xls', 1);
insert into shipment_plan_lines (po_no, item_no, seq, so_no, order_qty, proposed_ihod, last_upload_id)
  select 'P1', '00010', 1, '30003525', 100, '2026-12-08', id from shipment_uploads;
update shipment_plan_lines set removed_at = now() where po_no = 'P1';
insert into shipment_changes (upload_id, po_no, item_no, seq, field, old_value, new_value)
  select id, 'P1', '00010', 1, 'proposedIhod', '2026-12-08', '2027-01-04' from shipment_uploads;
do $$ begin
  if (select expected_delivery from fabrics where material = 'M1') <> date '2026-11-25' then raise exception 'expected_delivery not saved'; end if;
  begin
    delete from shipment_plan_lines;
    if (select count(*) from shipment_plan_lines) = 0 then raise exception 'planner deleted plan lines'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- Shipment sheet (part A): planners type notes per shipment line and per fabric row, can clear a correction (delete), and set a merchandiser name
insert into shipment_line_notes (po_no, item_no, seq, scan_qty, tr, line_number, remarks) values ('P1', '00010', 1, 40, 'TR1', '12', 'hold');
update shipment_line_notes set short_qty = 5 where po_no = 'P1';
insert into shipment_fabric_notes (po_no, item_no, seq, fabric_id, cutting_status, override_field, override_value, reason)
  select 'P1', '00010', 1, id, 'Cutting ok', 'received', 0, 'stock found' from fabrics where material = 'M1';
update styles set merchandiser = 'Mr. Khalil';
do $$ begin
  if (select short_qty from shipment_line_notes where po_no = 'P1') <> 5 then raise exception 'line note update failed'; end if;
  if (select override_value from shipment_fabric_notes where po_no = 'P1') <> 0 then raise exception 'override 0 not stored'; end if;
  if (select merchandiser from styles limit 1) <> 'Mr. Khalil' then raise exception 'merchandiser not saved'; end if;
end $$;
delete from shipment_fabric_notes;
delete from shipment_line_notes;
do $$ begin
  if (select count(*) from shipment_fabric_notes) <> 0 then raise exception 'planner could not clear a fabric note'; end if;
  if (select count(*) from shipment_line_notes) <> 0 then raise exception 'planner could not delete a line note'; end if;
end $$;

-- Forecast: planners upload shipped rows (replace by date), keep column maps and style aliases, correct a PO, and add shared columns
insert into shipped_uploads (file_name, date_from, date_to, row_count) values ('shipped.xlsx', '2026-12-01', '2026-12-02', 2);
insert into shipped_qty (upload_id, ship_date, po_no, so_no, file_style, shipped_qty, excess_qty, short_qty)
  select id, '2026-12-01', 'P1', '30003525', 'Paddy Pro', 1200, 20, 0 from shipped_uploads;
insert into shipped_column_maps (signature, mapping) values ('date|po|qty', '{"date":0,"po":1,"shipped":2}');
insert into shipped_style_aliases (file_style, style_name) values ('gbgoal', 'GOAL BODYMAP');
insert into forecast_corrections (po_no, shipped_qty, reason) values ('P1', 1180, 'file counted a return twice');
insert into forecast_columns (name, kind, formula, position) values ('Value left', 'formula', '=[Balance]*[Price/pcs]', 1), ('Remark', 'text', null, 2);
insert into forecast_cells (column_id, style_name, value) select id, 'PADDY PRO', 'hold' from forecast_columns where kind = 'text';
do $$ begin
  if (select count(*) from shipped_qty) <> 1 then raise exception 'shipped rows not stored'; end if;
  if (select mapping->>'shipped' from shipped_column_maps) <> '2' then raise exception 'column map not stored'; end if;
  if (select count(*) from forecast_cells) <> 1 then raise exception 'forecast cell not stored'; end if;
end $$;
delete from shipped_qty;
delete from forecast_columns;

-- Line edits: a planner's colour-code edit is stored once per style + PO + colour + field, and goes with the style
insert into line_edits (style_id, po_no, color_label, field, value, reason)
  select id, 'P1', '069(AR 330-170)', 'color_code', '069', 'SAP label has no code' from styles where sap_name = 'PADDY PROX6736';
do $$ begin
  if (select count(*) from line_edits) <> 1 then raise exception 'line edit not stored'; end if;
  begin
    insert into line_edits (style_id, po_no, color_label, field, value, reason) select style_id, 'P1', 'x', 'qty', '1', 'r' from line_edits;
    raise exception 'a non-editable field was accepted';
  exception when check_violation then null; end;
end $$;
do $$ begin
  if (select count(*) from shipped_qty) <> 0 then raise exception 'planner could not replace shipped rows'; end if;
  if (select count(*) from forecast_cells) <> 0 then raise exception 'cells did not follow their column'; end if;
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
-- shipments: admin may delete plan lines
delete from shipment_plan_lines;
do $$ begin
  if (select count(*) from shipment_plan_lines) <> 0 then raise exception 'admin could not delete plan lines'; end if;
end $$;
update sales_orders set ready_manual = true where so_no = '30003525';
-- Sewing notes: one row per style + colour + week, only valid marks, and they go with the style
insert into sewing_notes (style_id, color_code, week, remarks) select id, '001', '', 'wait for trims' from styles where sap_name = 'PADDY PROX6736';
insert into sewing_notes (style_id, color_code, week, mark) select id, '001', '2026-12-28', 'ok' from styles where sap_name = 'PADDY PROX6736';
do $$ begin
  if (select count(*) from sewing_notes) <> 2 then raise exception 'sewing notes not stored'; end if;
  begin
    insert into sewing_notes (style_id, color_code, week, mark) select style_id, '001', '2027-01-04', 'maybe' from sewing_notes limit 1;
    raise exception 'a bad mark was accepted';
  exception when check_violation then null; end;
  begin
    insert into sewing_notes (style_id, color_code, week, mark) select style_id, '001', '2026-12-28', 'not' from sewing_notes limit 1;
    raise exception 'a duplicate week row was accepted';
  exception when unique_violation then null; end;
end $$;

-- Removing a fabric line keeps it for 15 days: its receipts come back with it; after 15 days it cannot be restored
insert into fabric_receipts (fabric_id, posting_date, qty) select id, '2026-12-01', 50 from fabrics order by material limit 1;
select set_config('app.fid', (select id::text from fabrics order by material limit 1), false);
select set_config('app.nfab', (select count(*)::text from fabrics), false);
select set_config('app.rid', remove_fabric(current_setting('app.fid')::uuid)::text, false);
do $$ begin
  if (select count(*) from fabrics) <> current_setting('app.nfab')::int - 1 then raise exception 'fabric line was not removed'; end if;
  if (select count(*) from fabric_receipts where fabric_id = current_setting('app.fid')::uuid) <> 0 then raise exception 'receipts stayed after removal'; end if;
  if (select count(*) from removed_fabrics) <> 1 then raise exception 'removal not kept'; end if;
end $$;
select restore_fabric(current_setting('app.rid')::uuid);
do $$ begin
  if (select count(*) from fabrics) <> current_setting('app.nfab')::int then raise exception 'fabric line not restored'; end if;
  if (select coalesce(sum(qty), 0) from fabric_receipts where fabric_id = current_setting('app.fid')::uuid) <> 50 then raise exception 'receipts not restored'; end if;
  if (select count(*) from removed_fabrics) <> 0 then raise exception 'removal row stayed after restore'; end if;
  begin perform restore_fabric(current_setting('app.rid')::uuid); raise exception 'restored twice';
  exception when others then if sqlerrm = 'restored twice' then raise; end if; end;
end $$;
select set_config('app.rid', remove_fabric(current_setting('app.fid')::uuid)::text, false);
reset role; update removed_fabrics set removed_at = now() - interval '16 days'; set role authenticated;   -- the app itself cannot age a row
-- Sewing line notes: one row per style + colour + PO + item, valid marks only, no negative input
insert into sewing_line_notes (style_id, color_code, po_no, item_no, sew_input, remarks1, remarks2, mark) select id, '001', '4901', '00010', 120, 'a', 'b', 'ok' from styles where sap_name = 'PADDY PROX6736';
do $$ begin
  if (select count(*) from sewing_line_notes) <> 1 then raise exception 'sewing line note not stored'; end if;
  begin insert into sewing_line_notes (style_id, color_code, po_no, item_no, mark) select style_id, '001', '4901', '00020', 'maybe' from sewing_line_notes; raise exception 'a bad line mark was accepted';
  exception when check_violation then null; end;
  begin insert into sewing_line_notes (style_id, color_code, po_no, item_no, sew_input) select style_id, '001', '4901', '00020', -1 from sewing_line_notes; raise exception 'a negative line input was accepted';
  exception when check_violation then null; end;
  begin insert into sewing_line_notes (style_id, color_code, po_no, item_no) select style_id, '001', '4901', '00010' from sewing_line_notes; raise exception 'a duplicate line row was accepted';
  exception when unique_violation then null; end;
end $$;
-- Read-only users can look but not write; admins and normal planners can; nobody can make themselves read-write again from the app
reset role; update profiles set read_only = true where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  if (select count(*) from sales_orders) < 1 then raise exception 'a read-only user cannot read'; end if;
  begin insert into buyers (name) values ('READONLY TEST'); raise exception 'a read-only user could insert';
  exception when insufficient_privilege then null; end;
  begin update buyers set last_country = 'X' where name = 'HUGO BOSS'; raise exception 'a read-only user could update';
  exception when insufficient_privilege then null; end;
  begin delete from buyers where name = 'HUGO BOSS'; raise exception 'a read-only user could delete';
  exception when insufficient_privilege then null; end;
  begin insert into sap_consumption (style_name, material, qty_per_dozen) values ('RO', '1', 1); raise exception 'a read-only user could add SAP consumption';
  exception when insufficient_privilege then null; end;
  if (select count(*) from pp_style_list) < 1 then raise exception 'a read-only user cannot read the pre-production list'; end if;
  begin insert into preproduction (style_id, operations) select id, 'RO' from styles limit 1; raise exception 'a read-only user could write pre-production';
  exception when insufficient_privilege then null; end;
  begin insert into store_stock (row_no, material, qty) values (1, 'RO', 1); raise exception 'a read-only user could change store stock';
  exception when insufficient_privilege then null; end;
  begin update profiles set read_only = false where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'a read-only user lifted their own limit';
  exception when insufficient_privilege then null; end;
  if (select read_only from profiles where user_id = '00000000-0000-0000-0000-00000000000b') is not true then raise exception 'the limit was lifted'; end if;
end $$;
reset role; update profiles set read_only = true where user_id = '00000000-0000-0000-0000-00000000000a';   -- an admin is never held back, even with the flag set
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin insert into buyers (name) values ('ADMIN CAN WRITE'); delete from buyers where name = 'ADMIN CAN WRITE'; end $$;
reset role; update profiles set read_only = false where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin insert into buyers (name) values ('PLANNER CAN WRITE'); delete from buyers where name = 'PLANNER CAN WRITE'; end $$;

-- ───── Tab access (2026-12-23): per-group levels. B = planner. NULL tab_access = the old behaviour; custom access limits WRITES per table (reads are not limited) ─────
do $$ begin
  if group_level('planning') <> 'edit' or group_level('shipping') <> 'edit' then raise exception 'no custom access should follow the role (edit)'; end if;
  if not can_write_table('shipment_uploads') or not can_write_table('store_stock') then raise exception 'no custom access should write every table'; end if;
end $$;
reset role; update profiles set read_only = true where user_id = '00000000-0000-0000-0000-00000000000b'; set role authenticated;
do $$ begin if group_level('shipping') <> 'view' or can_write_table('shipment_uploads') then raise exception 'a read-only role with no custom access should be view everywhere'; end if; end $$;
reset role; update profiles set read_only = false where user_id = '00000000-0000-0000-0000-00000000000b';
insert into shipment_uploads (file_name) values ('TA admin row'); insert into forecast_columns (name, kind) values ('TA col', 'text'); insert into fabrics (style_id, material, required) select id, 'TA fabric', 1 from styles limit 1;   -- rows to try to change (inserted as the superuser)
update profiles set tab_access = '{"planning":"edit","shipping":"view"}' where user_id = '00000000-0000-0000-0000-00000000000b';
do $$ begin begin update profiles set tab_access = '{"bogus":"edit"}' where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'an unknown group was accepted';
  exception when check_violation then null; end;
  begin update profiles set tab_access = '{"planning":"admin"}' where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'an unknown level was accepted';
  exception when check_violation then null; end;
  begin update profiles set tab_access = '["planning"]' where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'a list was accepted';
  exception when check_violation then null; end; end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare n int; begin   -- Planning = edit, Shipping = view, the rest = none
  if group_level('planning') <> 'edit' or group_level('shipping') <> 'view' or group_level('uploads') <> 'none' or group_level('preproduction') <> 'none' then raise exception 'wrong group levels'; end if;
  insert into sap_consumption (style_name, material, qty_per_dozen) values ('TA', '1', 1); delete from sap_consumption where style_name = 'TA';   -- Planning table: allowed
  update styles set merchandiser = 'TA' where sap_name = 'PADDY PROX6736';                                                                       -- styles: Planning OR Shipping, Planning is edit
  begin update shipment_uploads set line_count = 5; raise exception 'a Shipping view user updated a shipments table'; exception when insufficient_privilege then null; end;
  begin insert into shipment_uploads (file_name) values ('TA'); raise exception 'a Shipping view user inserted into a shipments table'; exception when insufficient_privilege then null; end;
  begin delete from forecast_columns; raise exception 'a Shipping view user deleted from a forecast table'; exception when insufficient_privilege then null; end;
  begin insert into store_stock (row_no, material, qty) values (1, 'TA', 1); raise exception 'a user with no Fabric & Store access wrote store stock'; exception when insufficient_privilege then null; end;
  begin insert into fabric_receipts (fabric_id, posting_date, qty) select id, current_date, 1 from fabrics limit 1; raise exception 'a user with no Uploads / Fabric & Store access wrote receipts'; exception when insufficient_privilege then null; end;
  begin insert into preproduction (style_id, operations) select id, 'TA' from styles limit 1; raise exception 'a user with no Pre-production access wrote it'; exception when insufficient_privilege then null; end;
  select count(*) into n from shipment_uploads; if n < 1 then raise exception 'reads are not limited: the view user should still read the table'; end if;
  select count(*) into n from store_stock; select count(*) into n from preproduction;   -- a None group is still readable by the database (hidden in the app only)
  begin update profiles set tab_access = null where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'a user lifted their own tab access';
  exception when insufficient_privilege then null; end;
  begin update profiles set is_admin = true where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'a user made themselves admin';
  exception when insufficient_privilege then null; end;
  update profiles set name = name where user_id = '00000000-0000-0000-0000-00000000000b';   -- their own name is still theirs
end $$;
-- the guard trigger holds even when a column grant is widened by mistake
reset role; grant update (tab_access, read_only) on profiles to authenticated; set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  begin update profiles set tab_access = null where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'the guard trigger did not stop a self change';
  exception when insufficient_privilege then if sqlerrm not like 'Only an admin%' then raise exception 'not the guard trigger: %', sqlerrm; end if; end;
  begin update profiles set read_only = true where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'the guard trigger did not stop read_only';
  exception when insufficient_privilege then if sqlerrm not like 'Only an admin%' then raise exception 'not the guard trigger: %', sqlerrm; end if; end;
end $$;
reset role; revoke update (tab_access, read_only) on profiles from authenticated;
-- Shipping = edit and Planning = none: the other way round
update profiles set tab_access = '{"shipping":"edit","fabric_store":"view"}' where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  insert into shipment_uploads (file_name) values ('TA shipping'); update shipment_uploads set line_count = 7 where file_name = 'TA shipping'; delete from forecast_columns;   -- (shipments tables: only an admin deletes)
  update styles set merchandiser = 'TA2' where sap_name = 'PADDY PROX6736';   -- styles is also a Shipping table (Shipments sheet)
  begin insert into sap_consumption (style_name, material, qty_per_dozen) values ('TA', '1', 1); raise exception 'a user with no Planning access wrote a Planning table'; exception when insufficient_privilege then null; end;
  begin insert into store_stock (row_no, material, qty) values (1, 'TA', 1); raise exception 'a Fabric & Store view user wrote store stock'; exception when insufficient_privilege then null; end;
  begin insert into buyers (name) values ('TA'); null; exception when insufficient_privilege then raise exception 'a user with Edit somewhere should write an unlisted table'; end;
  delete from buyers where name = 'TA';
end $$;
-- everything None: cannot write anything, can still look (the database does not hide reads)
reset role; update profiles set tab_access = '{}' where user_id = '00000000-0000-0000-0000-00000000000b'; set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  if can_write() or can_write_table('buyers') then raise exception 'all None should write nothing'; end if;
  begin insert into buyers (name) values ('TA'); raise exception 'all None wrote a buyer'; exception when insufficient_privilege then null; end;
  if (select count(*) from sales_orders) < 1 then raise exception 'all None should still read'; end if;
end $$;
-- an admin with a stray tab_access is still an admin (admins change tab_access through the admin-users function, which has no app user)
reset role; update profiles set tab_access = '{}' where user_id = '00000000-0000-0000-0000-00000000000a'; set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  if group_level('shipping') <> 'edit' or not can_write_table('shipment_uploads') then raise exception 'an admin must always have everything'; end if;
end $$;
-- every table of the mapping is guarded by the write trigger
do $$ declare missing text; begin
  select string_agg(m.table_name, ', ') into missing from tab_group_tables m
   where not exists (select 1 from information_schema.triggers t where t.event_object_table = m.table_name and t.trigger_name = 'aa_read_only');
  if missing is not null then raise exception 'tables in tab_group_tables without the write trigger: %', missing; end if;
end $$;
-- back to the plain planner for the rest of the checks
reset role; update profiles set tab_access = null where user_id in ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a'); delete from shipment_uploads; delete from forecast_columns; delete from fabrics where material = 'TA fabric';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare sid uuid; begin   -- a planner fills pre-production after the PP meeting; the list shows every style with SO and buyer
  select style_id into sid from pp_style_list where so_no = '30003525' and sap_name = 'PADDY PROX6736';
  if sid is null then raise exception 'style missing from pp_style_list'; end if;
  insert into preproduction (style_id, sample_approval, pp_date, operations) values (sid, 'Approved', '2026-11-24', 'Emb')
    on conflict (style_id) do update set operations = excluded.operations;
  if (select operations from preproduction where style_id = sid) <> 'Emb' then raise exception 'pre-production not saved'; end if;
  if (select buyer from pp_style_list where style_id = sid) <> 'HUGO BOSS' then raise exception 'buyer missing in pp_style_list'; end if;
end $$;
do $$ begin   -- the store's stock file replaces yesterday's rows; a remark picked by hand is kept on its row
  insert into store_stock (report_date, file_name, row_no, material, description, so_no, so_item, batch, unit, qty, style)
    values ('2026-12-07', 'Running Stock.xlsx', 26, '1500090040', 'SD L/P/PIQUE 180 (002 BLACK)', '30003470', '169', 'B1', 'KG', 22.5, 'PADDY PRO-9102');
  update store_stock set remark = 'SFL-2' where material = '1500090040';
  if (select remark from store_stock where material = '1500090040') <> 'SFL-2' then raise exception 'store stock remark not saved'; end if;
  delete from store_stock;
  if exists (select 1 from store_stock) then raise exception 'store stock not cleared'; end if;
end $$;
do $$ begin
  insert into sap_consumption (style_name, material, unit, qty_per_dozen) values ('DERESO222', '1500082725', 'KG', 3.243);
  begin insert into sap_consumption (style_name, material, qty_per_dozen) values ('DERESO222', '1500082725', 1); raise exception 'the same style + material twice';
  exception when unique_violation then null; end;
  begin insert into sap_consumption (style_name, material, qty_per_dozen) values ('X', '2', -1); raise exception 'negative consumption accepted';
  exception when check_violation then null; end;
  delete from sap_consumption where style_name = 'DERESO222';
end $$;
do $$ declare t uuid; begin   -- a planner keeps their own routine and ticks, reads the team routine, cannot change it
  insert into routine_tasks (title, days) values ('Upload daily cutting', array[6,0,1]) returning id into t;
  insert into routine_ticks (task_id, week, day) values (t, '2026-12-05', 6);
  if (select count(*) from routine_ticks where task_id = t) <> 1 then raise exception 'tick not saved'; end if;
  begin insert into routine_tasks (owner, title, days) values (null, 'Team task', array[0]); raise exception 'a planner wrote the team routine';
  exception when insufficient_privilege then null; end;
  begin insert into routine_tasks (title, days) values ('Bad', array[9]); raise exception 'day 9 accepted';
  exception when check_violation then null; end;
end $$;
do $$ begin   -- a planner (not admin) reads the shared settings but cannot change the shipment week start
  perform * from app_settings;
  begin insert into app_settings (key, value) values ('ship_week_start', '6'); raise exception 'a planner changed the week start';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);   -- back to the admin for the checks below
do $$ begin   -- the admin writes the team routine and does not see the planner's own tasks
  insert into routine_tasks (owner, title, days) values (null, 'Team: check Today screen', array[6,0,1,2,3,4]);
  if exists (select 1 from routine_tasks where title = 'Upload daily cutting') then raise exception 'admin sees a planner''s own routine'; end if;
  if (select count(*) from routine_tasks where owner is null) <> 1 then raise exception 'team routine not saved'; end if;
end $$;
do $$ begin   -- the admin sets it; only 0..6 accepted
  insert into app_settings (key, value) values ('ship_week_start', '6') on conflict (key) do update set value = excluded.value;
  if (select (value)::int from app_settings where key = 'ship_week_start') <> 6 then raise exception 'week start not saved'; end if;
  begin update app_settings set value = '9' where key = 'ship_week_start'; raise exception 'week start 9 accepted';
  exception when check_violation then null; end;
  delete from app_settings where key = 'ship_week_start';
end $$;
do $$ begin
  begin perform restore_fabric(current_setting('app.rid')::uuid); raise exception 'restored after 15 days';
  exception when others then if sqlerrm = 'restored after 15 days' then raise; end if; end;
end $$;

-- Custom reports: only ticked (or admin) users build; a report is seen by its owner, the people it is shared with (≤ 50) and admins;
-- only an admin moves a report to another owner; every save bumps the version. A = admin, B = ticked planner, C = ticked planner, D = read-only (ticked).
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000c', 'c@sfl'), ('00000000-0000-0000-0000-00000000000d', 'viewer@sfl');
update profiles set can_build_reports = true where user_id in ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d');
update profiles set read_only = true where user_id = '00000000-0000-0000-0000-00000000000d';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare r uuid; v int; begin
  if not can_build() then raise exception 'a ticked planner cannot build'; end if;
  begin update profiles set can_build_reports = false where user_id = '00000000-0000-0000-0000-00000000000b'; raise exception 'a planner changed their own build tick';
  exception when insufficient_privilege then null; end;
  insert into custom_reports (tab, title, recipe) values ('shipments', 'Open qty by week', '{"v":1,"blocks":[]}') returning id, version into r, v;
  if v <> 1 or (select owner from custom_reports where id = r) <> '00000000-0000-0000-0000-00000000000b' then raise exception 'new report: owner or version wrong'; end if;
  update custom_reports set title = 'Open qty by ship week' where id = r;
  if (select version from custom_reports where id = r) <> 2 then raise exception 'version did not bump on update'; end if;
  update custom_reports set version = 1, recipe = '{"v":1,"blocks":[{"id":"b1"}]}' where id = r;
  if (select version from custom_reports where id = r) <> 3 then raise exception 'a client could set the version'; end if;
  if (select updated_by from custom_reports where id = r) <> '00000000-0000-0000-0000-00000000000b' then raise exception 'updated_by not stamped'; end if;
  begin update custom_reports set owner = '00000000-0000-0000-0000-00000000000c' where id = r; raise exception 'a non-admin changed the owner';
  exception when insufficient_privilege then null; end;
  if (select owner from custom_reports where id = r) <> '00000000-0000-0000-0000-00000000000b' then raise exception 'owner changed'; end if;
  begin insert into custom_reports (tab, title, recipe, shared_with) select 'orders', 'Too wide', '{"v":1}', array_agg(gen_random_uuid()) from generate_series(1, 51); raise exception '51 shared ids accepted';
  exception when check_violation then null; end;
  insert into custom_reports (tab, title, recipe, shared_with) select 'orders', 'Fifty', '{"v":1}', array_agg(gen_random_uuid()) from generate_series(1, 50);
  begin insert into custom_reports (tab, title, recipe) values ('orders', 'Fifty', '{"v":1}'); raise exception 'same name twice on one tab';
  exception when unique_violation then null; end;
  begin insert into custom_reports (tab, title, recipe) values ('nowhere', 'X', '{"v":1}'); raise exception 'unknown tab accepted';
  exception when check_violation then null; end;
  begin insert into custom_reports (tab, title, recipe) values ('orders', '   ', '{"v":1}'); raise exception 'blank title accepted';
  exception when check_violation then null; end;
  begin insert into custom_reports (tab, title, recipe) values ('orders', repeat('x', 41), '{"v":1}'); raise exception '41-letter title accepted';
  exception when check_violation then null; end;
  begin insert into custom_reports (tab, title, recipe) values ('orders', 'No v', '{"blocks":[]}'); raise exception 'recipe without v accepted';
  exception when check_violation then null; end;
  begin insert into custom_reports (tab, title, recipe) values ('orders', 'List', '[1]'); raise exception 'recipe that is not an object accepted';
  exception when check_violation then null; end;
  begin insert into custom_reports (owner, tab, title, recipe) values ('00000000-0000-0000-0000-00000000000c', 'orders', 'For C', '{"v":1}'); raise exception 'a report was made for someone else';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin   -- C is not in shared_with: sees nothing, changes nothing
  if (select count(*) from custom_reports) <> 0 then raise exception 'a non-shared user sees a report'; end if;
  update custom_reports set title = 'Hijack'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'a non-shared user changed a report'; end if;
  delete from custom_reports; get diagnostics n = row_count;
  if n <> 0 then raise exception 'a non-shared user deleted a report'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
update custom_reports set shared_with = array['00000000-0000-0000-0000-00000000000c'::uuid, '00000000-0000-0000-0000-00000000000d'::uuid] where title = 'Open qty by ship week';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin   -- shared with C: C reads it but cannot change or delete it
  if (select count(*) from custom_reports) <> 1 then raise exception 'a shared user does not see the report'; end if;
  update custom_reports set title = 'Hijack'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'a shared user changed the report'; end if;
  delete from custom_reports; get diagnostics n = row_count;
  if n <> 0 then raise exception 'a shared user deleted the report'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$ begin   -- read-only (even when ticked): reads what is shared, cannot build
  if can_build() then raise exception 'a read-only user can build'; end if;
  if (select count(*) from custom_reports) <> 1 then raise exception 'a read-only user does not see a shared report'; end if;
  begin insert into custom_reports (tab, title, recipe) values ('orders', 'RO', '{"v":1}'); raise exception 'a read-only user inserted a report';
  exception when insufficient_privilege then null; end;
end $$;
reset role; update profiles set can_build_reports = false where user_id = '00000000-0000-0000-0000-00000000000c'; set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ begin   -- unticked: cannot build
  if can_build() then raise exception 'an unticked user can build'; end if;
  begin insert into custom_reports (tab, title, recipe) values ('orders', 'Unticked', '{"v":1}'); raise exception 'an unticked user inserted a report';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ declare r uuid; v int; begin   -- the admin sees every report and may move one to another owner; the version bumps
  if (select count(*) from custom_reports) <> 2 then raise exception 'admin does not see every report'; end if;
  select id, version into r, v from custom_reports where title = 'Open qty by ship week';
  update custom_reports set owner = '00000000-0000-0000-0000-00000000000c' where id = r;
  if (select owner from custom_reports where id = r) <> '00000000-0000-0000-0000-00000000000c' then raise exception 'admin could not change the owner'; end if;
  if (select version from custom_reports where id = r) <> v + 1 then raise exception 'version did not bump on the admin update'; end if;
  delete from custom_reports;
  if exists (select 1 from custom_reports) then raise exception 'admin could not delete reports'; end if;
end $$;
delete from sales_orders where so_no = '30003525';
do $$ begin if (select count(*) from sewing_notes) <> 0 then raise exception 'sewing notes stayed behind after the style was deleted'; end if; end $$;
do $$ begin if (select count(*) from sewing_line_notes) <> 0 then raise exception 'sewing line notes stayed behind after the style was deleted'; end if; end $$;
do $$ begin
  if (select count(*) from fabrics) <> 0 then raise exception 'cascade delete failed'; end if;
end $$;
reset role;
select 'ALL SCHEMA CHECKS PASSED' as result;
