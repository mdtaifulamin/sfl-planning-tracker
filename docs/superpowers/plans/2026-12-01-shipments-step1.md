# Shipments (step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cross-SO **Shipments** screen: upload the buyer plan file, see shipments by week/month (Proposed IHOD), an At-risk list, a "Moved by buyer" list, and an as-of date.

**Architecture:** Pure functions in `src/lib` (weeks, buyer-file parser, upload diff, risk) behind a thin page `src/browser/pages/shipments.js`. New tables keyed by PO + item (+ sequence) so they survive archiving an SO. `db.js` gets the same methods in `dbDemo.js` and `dbSupabase.js` (parity-tested). Vanilla ES modules, no build step.

**Tech Stack:** Vanilla JS modules, SheetJS (`readWorkbook` in `src/browser/files.js`), Supabase Postgres + RLS, `node --test`, Playwright e2e (`python3 tests/e2e/run.py`), local Postgres schema tests (`bash supabase/test/run.sh`).

**Spec:** `docs/superpowers/specs/2026-12-01-shipment-weeks-design.md` (steps 2 = typed fields/corrections and 3 = weekly Excel get their own plans).

## Global Constraints
- One file per job; each file starts with a comment: what it does, Depends on, Used by (house style).
- Week = shipment **Monday**; Mon–Thu belong to that Monday, Fri–Sun to the **Monday before** (`weekOf`). Basis default `proposed` (fallback `actual` when Proposed is empty); alternatives `actual`, `exfactory`. Month = month of the shipment Monday.
- Fabric deadline = line's own Proposed IHOD minus 10 days; 15 for item types `Jacket` and `Trouser`. Defaults live in `src/lib/leadDays.js` as constants (editing them in Settings is step 2).
- At risk = (a) fabric balance open for a style+color of the line, (b) fabric expected delivery later than the deadline or still open after it, (c) cut qty behind order qty with ≤ 14 days to the Proposed IHOD and shortfall above the style's cutting allowance (`cut_pct`, default 4).
- SO `SO-3525` ↔ app SO `30003525` via `normalizeSo`; lines for SOs not in the app are kept but marked `inApp:false` and take no part in risk.
- Excel dates are serial numbers: use `toIsoDate`. Item number from Destination = last token padded to 5 digits (`CAN Sea 50`, `AG Sea Ticino 10` → `00050`, `00010`).
- Nothing is pushed to GitHub unless the owner says "push".

## Review Focus
- The same PO + item appears twice in one buyer file as a split shipment (PO 4901938851 item 40: 1,348 pcs ex-factory 2 Dec, 153 pcs proposed 7 Dec). Both rows must be kept as separate lines, and a later file must match them in file order, not merge or overwrite them.
- Destination has a ship-mode/terminal word before the item (`AG Sea Ticino 10`); the item is always the last token.
- A second upload that drops a line or contains a brand-new SO: dropped lines are reported as "removed from buyer file", not silently deleted; unknown SOs are kept greyed.
- Proposed IHOD empty → Actual IHOD used; both empty → line listed under "No date" rather than crashing the week logic.
- As-of date earlier than the first fabric receipt or cutting day: values show 0/"no data", never an error.

## Interfaces (shared across tasks)
- `weekOf(isoDate, basis?) -> isoMonday`, `monthOf(isoDate) -> 'YYYY-MM'` (`shipmentWeeks.js`).
- `parseBuyerPlan(rows) -> {lines: PlanLine[], warnings: string[]}`; `PlanLine = {seq, soNo, poNo, itemNo, season, styleNo, styleName, destination, orderQty, actualIhod, proposedIhod, exfactoryDate, trShoNo, buyerRemarks, buyerComments}` (`soNo` normalized, dates ISO or null).
- `diffPlans(prevLines, newLines) -> Change[]`; `Change = {poNo, itemNo, seq, field, oldValue, newValue}` with `field` in `proposedIhod|actualIhod|exfactoryDate|orderQty|added|removed`.
- `shipmentRisk(line, order|null, asOf, today) -> {inApp, flags: {fabricOpen, fabricLate, cutBehind}, atRisk, deadline, details: string[]}`.
- db methods (demo + Supabase): `saveBuyerPlan(fileName, lines) -> {uploadId, changes}`, `getShipmentPlan() -> {upload, lines}`, `getShipmentChanges(uploadId) -> Change[]`, `setStyleItemType(styleId, itemType)`, `setFabricExpectedDelivery(fabricId, isoDate|null)`.

