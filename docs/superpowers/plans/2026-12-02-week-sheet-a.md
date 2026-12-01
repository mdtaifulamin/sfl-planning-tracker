# Shipment week sheet, part A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Shipments tab shows ONE week at a time as the owner's "24-Nov" sheet, filled by the app, with typed boxes and corrections.

**Architecture:** A pure builder (`shipmentSheet.js`) produces the sheet rows from the buyer-plan lines, the saved orders and the typed notes, reusing the per-line fabric/cut maths that `shipmentRisk.js` already has (moved into one shared module so risk and sheet agree). Typed values live in two new tables keyed by PO + item + seq. The page replaces the "all weeks" list with the sheet. Vanilla ES modules, no build step.

**Tech Stack:** Vanilla JS modules, Supabase Postgres + RLS, `node --test`, Playwright e2e (`python3 tests/e2e/run.py <check-name-part>`), `bash supabase/test/run.sh`.

**Spec:** `docs/superpowers/specs/2026-12-02-shipment-week-sheet-design.md` (builds on `2026-12-01-shipment-weeks-design.md`). Part B (Excel download) gets its own plan.

## Global Constraints
- One file per job; each file starts with a comment (what it does, Depends on, Used by).
- Sheet columns, left to right: SO, Style, PO, Destination, Style Number, Order qty, Scan qty, Short Qty, TR, Line Number, Remarks, Unit, Fabric color, Fabric consumption, Fabric QTY, Received, Deli. Bal, Colorwise qty, Cut Qty, Cut Bal, Remarks (cutting status), Fab. Del. Date, Item. Typed: Scan qty, Short Qty, TR, Line Number, Remarks, cutting status, merchandiser name (Total row, Destination column).
- Fabric consumption = Fabric QTY ÷ Colorwise qty × 12 (kg per dozen). Deli. Bal = Fabric QTY − Received. Cut Bal = Colorwise qty − Cut Qty. Fabric rows first (unit not Pc/Pcs), trims (Pc/Pcs) after.
- A correction (override) may change Fabric QTY, Received or Cut Qty of ONE fabric row of ONE shipment line, needs a reason, shows a marker and the app's own value (tooltip), and is used by balances, totals, risk and the at-risk list. "Clear" restores the app's value.
- Week rules from `shipmentWeeks.js` (Monday; Mon–Thu this week, Fri–Sun the Monday before; Proposed IHOD, else Actual IHOD). Lines not in the app are shown greyed with no fabric rows.
- Nothing is pushed to GitHub unless the owner says "push".

## Review Focus
- A fabric linked to several colors appears under each color's lines with its share; totals must not double count Received.
- A PO item of an SO in the app but with no PDF (SAP-only) or no linked fabrics: header row shows, no crash, no fabric rows.
- Split shipment parts (same PO + item, seq 1 and 2): typed notes belong to the seq; fabric rows are the PO item's and appear under each part.
- A week with no lines: empty message, picker still works; weeks come from lines only.
- Typing in a box must not lose focus or other typed text (redraw only the affected block/totals).
- An override of 0 is a real correction (not "no override"); clearing deletes it.

## Interfaces (shared across tasks)
- DB tables: `shipment_line_notes(po_no,item_no,seq,scan_qty,short_qty,tr,line_number,remarks)`, `shipment_fabric_notes(po_no,item_no,seq,fabric_id,cutting_status,override_field,override_value,reason)` (primary keys `(po_no,item_no,seq)` and `(po_no,item_no,seq,fabric_id)`; one override per row: `override_field` in `fabricQty|received|cutQty`), `styles.merchandiser text`.
- db methods (demo + Supabase): `getShipmentNotes() -> {lines: LineNote[], fabrics: FabricNote[]}`, `saveLineNote(poNo,itemNo,seq,values)`, `saveFabricNote(poNo,itemNo,seq,fabricId,values)`, `setMerchandiser(styleId,name)`. `LineNote = {poNo,itemNo,seq,scanQty,shortQty,tr,lineNumber,remarks}`; `FabricNote = {poNo,itemNo,seq,fabricId,cuttingStatus,overrideField,overrideValue,reason}`; saving `{overrideField:null}` clears the override.
- `lineFabricFacts(order, asOf) -> Map<"PO|item", FabricFact[]>` and `FabricFact = {fabricId,material,description,unit,isTrim,color,colorQty,fabricQty,received,cutQty,expected,itemType}` (app values, before overrides) in `src/lib/lineFacts.js`.
- `buildWeekSheet({lines, orders, notes, period, mode, basis, asOf}) -> {blocks: StyleBlock[], totals}`; `StyleBlock = {soNo, styleName, merchandiser, lines: LineBlock[], total: Totals}`; `LineBlock = {line, inApp, note, fabrics: SheetFabricRow[], totals}`; `SheetFabricRow` has every sheet number plus `corrected:{field,appValue,reason}|null` and `cuttingStatus`.

---

