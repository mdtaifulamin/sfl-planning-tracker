# Planning Tracker — Phase 2: PDF-first quantities, grouped checks, daily reports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Use PO PDF quantities wherever a PDF is saved, group the checks per PO + color, and let planners upload the daily fabric-received, cutting, printing and embroidery reports (plus type sewing input) so the Fabric and Shipment screens show received, balance, production and covered/short per shipment.

**Architecture:** Same as Phase 1: pure tested modules in `src/lib/` (new: `shipLines.js`, `flagGroups.js`, `reports/*.js`, `dailyMatch.js`, `allocate.js`), both data stores gain the same new functions (parity test), pages stay one file each. No schema change except the orders-summary view (tables `fabric_receipts`, `daily_progress`, `style_aliases` exist).

**Tech Stack:** unchanged (vanilla ES modules, Supabase, SheetJS, pdf.js, node:test, Playwright e2e in demo mode `?demo=1`).

**Spec:** `docs/superpowers/specs/2026-11-30-planning-tracker-design.md` §7a, §9, §10.6–10.7, §11 + owner decisions of 30 Nov 2026 (below).

## Owner decisions (30 Nov 2026, added to spec §9/§11)
- **PDF first:** for a PO with a saved PDF, its PDF quantities (with corrections) are used everywhere — fabric order qty, week requirement, orders total, production allocation. SAP quantities are used only for POs with no PDF yet, marked `*`.
- **Grouped checks:** checks are grouped per PO + color (one Mark checked + one note per group, sizes on demand); checked groups collapse; a group whose totals match but every size is one step off says "SAP sizes look shifted by one".

## Global Constraints
- Everything from the Phase 1 plan's Global Constraints still holds (modular, header comments, `docs/modules.md` updated in the same commit, PDF is source of truth, nothing auto-copied into sewing input).
- Reports are used as-is (§7a). Only rows whose SO exists in the app are stored. Rows are stored only when a total changed since the last stored value.
- Running totals: a report gives totals to date; one `daily_progress` row per style + color + day holds the latest totals of that day.
- Several parts on one color: print in/out and emb in/out = the **lowest** part; each part's figure kept in `parts` for hover.
- Fabric received upload **replaces** stored receipts for the posting dates it contains (per fabric). Movement `101` +, any other movement −.
- Fill order: manual priority (1 first) → earliest IHOD → buyer `last_country` last → PO no → item no.

## Review Focus
1. **Same report uploaded twice, or yesterday's uploaded after today's** — totals must not double; latest-by-day wins. → Task 5 test `same report twice stores nothing new`.
2. **Report style name the app has never seen** (embroidery `Paddy Pro 9102`) — planner is asked once; nothing for that style is stored until answered. → Task 4 test `unknown style is asked, not guessed`.
3. **Cutting SO "3525" matching two SOs ending in 3525** — must be asked/ignored, not assigned to the first. → Task 4 test `ambiguous SO suffix is not matched`.
4. **Production larger than the shipment qty** (cut allowance) — extra goes to the last line, never negative balances. → Task 3 test `surplus stays on the last line`.
5. **A color with some POs uploaded and some not** — PDF qty for the uploaded POs plus SAP qty (marked) for the rest, never both for the same PO. → Task 1 test `mixed PDF and SAP POs are not double counted`.

---

### Task 1: PDF-first shipment lines
**Files:** Create `src/lib/shipLines.js`; modify `src/lib/views.js`, `supabase/schema.sql` (view `order_summary`), `src/browser/dbDemo.js` (`listOrders`); tests `tests/shipLines.test.mjs`, `tests/views.test.mjs`, `supabase/test/schema_test.sql`.
**Interfaces:** Produces `shipLinesForColor(style, sapCode): ShipLine[]` with `ShipLine = { poNo, itemNo|null, poItemId|null, country|null, ihod, qty, priority|null, fromSap:boolean }` — for each PO of the style: if the PO has a saved PDF, one line per PO item using the PDF colors linked to `sapCode` (`color_links` target `po`, ref `"<po>|<code>"`); else one line per SAP delivery date for that code and PO (`fromSap: true`). `buildFabricRows` uses it for weeks and sets `orderQty = Σ ship-line qty of linked codes`.
- [ ] Tests: `mixed PDF and SAP POs are not double counted` (SO-3525 with only po-91 saved: PADDY PRO-9102 color 002 lines = PDF items of PO 91 + SAP lines of PO 4901981183? none for 002 → total 2841; color 103 → one SAP line 104 fromSap); fabric 002 black KG `orderQty` 2841; schema test: `order_summary.total_qty` uses po_item_qty for POs with PDF (insert a PO with 1 item qty 300 for PO '1' whose SAP qty is 186 → total 300+121).
- [ ] RED → implement → GREEN (unit, schema, e2e) → commit `feat: PDF quantities first wherever a PO PDF is saved`.

