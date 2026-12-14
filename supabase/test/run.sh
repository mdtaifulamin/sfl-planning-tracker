#!/usr/bin/env bash
# run.sh — tests supabase/schema.sql on a throwaway local Postgres (needs Postgres 15+ binaries).
# Usage: bash supabase/test/run.sh   → prints "ALL SCHEMA CHECKS PASSED" or the failing check.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
DIR="$(mktemp -d)"
RUNAS=""
if [ "$(id -u)" = "0" ]; then chown -R postgres "$DIR"; RUNAS="sudo -u postgres"; fi
$RUNAS "$BIN/initdb" -D "$DIR/data" -A trust -U postgres >/dev/null
$RUNAS "$BIN/pg_ctl" -D "$DIR/data" -o "-k $DIR -p 54329 -c listen_addresses=''" -l "$DIR/log" start -w >/dev/null
trap '$RUNAS "$BIN/pg_ctl" -D "$DIR/data" stop -m fast >/dev/null; rm -rf "$DIR"' EXIT
PSQL=(psql -h "$DIR" -p 54329 -U postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -c "create database t" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/stub_supabase.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../schema.sql" >/dev/null
"${PSQL[@]}" -d t -At -f "$HERE/schema_test.sql"
# the Phase 3 update script must apply cleanly on top of the schema, twice (the Phase 2 script is only for old databases: see below)
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-01-phase3.sql" >/dev/null && echo "PHASE 3 UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-01-phase3.sql" >/dev/null
# the Shipments update script must also apply on top of the schema, twice
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-02-shipments.sql" >/dev/null && echo "SHIPMENTS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-02-shipments.sql" >/dev/null
# the Shipment sheet update script too, twice
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-03-shipment-sheet.sql" >/dev/null && echo "SHIPMENT SHEET UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-03-shipment-sheet.sql" >/dev/null
# the Forecast update script too, twice
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-04-forecast.sql" >/dev/null && echo "FORECAST UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-04-forecast.sql" >/dev/null
# the Line edits update script too, twice
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-05-line-edits.sql" >/dev/null && echo "LINE EDITS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-05-line-edits.sql" >/dev/null
# the Slim log update script too, twice
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-06-slim-log.sql" >/dev/null && echo "SLIM LOG UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-06-slim-log.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-07-sewing-notes.sql" >/dev/null && echo "SEWING NOTES UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-07-sewing-notes.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-08-removed-fabrics.sql" >/dev/null && echo "REMOVED FABRICS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-08-removed-fabrics.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-09-sewing-lines.sql" >/dev/null && echo "SEWING LINES UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-09-sewing-lines.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-10-fabric-date-range.sql" >/dev/null && echo "FABRIC DATE RANGE UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-10-fabric-date-range.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-11-fabric-cell-notes.sql" >/dev/null && echo "FABRIC CELL NOTES UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-11-fabric-cell-notes.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-12-user-roles.sql" >/dev/null && echo "USER ROLES UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-12-user-roles.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-13-sap-consumption.sql" >/dev/null && echo "SAP CONSUMPTION UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-13-sap-consumption.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-14-balance-adjust.sql" >/dev/null && echo "BALANCE ADJUST UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-14-balance-adjust.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-15-indexes.sql" >/dev/null && echo "INDEXES UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-15-indexes.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-16-style-ok.sql" >/dev/null && echo "STYLE OK UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-16-style-ok.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-17-app-settings.sql" >/dev/null && echo "APP SETTINGS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-17-app-settings.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-18-routine.sql" >/dev/null && echo "ROUTINE UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-18-routine.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-19-preproduction.sql" >/dev/null && echo "PREPRODUCTION UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-19-preproduction.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-21-store-stock.sql" >/dev/null && echo "STORE STOCK UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-21-store-stock.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-22-custom-reports.sql" >/dev/null && echo "CUSTOM REPORTS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-22-custom-reports.sql" >/dev/null
"${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-23-tab-access.sql" >/dev/null && echo "TAB ACCESS UPDATE SCRIPT OK (run twice)" && "${PSQL[@]}" -d t -f "$HERE/../updates/2026-12-23-tab-access.sql" >/dev/null
# and on a database created from the original Phase 1 schema (what is live)
"${PSQL[@]}" -c "create database old" >/dev/null
sed '/^create role/d' "$HERE/stub_supabase.sql" | "${PSQL[@]}" -d old >/dev/null   # roles are cluster-wide, already created
"${PSQL[@]}" -d old -f "$HERE/schema_phase1.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-11-30-phase2.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-01-phase3.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-02-shipments.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-03-shipment-sheet.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-03-shipment-sheet.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-04-forecast.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-04-forecast.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-05-line-edits.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-05-line-edits.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-07-sewing-notes.sql" >/dev/null
# on the old database the log is full of old-format rows: the clean-up must keep only real changes/deletes and the new trigger must apply
"${PSQL[@]}" -d old -c "insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@sfl') on conflict do nothing" >/dev/null
"${PSQL[@]}" -d old -c "insert into buyers (name) values ('B1')" >/dev/null
"${PSQL[@]}" -d old -c "update buyers set name = 'B1' where name = 'B1'; update buyers set name = 'B2' where name = 'B1'" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-06-slim-log.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-06-slim-log.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB SLIM LOG: ' || count(*) || ' rows left (expect 1: the real change)' from activity_log"
"${PSQL[@]}" -d old -At -c "select 'OLD DB LINE EDITS: ' || count(*) from information_schema.tables where table_name = 'line_edits'"
"${PSQL[@]}" -d old -At -c "select 'OLD DB FORECAST: ' || count(*) from information_schema.tables where table_name in ('shipped_uploads','shipped_qty','shipped_column_maps','shipped_style_aliases','forecast_corrections','forecast_columns','forecast_cells')"
"${PSQL[@]}" -d old -At -c "select 'OLD DB SHEET: ' || count(*) from information_schema.tables where table_name in ('shipment_line_notes','shipment_fabric_notes')"
"${PSQL[@]}" -d old -At -c "select 'OLD DB SHIPMENTS: ' || count(*) from information_schema.tables where table_name in ('shipment_uploads','shipment_plan_lines','shipment_changes')"
"${PSQL[@]}" -d old -At -c "select 'OLD DB PHASE 3: ' || count(*) from information_schema.columns where table_name='order_summary' and column_name in ('last_ihod','pos_without_pdf','ready_manual')"
"${PSQL[@]}" -d old -At -c "select 'OLD DB UPDATED: ' || count(*) from information_schema.columns where table_name='daily_progress' and column_name='sew_input_report'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-07-sewing-notes.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-08-removed-fabrics.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB REMOVED FABRICS: ' || count(*) from information_schema.routines where routine_name in ('remove_fabric','restore_fabric')"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-09-sewing-lines.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-09-sewing-lines.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB SEWING LINES: ' || count(*) from information_schema.tables where table_name = 'sewing_line_notes'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-10-fabric-date-range.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-10-fabric-date-range.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB FABRIC DATE RANGE: ' || count(*) from information_schema.columns where table_name = 'fabrics' and column_name = 'expected_from'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-11-fabric-cell-notes.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-11-fabric-cell-notes.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB FABRIC CELL NOTES: ' || count(*) from information_schema.columns where table_name = 'fabrics' and column_name in ('excess_note','leftover_note')"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-12-user-roles.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-12-user-roles.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB USER ROLES: ' || count(*) from information_schema.columns where table_name = 'profiles' and column_name = 'read_only'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-13-sap-consumption.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-13-sap-consumption.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB SAP CONSUMPTION: ' || count(*) from information_schema.tables where table_name = 'sap_consumption'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-14-balance-adjust.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-14-balance-adjust.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB BALANCE ADJUST: ' || count(*) from information_schema.columns where table_name = 'shipment_fabric_notes' and column_name = 'balance_adjust'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-17-app-settings.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-17-app-settings.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB APP SETTINGS: ' || count(*) from information_schema.tables where table_name = 'app_settings'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-18-routine.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-18-routine.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB ROUTINE TABLES: ' || count(*) from information_schema.tables where table_name in ('routine_tasks','routine_ticks')"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-19-preproduction.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-19-preproduction.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB PREPRODUCTION: ' || count(*) from information_schema.tables where table_name in ('preproduction','pp_style_list')"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-21-store-stock.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-21-store-stock.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB STORE STOCK: ' || count(*) from information_schema.tables where table_name = 'store_stock'"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-22-custom-reports.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-22-custom-reports.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB CUSTOM REPORTS: ' || count(*) from information_schema.columns where (table_name = 'custom_reports' and column_name = 'recipe') or (table_name = 'profiles' and column_name = 'can_build_reports')"
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-23-tab-access.sql" >/dev/null
"${PSQL[@]}" -d old -f "$HERE/../updates/2026-12-23-tab-access.sql" >/dev/null
"${PSQL[@]}" -d old -At -c "select 'OLD DB TAB ACCESS: ' || count(*) from information_schema.columns where table_name = 'profiles' and column_name = 'tab_access'"