### Task 1: Database tables
**Files:** Create `supabase/updates/2026-12-03-shipment-sheet.sql` (copy to `dist/shipment-sheet-database-update.sql`); Modify `supabase/schema.sql` (same block appended), `supabase/test/schema_test.sql`, `supabase/test/run.sh`
**Interfaces:** Produces the tables/column in Shared Interfaces; RLS like the other shipment tables (read all, planners insert/update, admin deletes except `shipment_fabric_notes` and `shipment_line_notes`, where planners may delete so a correction can be cleared).

- [ ] **Step 1: Extend `schema_test.sql` (failing first):** planner inserts and updates a line note and a fabric note, can delete the fabric note (clear), sets `styles.merchandiser`; the update script applies twice on the fresh schema and on the old Phase1→2→3→shipments path.
- [ ] **Step 2: Run** `bash supabase/test/run.sh` — Expected: FAIL (tables missing).
- [ ] **Step 3: Write** the update script (idempotent) and append the same block to `schema.sql`; add the script to `run.sh` after the shipments script on both paths.
- [ ] **Step 4: Run** `bash supabase/test/run.sh` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: shipment sheet tables`.

### Task 2: Data layer for typed values
**Files:** Modify `src/browser/dbDemo.js`, `src/browser/dbSupabase.js`, `tests/dbDemo.test.mjs`
**Interfaces:** Produces `getShipmentNotes`, `saveLineNote`, `saveFabricNote`, `setMerchandiser` as in Shared Interfaces. `saveLineNote` merges the given fields into the row (creates it on first save); `saveFabricNote` likewise; `{overrideField: null}` also clears `overrideValue` and `reason`, and when the row then has no cutting status either it is deleted; `getOrder` returns `styles[].merchandiser`.

- [ ] **Step 1: Write failing tests (demo store):** first `getShipmentNotes()` is `{lines:[],fabrics:[]}`; `saveLineNote` twice with different fields keeps both; an override of `0` is stored and returned as `0`; clearing it removes the row when no cutting status remains, keeps the row when one exists; `setMerchandiser` shows on `getOrder` styles; all four need sign-in.
- [ ] **Step 2: Run** `node --test tests/dbDemo.test.mjs tests/dbParity.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** in both stores (Supabase: upsert on the composite keys, delete for the clear case; page reads under the 1,000-row cap with the existing `selectAll`). Row ⇄ camelCase conversion goes in `src/lib/planRows.js` (`noteRowToLine`, `noteRowToFabric`) so both stores share it.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat: shipment sheet data layer`.

### Task 3: Shared per-line facts (move out of risk)
**Files:** Create `src/lib/lineFacts.js`; Modify `src/lib/shipmentRisk.js` to use it (no behavior change); Test `tests/lineFacts.test.mjs`, existing `tests/shipmentRisk.test.mjs` must stay green
**Interfaces:** Produces `lineFabricFacts(order, asOf)` and `lineCutFacts(order, asOf) -> Map<"PO|item", {qty,cut,cutPct}>` (the two halves of what `buildIndex` computes today, including the as-of filtering of receipts and cutting days and fill-order allocation); `isTrim(unit) -> boolean` (`/^pcs?$|^piece/i`).

- [ ] **Step 1: Write failing tests** with the hand-made order from `shipmentRisk.test.mjs` (move its builder to `tests/helpers.mjs` as `miniOrder`): `lineFabricFacts` gives for PO `P1|00010` one fact `{description:'SD PIQUE (001 BLACK)', colorQty:1000, fabricQty:1000, received:995, cutQty:…}` as of `2026-11-25`; as of `2026-01-01` received is 0; two items with 400 kg received → first item received 400, second 0; a fabric shared by two colors yields a fact per color with `fabricQty` split by share; `isTrim('Pcs')` true, `'Kg'` false.
- [ ] **Step 2: Run** `node --test tests/lineFacts.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `lineFacts.js` by moving the fabric/cut loops out of `shipmentRisk.js`'s `buildIndex` and having `buildIndex` call them (add per-fact `cutQty` = the color's allocated cut for that line from `buildShipmentRows`).
- [ ] **Step 4: Run** `node --test tests/*.test.mjs` — Expected: PASS (risk tests unchanged and green).
- [ ] **Step 5: Commit** `refactor: shared per-line fabric and cut facts`.

### Task 4: The week sheet builder
**Files:** Create `src/lib/shipmentSheet.js`; Test `tests/shipmentSheet.test.mjs`
**Interfaces:** Consumes `lineFabricFacts`, `weekBasisDate`/`weekOf`/`monthOf`, `leadDaysFor`, notes from Task 2. Produces `buildWeekSheet(...)` and `periodsOf(lines, mode, basis) -> string[]` (sorted period keys that have lines, Mondays or `YYYY-MM`).