---

### Task 1: Weeks, months and lead days
**Files:** Create `src/lib/shipmentWeeks.js`, `src/lib/leadDays.js`; Test `tests/shipmentWeeks.test.mjs`
**Interfaces:** Produces `weekOf`, `monthOf`, `weekBasisDate(line, basis)`, `leadDaysFor(itemType) -> 10|15`, `ITEM_TYPES`.

- [ ] **Step 1: Write failing tests.** `weekOf('2026-12-07')==='2026-12-07'`; Thursday `2026-12-10`→`2026-12-07`; Friday `2026-12-11` and Sunday `2026-12-13`→`2026-12-07`; Monday `2026-12-14`→`2026-12-14`. `monthOf('2026-12-31')` is `'2026-12'` for Monday `2026-12-28`'s week and `weekOf('2027-01-01')==='2026-12-28'` so that line's month is `'2026-12'`. `weekBasisDate({proposedIhod:null, actualIhod:'2026-12-29'}, 'proposed')==='2026-12-29'`; both null → `null`. `leadDaysFor('Jacket')===15`, `'Trouser'`→15, `'Polo'`/`'Cap'`/`undefined`→10.
- [ ] **Step 2: Run** `node --test tests/shipmentWeeks.test.mjs` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the two modules per the signatures above (pure date maths in UTC; Friday–Sunday map back to the Monday before; `ITEM_TYPES = ['Polo','Tee','Cap','Jacket','Trouser','Short Pant','Other']`).
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** `feat: shipment weeks and lead days`.

