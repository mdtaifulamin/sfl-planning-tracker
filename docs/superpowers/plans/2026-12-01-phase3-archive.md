# Phase 3 — Archive, Restore, Backup, Size Meter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished SO can be flagged "Ready to archive", downloaded to the PC (Excel workbook + restore file), deleted from Supabase by the admin, listed in an Archived log, and restored from its file; plus an "Export all" workbook and a database-size meter.

**Architecture:** Pure logic in `src/lib/` (ready rule, restore-file format, workbook rows) with node tests; both data stores (`dbSupabase.js`, `dbDemo.js`) get the same new functions (parity-tested); three small pages (`archiveSo.js`, `archived.js`, size meter inside `settings.js`); one SQL update script.

**Tech Stack:** Vanilla ES modules, SheetJS (vendored), Supabase Postgres, node:test, Playwright (Python).

**Spec:** `docs/superpowers/specs/2026-11-30-planning-tracker-design.md` §12b (rule changed by the owner on 1 Dec 2026, see Global Constraints).

## Global Constraints

- **Ready rule (owner, 1 Dec 2026):** an SO is ready when EVERY PO of the SO has its PDF saved AND today is on/after (latest PO-PDF ship date + 1 calendar month). PO items whose total qty is 0 (cancelled) are ignored. SAP dates are never used. Admin may also mark ready by hand (`ready_manual`).
- Only an admin may archive, delete, restore, or mark ready (RLS + UI).
- Delete happens only after both files were downloaded in this visit AND the admin typed the SO number exactly; the archive log row is written BEFORE the delete.
- Archive file names: `SO-<so_no>_<YYYY-MM-DD>.xlsx` and `SO-<so_no>_<YYYY-MM-DD>.restore.json`.
- Restore file has `format: "sfl-planning-tracker-archive"`, `version: 1`; restore refuses an SO number that already exists.
- Free-tier database limit shown as 500 MB. No new libraries; no build step; one module per job (docs/modules.md updated).
- Database update ships as `supabase/updates/2026-12-01-phase3.sql`, re-runnable, tested on the frozen Phase 1 schema plus the Phase 2 update.

## Review Focus

- SO whose last PDF date is exactly one month ago → ready that day (boundary test); 31 Jan + 1 month = 28/29 Feb handled.
- SO with a PO that has no PDF → not ready, reason says how many POs lack a PDF.
- Restore of an SO number already in the database → refused, nothing written.
- Restore file from a different tool/version or corrupted JSON → clear error, nothing written.
- Non-admin opens the archive page → no delete/restore controls and the db call is refused.
- Archive → delete → restore gives back an SO whose `getOrder` result equals the original (round trip).

---

### Task 1: Ready-to-archive rule

**Files:** Create `src/lib/readyToArchive.js`; Test `tests/readyToArchive.test.mjs`

**Interfaces:**
- Produces: `readyToArchive({ lastIhod: string|null, posWithoutPdf: number, readyManual: boolean }, today: string /* YYYY-MM-DD */) -> { ready: boolean, reason: string, readyOn: string|null }`; also `addMonths(iso: string, n: number) -> string`.

- [ ] **Step 1: Write failing tests** — `addMonths('2026-01-31',1) === '2026-02-28'`; ready false with reason containing "2 POs" when `posWithoutPdf: 2`; ready false with reason "no ship dates" when `lastIhod` null; last 2026-10-31 → `readyOn '2026-11-30'`; today '2026-11-29' false, '2026-11-30' true (boundary); `readyManual: true` → ready true even when dates not passed, reason "marked ready by admin".
- [ ] **Step 2: Run** `node --test tests/readyToArchive.test.mjs` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both functions (calendar month add clamped to month end; ISO-string comparison).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: ready-to-archive rule`.

### Task 2: Restore-file format

**Files:** Create `src/lib/archiveFile.js`; Test `tests/archiveFile.test.mjs`

**Interfaces:**
- Produces: `RESTORE_TABLES: string[]` (insert order: `sales_orders, styles, sap_lines, fabrics, fabric_receipts, color_links, daily_progress, pos, po_items, po_item_qty, flags, style_aliases`); `makeRestoreFile(raw: {tables: Record<string, object[]>, buyerName: string|null}, meta: {archivedBy: string, archivedAt: string}) -> string`; `parseRestoreFile(text: string) -> { soNo: string, buyerName: string|null, tables: Record<string, object[]>, meta }` (throws `Error` with a plain-language message); `archiveFileNames(soNo, day) -> { xlsx, restore }`.

- [ ] **Step 1: Write failing tests** — round trip keeps every table's rows; `parseRestoreFile('not json')` throws /not a valid/; wrong `format` throws /not a Planning Tracker archive/; `version: 2` throws /newer/; missing table key treated as empty array; `archiveFileNames('30003525','2026-12-01')` equals `SO-30003525_2026-12-01.xlsx` / `.restore.json`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces (`soNo` read from `tables.sales_orders[0].so_no`; throw if absent).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: archive restore-file format`.