- [ ] **Step 1: Write failing tests:** for the mini order with line `P1|00010` in week `2026-12-07`: one StyleBlock `PADDY PRO` with one LineBlock whose fabric row has `fabricQty 1000`, `received 995`, `deliBal 5`, `colorQty 1000`, `consumption = 1000/1000*12`, `cutBal`; trims sorted after fabrics; a `fabricQty` override of 1,200 with reason makes `deliBal 205`, `corrected.appValue 1000`, and the style total uses 1,200; an override of `0` is applied; a line of an SO not in the app gives `inApp:false` and no fabric rows but still counts its Order qty in the total; split parts seq 1 and 2 each get their own typed note but identical fabric rows and the PO item's fabric Received is not counted twice in the style total; Fri 11 Dec Proposed IHOD lands in period `2026-12-07`; `periodsOf` returns `['2026-12-07', ...]` sorted and omits lines with no date; style `merchandiser` appears on the block.
- [ ] **Step 2: Run** `node --test tests/shipmentSheet.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `buildWeekSheet` and `periodsOf`; totals sum Order qty, Scan, Short, Fabric QTY, Received, Deli. Bal, Colorwise qty, Cut Qty, Cut Bal over the style's rows (dedupe a PO item that appears under two seq parts when summing fabric and cut columns).
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** `feat: week sheet builder`.

### Task 5: Risk uses corrected numbers
**Files:** Modify `src/lib/shipmentRisk.js`, `tests/shipmentRisk.test.mjs`
**Interfaces:** `shipmentRisk(line, order, asOf, today, notes?)` — new optional fifth argument `notes` (`{fabrics: FabricNote[]}`); an override replaces the fact's value before balances are judged.

- [ ] **Step 1: Write failing tests:** fabric balance 5 kg open → `fabricOpen`; add an override `received` = 1,000 (reason "stock found") for that fabric row → `fabricOpen` false; an override `fabricQty` = 1,200 with received 995 → open (205); an override `cutQty` = 1,000 clears `cutBehind`; no `notes` argument behaves as before.
- [ ] **Step 2: Run** `node --test tests/shipmentRisk.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** by applying overrides inside `shipmentRisk` to the facts it reads (a small `applyOverrides(facts, notes, line)` exported from `lineFacts.js` and also used by `buildWeekSheet`).
- [ ] **Step 4: Run** `node --test tests/*.test.mjs` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: risk honours corrections`.

### Task 6: The week sheet screen
**Files:** Modify `src/browser/pages/shipments.js` (sheet replaces the "by week" list; keep upload, controls, At risk, Moved by buyer — now filtered to the chosen period), `src/browser/styles.css`; Create `src/browser/pages/weekSheet.js` (table drawing); Docs `docs/modules.md`, `docs/setup.md` (new SQL step after the shipments script)
**Interfaces:** Page ids for tests: `#period` (select of periods from `periodsOf`, default = the period of today or the next later one), `#period-prev`, `#period-next`, `#sheet` (table), per-style `tbody[data-style]`, typed boxes `input.scan`, `input.short`, `input.tr`, `input.line-no`, `input.line-remarks`, `input.cutting`, `input.merchandiser`, correction buttons `button.correct` (opens a small form `.correct-form` with `input.corr-value`, `input.corr-reason`, `button.corr-save`, `button.corr-clear`), totals rows `tr.style-total`, corrected cells `td.corrected`.

- [ ] **Step 1: Write the e2e `tests/e2e/scenario_9_week_sheet.py` (failing first):** as scenario 8 (import SO-3525 with PO 4901977291, link colors, upload a buyer file with the PO's Canada line proposed 2026-12-29); open `#/shipments`; `#period` offers `2026-12-28`; the sheet shows the PO, Destination, Order qty 45 and at least one fabric row with Unit and Fabric color; type Scan qty 40 → reload → still 40 and Short qty box untouched; type cutting status "Cutting ok" on the first fabric row → survives reload; correct Fabric QTY of the first fabric row to `5` with reason "test" → the cell has class `corrected`, Deli. Bal changes, the style total row changes, reload keeps it; Clear restores; type merchandiser "Mr. Khalil" → on the Total row after reload; `#period-next` moves to the next period; a week with no lines (no periods) shows the upload hint; no error text on screen.
- [ ] **Step 2: Run** `python3 tests/e2e/run.py week_sheet` — Expected: FAIL.
- [ ] **Step 3: Implement** the screen: `weekSheet.js` exports `drawSheet(box, sheet, handlers)` building the table with `h()` (ids through attributes, arrays spread into native `append`); each typed box saves on `change` via the db methods and redraws only its style block and total; the correction form saves through `db.saveFabricNote`; `shipments.js` loads notes (`db.getShipmentNotes`) with the plan, passes `notes` to `shipmentRisk` and `buildWeekSheet`, filters At risk and Moved by buyer to the chosen period.
- [ ] **Step 4: Run** `node --test tests/*.test.mjs`, `python3 tests/e2e/run.py` (all checks, scenario 8 updated for the new layout) and `bash supabase/test/run.sh` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat: Shipments tab shows one week as the owner's sheet`; then `bash tools/package.sh` and copy the new update script to `dist/`.