### Task 2: Buyer plan parser
**Files:** Create `src/lib/parseBuyerPlan.js`; add kind to `src/lib/detectKind.js` only if needed (the page reads the first sheet by its headers directly); Test `tests/parseBuyerPlan.test.mjs`; fixtures `tests/fixtures/ex-factory-plan.xls` and `tests/fixtures/shipment-file-24nov.xls` (gitignored, copied from the owner's uploads).
**Interfaces:** Produces `parseBuyerPlan(rows)` as in Shared Interfaces. Consumes `requireColumns`, `cell`, `text` (`columns.js`), `toIsoDate`, `normalizeSo`.

- [ ] **Step 1: Write failing tests** with in-line rows: `Destination 'CAN Sea 50'` → itemNo `'00050'`; `'AG Sea Ticino 10'` → `'00010'`; `'SO-3525'` → soNo `'30003525'`; PO `'4901977294.0'` (number or text) → `'4901977294'`; serial `46364` → `'2026-12-07'`; empty Ex-factory → `null`; the two rows of PO 4901938851 item 40 get `seq` 1 and 2 in file order; a row without PO is skipped with a warning; a missing column throws `Missing column: Proposed IHOD`. One fixture test: the 24-Nov file gives 144 lines, none with duplicate `(poNo,itemNo,seq)`; the December file gives 1,700 lines with the split pair present.
- [ ] **Step 2: Run** the test file — Expected: FAIL.
- [ ] **Step 3: Implement** `parseBuyerPlan` (required columns: SEASON, SO NO, PO No, Destination, Style No, Style Name, Order Qty, Actual IHOD, Proposed IHOD; optional: Ex-factory date, TR & SHO NO, Remarks, Comments, Material description).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: buyer plan parser`.

### Task 3: Upload diff ("moved by buyer")
**Files:** Create `src/lib/shipmentDiff.js`; Test `tests/shipmentDiff.test.mjs`
**Interfaces:** Consumes `PlanLine`; produces `diffPlans(prevLines, newLines)`.

- [ ] **Step 1: Write failing tests:** same key `(poNo,itemNo,seq)` with `proposedIhod` `'2026-12-07'`→`'2027-01-04'` gives one change `{field:'proposedIhod', oldValue, newValue}`; changed `orderQty`; a new key → `field:'added'`; a key only in prev → `field:'removed'`; identical files → `[]`; first upload (prev empty) → `[]` (nothing "moved" on first load).
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement** `diffPlans` (compare `proposedIhod, actualIhod, exfactoryDate, orderQty`). **Step 4: Run** — PASS. **Step 5: Commit** `feat: buyer plan diff`.

### Task 4: Database tables and item type / fabric delivery date
**Files:** Modify `supabase/schema.sql`; Create `supabase/updates/2026-12-02-shipments.sql` (copy to `dist/shipments-database-update.sql`); Modify `supabase/test/schema_test.sql`, `supabase/test/run.sh`, `tools/package.sh` if it lists SQL files.
**Interfaces:** Produces tables `shipment_uploads(id, file_name, uploaded_at, uploaded_by, line_count)`, `shipment_plan_lines(po_no, item_no, seq, so_no, season, style_no, style_name, destination, order_qty, actual_ihod, proposed_ihod, exfactory_date, tr_sho_no, buyer_remarks, buyer_comments, last_upload_id, primary key (po_no,item_no,seq))`, `shipment_changes(upload_id, po_no, item_no, seq, field, old_value, new_value)`; columns `styles.item_type text default 'Polo'`, `fabrics.expected_delivery date`. RLS: signed-in users read; planners insert/update; only admin deletes.

- [ ] **Step 1: Extend `schema_test.sql`** (failing first): a planner can insert and update a plan line; a non-signed-in role cannot read; only admin can delete; `styles.item_type` defaults to `'Polo'`; the update script applied to a Phase-3 database produces the same objects as the fresh schema.
- [ ] **Step 2: Run** `bash supabase/test/run.sh` — Expected: FAIL (tables missing).
- [ ] **Step 3: Write** the schema additions and the update script (idempotent `create table if not exists`, `alter table … add column if not exists`); do **not** re-run earlier update scripts after this one.
- [ ] **Step 4: Run** `bash supabase/test/run.sh` — Expected: PASS (fresh and old-database paths).
- [ ] **Step 5: Commit** `feat: shipment tables`.

### Task 5: Data layer (demo + Supabase, parity)
**Files:** Modify `src/browser/dbDemo.js`, `src/browser/dbSupabase.js`, `tests/dbDemo.test.mjs`, `tests/dbParity.test.mjs`
**Interfaces:** Consumes Task 2–4. Produces the db methods listed in Shared Interfaces. `saveBuyerPlan` replaces the stored lines with the new ones (keys matched by `(poNo,itemNo,seq)`), stores `diffPlans(old,new)` as the upload's changes, and returns `{uploadId, changes}`; `getShipmentPlan()` returns the latest upload and its lines (`{upload:null, lines:[]}` before the first upload); `getShipmentChanges(uploadId)`. All planners may call them.

- [ ] **Step 1: Write failing tests in `dbDemo.test.mjs`:** first `saveBuyerPlan` → `changes` is `[]`; second upload with one moved Proposed IHOD and one dropped line → changes contain the move and a `removed`; `getShipmentPlan().lines.length` matches the second file; `setStyleItemType` then `getOrder` shows `item_type`; `setFabricExpectedDelivery` then `getOrder` shows `expected_delivery`. Add the same sequence to `dbParity.test.mjs` so both stores agree.
- [ ] **Step 2: Run** `node --test tests/dbDemo.test.mjs tests/dbParity.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the methods in both stores (demo: new keys in the saved object; Supabase: upsert + delete-missing in one request each, plan lines paged under the 1000-row cap). `getOrder` returns the new `item_type` and `expected_delivery` fields.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat: shipment plan data layer`.

### Task 6: Risk rules
**Files:** Create `src/lib/shipmentRisk.js`; Test `tests/shipmentRisk.test.mjs`
**Interfaces:** Consumes an order as returned by `db.getOrder` (styles, fabrics with receipts, daily_progress), `buildFabricRows`/`buildShipmentRows` from `views.js` (read them before writing), `leadDaysFor`, `weekBasisDate`. Produces `shipmentRisk(line, order, asOf, today)`.

- [ ] **Step 1: Write failing tests** on a small hand-made order (use `tests/so3525.mjs` helpers): (a) line with Proposed IHOD `2026-12-07`, Polo, fabric balance 5 kg open → `fabricOpen` true, `deadline` `'2026-11-27'`; (b) same line with `expected_delivery` `'2026-12-01'` → `fabricLate` true; with `'2026-11-25'` and fully received → both false; (c) Jacket item type → `deadline` `'2026-11-22'`; (d) cut 800 of order qty 1,000 with 10 days left → `cutBehind` true, with 30 days left → false; cut 980 of 1,000 (inside the 4% allowance) → false; (e) `asOf` before any receipt/cut day → balances equal required, cut 0, no throw; (f) `order === null` → `{inApp:false, atRisk:false}`; (g) received fabric is allocated to lines in fill order so the earliest Proposed IHOD line is covered first.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement** `shipmentRisk` (fabric balance per style+color of the line from receipts with `posting_date <= asOf`; cut = latest `daily_progress` day `<= asOf`, split to the line as `buildShipmentRows` does). **Step 4: Run** — PASS. **Step 5: Commit** `feat: shipment risk rules`.

### Task 7: Shipments page, item type and delivery date inputs
**Files:** Create `src/browser/pages/shipments.js`; Modify `src/browser/app.js` (route `#/shipments`, nav link "Shipments"), `src/browser/pages/fabricView.js` (Expected delivery date input per fabric row and an Item type select in the style header, calling the two db setters), `src/browser/styles.css`; Docs `docs/modules.md`, `docs/setup.md` (new SQL step, run after the Phase 3 script).
**Interfaces:** Page ids for tests: `#plan-file` (file input), `#plan-result`, `#as-of`, `#basis` (select proposed/actual/exfactory), `#view-mode` (week/month), `#risk-list`, `#moved-list`, `#weeks`, per-week sections `[data-week="YYYY-MM-DD"]`, greyed rows `.not-in-app`.

- [ ] **Step 1: Write the e2e `tests/e2e/scenario_8_shipments.py` (failing first):** import SO-3525 as in scenario 5, set Item type and an expected delivery date on the Fabric screen, open `#/shipments`, upload a small generated buyer file; assert `#weeks` has the section for the Monday of the file's Proposed IHOD; a line of an SO not in the app has `.not-in-app`; the at-risk list names the PO with open fabric; upload a second file with a moved Proposed IHOD → `#moved-list` shows that PO; set `#as-of` to a day before the first receipt → no error and the balance rises; switch `#view-mode` to month and `#basis` to actual → sections regroup.
- [ ] **Step 2: Run** `python3 tests/e2e/run.py scenario_8` — Expected: FAIL.
- [ ] **Step 3: Implement** the page (top to bottom: upload box with result summary; as-of, basis and mode controls; At risk; Moved by buyer; weeks/months, each with its lines and a "No date" group) and the two inputs on the Fabric screen. Use `h()` with ids set through the attributes object.
- [ ] **Step 4: Run** `node --test tests/*.test.mjs` and `python3 tests/e2e/run.py` and `bash supabase/test/run.sh` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat: Shipments screen (step 1)`; then run `bash tools/package.sh` to refresh `dist/`.
