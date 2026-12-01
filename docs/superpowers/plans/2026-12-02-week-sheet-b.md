# Shipment week sheet, part B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** A "Download this week (Excel)" button on the Shipments tab gives the chosen week in the owner's layout plus the pending-fabric sheet.

**Architecture:** A pure module turns the `buildWeekSheet` result into two grids (arrays of rows); the page passes them to the existing `workbookBlob` / `downloadBlob`. Vanilla ES modules.

**Tech Stack:** `node --test`, Playwright e2e (`python3 tests/e2e/run.py <check-name-part>`), vendored SheetJS.

**Spec:** `docs/superpowers/specs/2026-12-02-shipment-week-sheet-design.md` (Part B).

## Global Constraints
- Main sheet columns (23, no "Fix"): SO, Style, PO, Destination, Style Number, Order qty, Scan qty, Short Qty, TR, Line Number, Remarks, Unit, Fabric color, Fabric consumption, Fabric QTY, Received, Deli. Bal, Colorwise qty, Cut Qty, Cut Bal, Remarks, Fab. Del. Date, Item; first row "Shipment Schedule".
- Sheet named by the Monday, e.g. `7-Dec` (month view: `Dec-2026`). SO shown without the leading `3000` (30003209 → 3209). Fabric rows repeat SO, Style, PO. Total row per style: "<Style> Total", merchandiser in the Destination column. Corrections are included in the numbers.
- Pending sheet `Fabrics`: first row `Shipment: 7-Dec'26, Buyer: Hugo Boss`; columns SO, Style, Fabric color, Fabric QTY (= Deli. Bal still to come), Del. Date; fabric rows (not trims) with Deli. Bal > 0.5, summed per SO + style + fabric color; sorted SO, style, fabric.
- Nothing is pushed unless the owner says "push".

## Review Focus
- A week with no lines: button disabled / no file.
- Lines not in the app and split shipment parts: no crash, no double counting (the sheet totals already dedupe).
- File name and sheet name contain no characters Excel refuses.

### Task 1: Grids
**Files:** Create `src/lib/weekSheetGrid.js`; Test `tests/weekSheetGrid.test.mjs`
**Interfaces:** Consumes `buildWeekSheet` result. Produces `weekSheetGrid(sheet, period, mode) -> {name, grid}` and `pendingFabricGrid(sheet, period, mode, buyer) -> {name:'Fabrics', grid}`.
- [ ] Step 1: failing tests (mini order): header row text, line row values (SO 3525-style short, scan qty), fabric row repeats PO and has Fabric QTY/Deli. Bal, Total row with merchandiser, sheet name `7-Dec` / `Dec-2026`, pending grid lists only balances > 0.5 and sums split parts once.
- [ ] Step 2: run `node --test tests/weekSheetGrid.test.mjs` — Expected FAIL.
- [ ] Step 3: implement both functions.
- [ ] Step 4: run — Expected PASS.
- [ ] Step 5: commit `feat: week sheet Excel grids`.

### Task 2: Download button
**Files:** Modify `src/browser/pages/shipments.js`; Test `tests/e2e/scenario_9_week_sheet.py`; Docs `docs/modules.md`
**Interfaces:** `#download-week` button next to the period picker, disabled when there are no lines; file `Shipment_<period>.xlsx` (month: `Shipment_<YYYY-MM>.xlsx`) with sheets `<name>` and `Fabrics`.
- [ ] Step 1: extend e2e (failing first): click `#download-week`, read the file with openpyxl: first sheet named `28-Dec` contains the PO and "Shipment Schedule"; sheet `Fabrics` exists; button disabled on the empty page.
- [ ] Step 2: run `python3 tests/e2e/run.py week_sheet` — Expected FAIL.
- [ ] Step 3: implement the button with `workbookBlob`/`downloadBlob`.
- [ ] Step 4: run all unit and e2e suites — Expected PASS. Commit `feat: download the week as Excel`; run `bash tools/package.sh` and copy the SQL files into `dist/`.