### Task 2: Grouped checks
**Files:** Create `src/lib/flagGroups.js`; modify `src/browser/pages/flagsPanel.js`, both stores (`setFlagsChecked`), `tests/dbParity.test.mjs` passes; tests `tests/flagGroups.test.mjs`, e2e `scenario_5_views.py`.
**Interfaces:** `groupFlags(flags): FlagGroup[]`, `FlagGroup = { key, kind, poNo, colorCode, ids, flags, sap, pdf, shifted:boolean, checked:boolean, note, message }` — groups `qty_differs`/`date_differs` by kind+PO+color; other kinds one group each. `shifted` = same totals and, with sizes in `compareSizes` order, SAP qty of each size equals PDF qty of the next size (or previous). `db.setFlagsChecked(ids: string[], checked: boolean, note: string|null)`.
- [ ] Tests: SO-3525 saved flags → one group for PO 4901981183 color 103 with 10 ids, `shifted === true`, message contains "SAP sizes look shifted by one"; `po_missing_in_price` its own group; group checked only when all ids checked.
- [ ] Panel: open groups first; checked groups collapsed under "N checked ▸"; "show sizes" toggles the size lines. E2E: one Mark checked clears the whole group.
- [ ] RED → GREEN → commit `feat: grouped checks with shifted-size detection`.

### Task 3: Fill order and allocation
**Files:** Create `src/lib/allocate.js`; test `tests/allocate.test.mjs`.
**Interfaces:** `fillOrder(lines: ShipLine[], lastCountry: string|null): ShipLine[]`; `allocate(total: number, lines: ShipLine[]): (ShipLine & { allocated:number, short:number })[]` — lines in given order each take up to their qty; any surplus is added to the last line; `short = qty − allocated` (≥ 0).
- [ ] Tests: priority 1 beats earlier IHOD; same IHOD → Germany after UK/Canada/USA; ties by PO then item; `surplus stays on the last line` (allocate(110, [50,50]) → 50, 60, shorts 0,0); allocate(70,[50,50]) → 50,20 short 0,30; total 0 → all short.
- [ ] RED → GREEN → commit `feat: fill order and allocation`.