### Task 3: Workbook rows (archive and export-all)

**Files:** Create `src/lib/archiveSheets.js`; Test `tests/archiveSheets.test.mjs` (uses `tests/so3525.mjs` helper)

**Interfaces:**
- Consumes: `buildFabricRows(order)`, `buildShipmentRows(order)` from `views.js`.
- Produces: `archiveSheets(order, changeLog: object[]) -> Record<string, any[][]>` with sheets in this order: `Fabric`, `Shipment & production`, `PO items`, `Fabric received`, `Production history`, `Color links`, `Checks & corrections`, `Change log` (first row of each is the header row); `ordersSheet(orders: object[]) -> any[][]` (SO, Buyer, Styles, Total qty, Nearest IHOD, Last IHOD, Ready).

- [ ] **Step 1: Write failing tests** on the SO-3525 fixture: sheet names exact and in order; `Fabric` has one data row per `buildFabricRows` row and header contains "Total req"; `PO items` contains one row per PO item + size (qty > 0) with columns PO, Item, Country, IHOD, Color, Size, Qty; `Change log` with 2 input rows gives 2 data rows; an SO with no receipts yields a header-only `Fabric received` sheet (never empty/undefined).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** both functions; dates as ISO strings, numbers as numbers.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: archive workbook rows`.

### Task 4: Database update

**Files:** Modify `supabase/schema.sql`; Create `supabase/updates/2026-12-01-phase3.sql`; Modify `supabase/test/schema_test.sql`, `supabase/test/run.sh`

**Interfaces:**
- Produces (SQL): `sales_orders.ready_manual boolean not null default false`; table `archive_log (id uuid pk, so_no text, buyer text, styles text, total_qty numeric, file_name text, archived_by uuid default auth.uid(), archived_at timestamptz default now(), restored_at timestamptz)` — read for authenticated, insert/update only `is_admin()`; `order_summary` gains `last_ihod date` (max IHOD of PO items with qty sum > 0), `pos_without_pdf int` (distinct SAP PO numbers with no saved PDF), `ready_manual boolean`; function `database_size() returns bigint` (`pg_database_size(current_database())`, security definer, granted to authenticated).

- [ ] **Step 1: Write failing schema tests** — column/table/view columns exist; non-admin insert into `archive_log` is refused, admin insert works; `order_summary.pos_without_pdf = 1` for an SO with one PDF-less PO; `last_ihod` ignores an item whose qty is all 0; `database_size() > 0`; update script run twice is harmless; update script on the frozen Phase 1 schema + Phase 2 update leaves every earlier test passing.
- [ ] **Step 2: Run** `bash supabase/test/run.sh` — Expected: FAIL.
- [ ] **Step 3: Implement** in `schema.sql` and the update script (`add column if not exists`, `create table if not exists`, `create or replace view`, policies guarded by `drop policy if exists`).
- [ ] **Step 4: Run** `bash supabase/test/run.sh` — Expected: all pass.
- [ ] **Step 5: Commit** `feat: phase 3 database update`.

### Task 5: Data-store functions (both stores)

**Files:** Modify `src/browser/dbDemo.js`, `src/browser/dbSupabase.js`; Test `tests/dbDemo.test.mjs`, `tests/dbParity.test.mjs` (existing parity test)

**Interfaces:**
- Produces on both stores: `listOrders()` rows gain `last_ihod`, `pos_without_pdf`, `ready_manual`; `exportOrderRaw(soNo) -> { tables, buyerName }` (every row of the SO from `RESTORE_TABLES`); `restoreOrderRaw(parsed) -> {soNo}` (admin; throws "already exists" if so_no present; inserts in `RESTORE_TABLES` order); `logArchive({soNo, buyer, styles, totalQty, fileName}) -> void` (admin); `listArchived() -> object[]` (newest first); `markRestored(soNo) -> void` (admin; sets `restored_at` on newest log row); `setReadyManual(soNo, value) -> void` (admin); `getDatabaseSize() -> { bytes: number, limitBytes: 524288000 }` (demo: size of JSON data); `getChangeLog(soNo) -> object[]` (Supabase: `activity_log` rows whose `row_id` is in the SO's row ids, chunked; demo: `[]`). Non-admin calls to admin functions throw "Only an admin …".

- [ ] **Step 1: Write failing tests** (demo store; parity test updated to require the new names on both stores): round trip — import SO-3525 + PO PDFs, `exportOrderRaw`, `deleteOrder`, `restoreOrderRaw` → `getOrder` deep-equals the original (ids included); restoring twice throws /already exists/ and leaves row counts unchanged; non-admin `deleteOrder`/`restoreOrderRaw`/`logArchive`/`setReadyManual` throw; `listArchived` newest first; `listOrders` shows `pos_without_pdf: 4` for SO-3525 with one PDF saved and `last_ihod` equal to the latest non-zero-qty PDF IHOD.
- [ ] **Step 2: Run** `node --test tests/*.test.mjs` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** in the demo store; then the Supabase store (select per table with `.in('style_id'|'so_id', …)`, chunked inserts via existing `upsertRows(table, rows, 'id')`; `archive_log` / `database_size` via `sb.from` / `sb.rpc`).
- [ ] **Step 4: Run** — Expected: all PASS.
- [ ] **Step 5: Commit** `feat: archive/restore functions in both data stores`.

### Task 6: Screens

**Files:** Create `src/browser/pages/archiveSo.js`, `src/browser/pages/archived.js`; Modify `src/browser/pages/orders.js`, `src/browser/pages/settings.js`, `src/browser/pages/soNav.js`, `src/browser/app.js`, `src/browser/files.js` (add `downloadBlob(name, blob)` and `workbookBlob(sheets)`), `styles.css`; Test `tests/e2e/scenario_7_archive.py`

**Interfaces:**
- Consumes: Task 1–3 functions, Task 5 db functions.
- Produces: routes `#/so/:soNo/archive` (archiveSo.js) and `#/archived` (archived.js); Orders list shows a "Ready to archive" pill (tooltip = reason) and an "Export all to Excel" button; Settings shows a "Database size" bar (green < 70 %, amber < 90 %, red above); top menu "Archived".

- [ ] **Step 1: Write failing e2e** (`scenario_7_archive.py`, demo mode, admin): Orders shows "Not ready" pill with a "PO PDF" reason for SO-3525; on `#/so/30003525/archive` "Delete from Supabase" is disabled; click "Mark ready (admin)" → pill "Ready to archive"; click both download buttons (Playwright `expect_download`: names match `SO-30003525_<today>.xlsx` / `.restore.json`) → delete input appears enabled only after typing `30003525`; wrong number keeps it disabled; delete → SO gone from Orders and present in `#/archived`; upload the saved restore file on `#/archived` → SO back on Orders with the same fabric row count; Settings shows the size bar; a non-admin session sees no delete/restore controls.
- [ ] **Step 2: Run** `python3 tests/e2e/run.py` — Expected: new check FAILS.
- [ ] **Step 3: Implement** the screens: archiveSo.js (status + reason, admin "Mark ready" toggle, step 1 two download buttons, step 2 typed confirmation → `logArchive` then `deleteOrder`, then go to `#/archived`); archived.js (log table; admin restore upload → `parseRestoreFile` → `restoreOrderRaw` → `markRestored`); orders.js pill + Export all (one workbook: `Orders` sheet from `ordersSheet`, plus fabric and shipment sheets per SO named `<so> fabric`, `<so> ship`, names cut to 31 chars); settings.js meter; routes and menu.
- [ ] **Step 4: Run** `python3 tests/e2e/run.py` and `node --test tests/*.test.mjs` — Expected: all pass.
- [ ] **Step 5: Commit** `feat: archive, restore, export-all and size meter screens`.

### Task 7: Docs, package, deliver

**Files:** Modify `docs/setup.md`, `docs/modules.md`; Create `dist/phase3-database-update.sql` (copy)

- [ ] **Step 1:** Add the Phase 3 SQL step to setup.md "Updating an existing database"; add the new modules to modules.md.
- [ ] **Step 2: Run** all three suites and `bash tools/package.sh` — Expected: all green, zip built.
- [ ] **Step 3: Commit** `docs: phase 3`.