### Task 4: Report parsers and matching
**Files:** Create `src/lib/reports/fabricReceived.js`, `cutting.js`, `printing.js`, `embroidery.js`, `detect.js`, `src/lib/dailyMatch.js`; tests `tests/reports.test.mjs`, `tests/dailyMatch.test.mjs`; fixtures already in `tests/fixtures` (`fabric-received.xlsx`, `cutting.xls`, `printing.xlsx`, `embroidery.xlsx`).
**Interfaces:**
- `parseFabricReceived(rows): Receipt[]`, `Receipt = { so, styleName, material /* no leading zeros */, description, batch, unit, movement, qty /* − if movement ≠ 101 */, postingDate }` (subtotal rows skipped).
- `parseCutting(grid): Progress[]`, `parsePrinting(grid): Progress[]`, `parseEmbroidery(grid): Progress[]`, `Progress = { source, day, so /* as printed, normalized */, soIsSuffix:boolean, styleName, colorCode, part:string|null, partName:string|null, orderQty, values: {…} }` — cutting `values = { cut_total, sew_input_report }` from header-named columns `Total Cutting`, `Total Input`, day = `Production Date` cell; printing `{ print_in, print_out }` from the `Total` under `Received status` and under `Delivery  Status`, part = MPO, partName from its `Sub Total` row; embroidery `{ emb_in, emb_out }` from `Total` under `Input Status` / `Delivery Status`, part = `Emb Part`. Columns are found by header text, never fixed positions; carry SO/style down blank cells (cutting).
- `detectReport(sheets: Record<string, any[][]>): { kind: 'fabric'|'cutting'|'printing'|'embroidery', grid } | null`.
- `matchProgress(records, ctx)`, `matchReceipts(receipts, ctx)` with `ctx = { orders: [{ soNo, soId, styles:[{ id, sapName }], aliases:[{ source, alias, styleId }], fabrics:[{ id, styleId, material }] }] }` → `{ matched, unknownStyles:[{ source, soNo, alias, styleOptions }], ignored:number }`. SO: exact, or for `soIsSuffix` the unique SO ending with it (else ignored + counted). Style: same name ignoring case/spaces/punctuation, else saved alias for that SO + source, else unknown.
- [ ] Tests on fixtures: fabric received — SO 30003525 1 receipt, material `1500080821`, qty 150, posting 2026-11-29; cutting — day 2026-11-29, SO `3525` suffix, PADDY PROX6736 001 cut 1440, PAULE X(4210 059 cut 1764; printing — 30003525 PADDY PRO-9102 002 print_in 765 print_out 765, part `76182`, partName `Moon`; embroidery — 30003525 `Paddy Pro 9102` 002 emb_in 2511 emb_out 2506; matching — embroidery style `unknown style is asked, not guessed`; `ambiguous SO suffix is not matched` (ctx with 30003525 and 30013525).
- [ ] RED → GREEN → commit `feat: daily report parsers and matching`.

### Task 5: Progress rows and data stores
**Files:** Create `src/lib/progress.js`; modify both stores (+parity), `getOrder` returns `daily_progress` and `fabric_receipts` per style/fabric; tests `tests/progress.test.mjs`, `tests/dbDemo.test.mjs`.
**Interfaces:** `buildProgressRows(matched: Progress[], latest: Map<"styleId|code", row>): row[]` — per style+color+day: cutting fields as given; print/emb = min over parts, `parts = { print:{part:{in,out,name}}, emb:{…} }`; only fields that changed vs `latest` (rows unchanged → none). `latestByColor(progressRows) → Map`. Stores: `getMatchContext()`, `saveReceipts(rows /*{fabric_id, posting_date, batch, movement, qty}*/)` (replace per fabric + posting date), `saveProgress(rows)` (upsert on style_id,color_code,day, merging fields), `saveAlias(soId, source, alias, styleId)`, `setSewInput(styleId, colorCode, day, value, source)`.
- [ ] Tests: `same report twice stores nothing new`; lowest part wins; receipts replace same posting date; sew input source saved.
- [ ] RED → GREEN → commit `feat: progress rows and daily data in both stores`.

### Task 6: Daily uploads screen
**Files:** Create `src/browser/pages/dailyUploads.js`; modify `app.js` (route `#/daily`, menu "Daily uploads"); e2e `scenario_6_daily.py`.
- Drop any of the four files → per file: kind, report date, rows read, rows for our SOs, ignored; unknown styles → one dropdown each (SO's styles) → remembered via `saveAlias`; **Save** stores receipts + progress, shows "N new figures saved".
- [ ] E2E: SO-3525 saved; drop all four; embroidery asks for `Paddy Pro 9102` → choose PADDY PRO-9102 → Save; dropping again saves 0 new figures.
- [ ] Commit `feat: daily uploads screen`.

### Task 7: Fabric received and balance
**Files:** modify `src/lib/views.js` (`buildFabricRows` adds `received`, `balance`, per week `covered`), `fabricView.js`; tests in `tests/views.test.mjs`, e2e.
- Received = Σ receipts; balance = max(totalReq − received, 0); weeks covered in date order (received fills earliest week first; within a week by fill order is not needed — weeks are the unit).
- [ ] Test: SO-3525 + fabric received fixture → material 1500080821 received 150.
- [ ] Commit `feat: fabric received, balance and week coverage`.

### Task 8: Production on the Shipment screen
**Files:** modify `src/lib/views.js` (`buildShipmentRows` gets allocated cut/print/emb/sew + status), `shipmentView.js` (sewing input panel per style + color: input, "cutting report says N [Use ▸]", "Fill all from cutting report"); tests, e2e.
- Per style + color: latest totals; allocate each stage over that color's ship lines in fill order (`lastCountry` from buyer); cutting balance = qty×(1+cut%) − cut, sewing balance = qty×(1+sew%) − sew per row; status = `not started` (cut 0) · `short by X` (sewing allocated < qty) · `covered`.
- [ ] Tests: SO-3525 PO 91 + cutting fixture: PADDY PRO-9102 002 cut 2616 over lines in fill order (Canada/USA 29-Dec first, Germany last on 05-Jan).
- [ ] E2E: type sewing input 1200 → saved with source manual; "Use ▸" copies cutting-report Total Input.
- [ ] Commit `feat: production columns, sewing input and status`.

### Task 9: Spec, docs, package
- [ ] Spec §9/§11 add owner decisions; `docs/modules.md`; `build-status` project doc; `tools/package.sh`; full check `npm run check`.
