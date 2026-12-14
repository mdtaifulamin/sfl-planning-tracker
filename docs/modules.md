# Module map

One file, one job. To change a behavior, find its file here and edit only that file.

| File | What it does |
|---|---|
| `src/lib/normalize.js` | German numbers, dates (Excel/Date/DD.MM.YYYY → ISO), SO numbers without leading zeros |
| `tests/helpers.mjs` | Loads sample files for tests (Excel rows, PDF text items) |
| `src/lib/colorCode.js` | Finds the 3-digit color code in any color text (SAP, fabric, PDF, reports) |
| `src/lib/countries.js` | Delivery address → country (default map + buyer's saved map) |
| `src/lib/columns.js` | Shared Excel helpers: required-column check, read cell by header |
| `src/lib/parseShipDates.js` | SAP ship-date export → order lines (style, color, size, PO, qty, date) |
| `src/lib/parsePrices.js` | SAP price export → price lines |
| `src/lib/parseFabricBooking.js` | Fabric booking → fabric rows with color code |
| `src/lib/parsePoPdf.js` | HUGO BOSS PO PDF → PO header + items (country, IHOD) + color × size grid, with warnings |
| `src/lib/checks.js` | SAP vs price file vs PO PDF: missing POs, size qty differences, date differences |
| `src/lib/fabricCalc.js` | Total required, fabric order qty, fabric per shipment, week buckets |
| `src/lib/autoMatch.js` | First-pass color links by exact 3-digit code; link status (matched / need you) |
| `src/lib/importRows.js` | Parsed files → database row shapes (SO/styles/lines/fabrics; PO items with corrections) |
| `src/config.js` | Supabase URL + key. Empty = demo mode |
| `src/browser/db.js` | The one data door for all pages; picks Supabase or demo store |
| `src/browser/dbSupabase.js` | Real shared store (Supabase) |
| `src/browser/dbDemo.js` | Demo store in this browser; same functions as dbSupabase.js |
| `supabase/schema.sql` | All tables, permissions, change log, orders summary view |
| `supabase/test/run.sh` | Tests schema.sql on a temporary local Postgres |
| `docs/setup.md` | One-time setup steps for the owner |
| `index.html`, `styles.css` | The single page and the whole look |
| `vendor/` | Copied libraries: Supabase, SheetJS, pdf.js (no CDN needed) |
| `src/browser/ui.js` | Shared screen helpers: h() element builder, number/date formatting, error box |
| `src/browser/app.js` | Router (#/address → page; the 9 report host tabs go through `reports/host.js`), top bar, sign-in guard |
| `src/browser/pages/login.js` | Sign-in screen |
| `src/browser/pages/orders.js` | Orders list (start page) |
| `tests/e2e/` | Browser checks in headless Chrome, demo mode (`npm run e2e`) |
| `src/lib/soUpdate.js` | Update tab: new / changed fabric lines compared with the saved ones (nothing removed) |
| `src/browser/pages/updateSo.js` | Update tab of one SO: fabric booking update, ship-date (+price) update with diff, new PO PDFs |
| `src/lib/importDiff.js` | Re-import comparison (added/removed/changed); keeps PO corrections |
| `src/lib/detectKind.js` | Recognises ship-date / price / fabric booking file from headers |
| `src/lib/orderData.js` | Saved order → parsed shapes, so checks/calcs run on saved data |
| `src/browser/files.js` | Reads dropped files: Excel sheets → rows; PDF → text items |
| `src/browser/pages/importWizard.js` | Import SO screen: drop files, summary, checks, re-import diff, save |
| `src/browser/pages/poReview.js` | PO PDFs screen: saved/missing POs, upload, banner vs PDF totals and SAP, confirm/cancel |
| `src/browser/pages/poGrid.js` | One PO item block: country, IHOD, editable color × size grid with totals |
| `src/browser/pages/colorMatch.js` | Colors screen: fabrics · SAP colors · PO colors with drag-to-link lines |
| `src/lib/views.js` | Numbers for Fabric view (per fabric, per IHOD week) and Shipment view (per PO item + color) |
| `src/browser/pages/soNav.js` | Menu on every SO screen (PO PDFs · Colors · Fabric · Shipment) |
| `src/browser/pages/flagsPanel.js` | Grouped checks for an SO: one mark-checked + note per group, checked ones folded |
| `src/browser/pages/fabricView.js` | Fabric screen (like the Fabric sheet): leftover editable, received, balance, week coverage colours |
| `src/browser/pages/shipmentView.js` | Production screen: lines (PDF or SAP*), priority, production split in fill order, sewing input panel, allowances |
| `src/browser/pages/settings.js` | Buyers (last country, address map) and users |
| `tools/package.sh` | Builds `dist/planning-tracker-site.zip` for upload to Cloudflare Pages |
| `src/lib/shipLines.js` | Shipment lines of a style + color, PDF first (SAP only for POs without a PDF) |
| `supabase/updates/` | One-time update scripts for databases created earlier (run in SQL Editor) |
| `src/lib/flagGroups.js` | Groups checks per PO + color; spots "SAP sizes shifted by one" |
| `src/lib/allocate.js` | Fill order (priority → IHOD → last country → PO → item) and splitting totals over lines |
| `src/lib/reports/grid.js` | Shared report helpers: find header rows/columns by text, report date |
| `src/lib/reports/detect.js` | Recognises fabric received / cutting / printing / embroidery workbook |
| `src/lib/reports/fabricReceived.js` | Fabric received report → receipts (reversals negative) |
| `src/lib/reports/cutting.js` | Cutting summary → per color Total Cutting + Total Input |
| `src/lib/reports/printing.js` | Printing report → per color + part print in/out (also shared part reader) |
| `src/lib/reports/embroidery.js` | Embroidery report → per color + part emb in/out |
| `src/lib/dailyMatch.js` | Ties report rows to SOs, styles (name or saved alias) and fabrics |
| `src/lib/progress.js` | Report rows → daily figures per style + color + day (lowest part, only changes stored) |
| `src/browser/pages/dailyUploads.js` | Daily uploads screen: drop the 4 reports, confirm unknown style names, save changes |
| `src/lib/readyToArchive.js` | Ready-to-archive rule: all POs have a PDF + one month after the latest PO-PDF ship date (or admin mark) |
| `src/lib/archiveFile.js` | Restore-file format (make/parse/validate) and archive file names |
| `src/lib/archiveSheets.js` | Rows of the archive workbook (Fabric, Shipment, PO items, receipts, history, links, checks, change log) and the Orders sheet |
| `src/browser/pages/archiveSo.js` | Archive SO screen: ready status, admin mark, two downloads, typed delete |
| `src/browser/pages/archived.js` | Archived log and admin restore from a restore file |
| `src/browser/pages/styleFilter.js` | Style search + drop-down used on Fabric and Shipment screens |
| `src/lib/shipmentWeeks.js` | Shipment week (Monday; Mon–Thu that week, Fri–Sun the Monday before), month, and the date a line is grouped by |
| `src/lib/leadDays.js` | Item types and fabric lead days (10; Jacket and Trouser 15) |
| `src/lib/parseBuyerPlan.js` | Reads the buyer ex-factory plan file into shipment lines (PO + item + seq) |
| `src/lib/shipmentDiff.js` | What the buyer changed between two uploads (moved dates, qty, added, removed) |
| `src/lib/planRows.js` | Buyer-plan line ⇄ database row, shared by both data stores |
| `src/lib/shipmentRisk.js` | At-risk rules per shipment line (fabric open, fabric late, cut behind), as of a day |
| `src/lib/lineFacts.js` | Fabric and cut facts per shipment line (PO + item) as of a day; each SAP delivery-date line of a PO without PDF keeps its own cut qty; `applyOverrides` puts the planner's corrections on them |
| `src/lib/shipmentSheet.js` | Builds one week (or month) as the owner's sheet: styles, their lines, ONE cumulative fabric row per fabric + color for the whole style (all countries added up), Total per style; `correctionWrites` shares a typed correction between the PO items behind a row; `periodsOf` lists the weeks that have lines |
| `src/lib/weekSheetGrid.js` | Rows for the Excel download: main sheet in the owner's layout (named by the Monday) and the pending-fabric sheet |
| `src/lib/units.js` | Which fabric lines are counted in pieces (trims) |
| `src/lib/columnFilter.js` | Rules of the Excel-style column filters (values, from/to, row visible) |
| `src/browser/columnFilter.js` | The ▾ filter pop-up in table headings (week sheet, risk window) |
| `src/lib/sewingLines.js` | The planner's per-line sewing input, two remarks and ok mark on the Production screen: applies them to the rows, colour total, week mark roll-up |
| `src/lib/sewingWeeks.js` | Input balance, order qty per shipment week and the ✓ / ✗ mark cycle of the Sewing input table |
| `src/lib/orderList.js` | Sort (default SO number), search and neighbours for the Orders list and the SO switcher |
| `src/lib/fabricPart.js` | Garment part from the letters after the bracketed colour in a fabric description (CO collar, CU cuff, BO bottom, PL placket, NE neck) |
| `src/lib/sheetLayout.js` | The Excel look of the week sheet as plain data: row kinds, number formats, widths, SO + Style merges, frozen panes, filter, print setup |
| `src/browser/styledExcel.js` | Paints that layout into a formatted .xlsx with ExcelJS (vendor/exceljs.min.js, loaded only at download time); live formulas with cached results; report formats `dateLong` / `pct0` / `pct1` |
| `src/browser/pages/weekSheet.js` | Draws that sheet (lines down the left, cumulative fabric down the right of the same rows): typed boxes (scan, short, TR, line no, remarks, cutting status, merchandiser) and the Correct form |
| `src/browser/pages/shipments.js` | Shipments screen: upload, week picker, At risk and Moved by buyer for that week, the week sheet, as-of date |
| `src/lib/shippedFile.js` | Reads the shipped-quantity Excel file: finds the heading row, guesses which column is date / PO / SO / style / shipped / excess / short from common spellings, remembers nothing itself (signature of the headings), parses rows |
| `src/lib/shippedMatch.js` | Ties file rows to styles: by PO, then SO + similar style name, then an assigned style name (alias), then an exact style name |
| `src/lib/shippedGrid.js` | The day-by-day month view of the shipped file (style rows, PO rows under them, unmatched last) and its Excel rows |
| `src/lib/forecast.js` | The forecast numbers per style: order qty (+ excess), shipped, short, balance, price/pcs, fabric, past due, month and day buckets, flags, corrections |
| `src/lib/forecastGrid.js` | The forecast table (frozen columns, month blocks with optional days, extra columns, total row) for the screen and the Excel download |
| `src/lib/formula.js` | The small formula engine of the planner's own columns (`=[Balance]*[Price/pcs]`, SUM IF MIN MAX ROUND ABS AVERAGE) |
| `src/lib/gridNav.js` | Excel-like keyboard movement and block copy for the grid (pure functions) |
| `src/browser/allOrders.js` | Reads every active order in full (Forecast and Shipped file tabs) |
| `src/browser/pages/gridView.js` | The Excel-like grid: sticky header, frozen columns, total row, keys, block select, Ctrl+C, in-place editing of typed columns |
| `src/browser/pages/shipped.js` | Shipped file tab: upload, column mapping (remembered), matching check, assign style names, save (replaces the file's dates), day-by-day month view, Excel download |
| `src/browser/pages/forecast.js` | Forecast tab: range, grid, flags and corrections, shared extra columns, Excel download |
| `src/lib/columnFix.js` | Import SO: finds the columns a SAP parser needs that the file lacks, suggests the most alike heading, copies the chosen column under the expected name; signature to remember the choice |
| `src/lib/commonItems.js` | Fabric lines common to every style (hangtag loop): left off the Colors screen, never "need you", never linked to one colour |
| `src/lib/lineEdits.js` | The planner's own corrections to SAP lines (colour code, ship date, price) per PO + colour: validate, apply on read (raw value kept in `_raw`), group for the edit screen |
| `src/browser/pages/editData.js` | Edit data screen (per SO): change a PO + colour's code / ship date / price with a reason; marked "edited"; Clear returns to the file's value |
| `src/lib/classifyFile.js` | Says what a dropped file is (SAP files, daily reports, buyer plan, shipped-quantity file; PO number from a PDF's name) from headings only |
| `src/browser/handoff.js` | Holds the files the Upload box sorted until the right screen opens and takes them |
| `src/browser/pages/upload.js` | Upload screen: drop any mix of files, see what each is, and open the screen that handles them (opens by itself when all go to one screen) |

## Custom reports

| File | What it does |
|---|---|
| `supabase/updates/2026-12-22-custom-reports.sql` | The `custom_reports` table (one row per report recipe, never figures), `profiles.can_build_reports`, `can_build()`, who-sees/changes rules, `cr_guard` (owner change admin-only, version +1, who/when); also at the end of `supabase/schema.sql` |
| `src/lib/customReports/storeRules.js` | Save rules shared by both stores: report tabs, name ≤ 40, shared with ≤ 50, recipe has a version and is < 64 KB, who may build, row → report, the "changed by X" error (`code 'CHANGED'`) |
| `src/browser/dbSupabase.js`, `src/browser/dbDemo.js` (report part) | `listReports` (`{notReady:true}` before the SQL; the demo store re-reads reports from browser storage so two tabs see each other's saves), `saveReport` (version check), `deleteReport`, `listUsersForSharing`, `canBuildReports`; `adminUser('set-role', { userId, can_build })` |
| `src/browser/pages/settings.js` (Users) | "Can build reports" tick per user, hidden until the SQL update is run |
| `tests/customReports.store.test.mjs` | Save rules and the demo store's report functions (who builds, sees, changes; version conflict; persistence) |
| File | Job |
| `src/lib/customReports/datasets.js` | The 8 ready-made report data sets (registry): grain, needs, params, column meta, `build(loads, params)`; `ready` only when its golden test passes |
| `src/lib/customReports/sets/columns.js` | Column-meta helpers (text / date / number / allocated), blank rule, colour names |
| `src/lib/customReports/sets/orderLines.js` | Order lines: the Shipment screen rows (ship line × colour) + ship week, cut %; country of a SAP-built line from the buyer plan Destination of its PO, else "No PDF" |
| `src/lib/customReports/sets/fabricBooking.js` | Fabric booking: the Fabric screen rows (style × fabric × colour slice) with Excess / Leftover as the slice's share |
| `src/lib/customReports/sets/fabricByLine.js` | Fabric by ship line: the week-sheet fabric facts per PO item × fabric × colour, balance = need − received |
| `src/lib/customReports/sets/fabricReceived.js` | Fabric received: SAP postings of a date range (default last 90 days) |
| `src/lib/customReports/sets/shipmentLines.js` | Shipment lines: buyer-plan lines with the Shipments screen risk, ship week and month (Week by Proposed IHOD / Actual IHOD / Ex-factory date), country = Destination without item no |
| `src/lib/customReports/sets/progress.js` | Production progress: latest totals per style × colour, or day output (`dayDeltas`: change of the running totals) |
| `src/lib/customReports/sets/shipped.js` | Shipped: shipped-file rows with ship week |
| `src/lib/customReports/sets/forecastVsShipped.js` | Forecast vs shipped (month): one row per SO \| style of a month (default this month): buyer-plan qty of the month (Date by Proposed / Actual / Ex-factory, else the app's PO date), due till today, shipped-file qty of the month till today (shippedMatch: PO, SO + style, aliases), excess, short, balance, behind, achievement, price and USD values; plan-only SOs / styles and unknown shipped rows as "Not in app" rows, so Σ forecast = plan lines of the month and Σ shipped = shipped rows of the month till today |
| `tests/customReports.forecastVsShipped.test.mjs` | Golden totals of Forecast vs shipped (month): hand-worked style figures, 1st / last day, after-today rows left out, past / future month, Actual / Ex-factory basis, aliases, loader needs, Dhaka "today" (not the UTC day) |
| `src/browser/reportData.js` | Loads what a data set needs once per session (shared between sets; shipped-file aliases from `getShippedMeta`, none when it fails), builds its rows, 50k cap, local "today", `clearReportCache()` for Refresh; "Data as of" = the oldest read time of the loads used |
| `src/lib/customReports/chartMath.js` | Chart arithmetic as plain data: nice axis ticks, scales, number text (full / short), category label layout (flat, slanted, every n-th), the "Others" bucket (top 11 + Others), stacking, and the geometry of bar, stacked bar, line, donut (≤ 6 slices) and Flow charts; the six chart colours (≥ 4.5:1 on white) |
| `src/browser/chartSvg.js` | Draws those charts as hand-made SVG in a `div.chart`: legend in text, values written on the chart, series told apart by pattern / marker shape as well as colour, a hidden `table.sr-only` of the same numbers; `mountChart` redraws at the box's width (readable on phones) |
| `src/lib/customReports/excel.js` | Excel download of a report as layouts for `styledWorkbookBlob`: one sheet per table block (same cells as the screen, groups folded with outline levels, bold subtotals and grand total as SUBTOTAL formulas, grey "–" for divide by zero, screen formats, "groups overlap" notes, frozen header) plus a Summary sheet (KPIs, chart data, Flow stages); report name, tab, filters in words, "Data as of", and the "Downloaded by" footer on every sheet |
| `src/lib/formula.js` | (extended) Report formulas: DIVIDE AND OR NOT IFBLANK ISBLANK TODAY DAYS WEEK MONTH and `&`; with `{div0: DIV0}` a ÷0 gives the "–" marker instead of blank (forecast unchanged) |
| `src/lib/customReports/formulaText.js` | Calculated-column formulas saved by key `[k:qty]`, shown by label `[Order qty]`; "Unknown column [X] – did you mean [Y]?" |
| `src/lib/customReports/engine.js` | Report block + data set rows → table model (calc columns, filters, sort, 2 group levels, subtotals, grand total, preview over 20,000 rows; ratio totals only over summable columns, without ÷0 rows; `onceSplit` when groups split a count-once key), chart (top 11 + Others), KPI, Flow, drill rows |
| `src/lib/customReports/format.js` | How a report value reads: int / dec1 / dec2 / pct / date / text; blank empty, ÷0 "–", "mixed units" |
| `src/lib/customReports/recipe.js` | Saved report shape: new recipe / block, upgrade old recipes, "Column missing: X – pick a replacement" check, the 7 starter templates (the 7th, "This month: forecast vs shipped", on the Forecast tab: KPIs, bar by style, SO › style table) |
| `tests/customReports.engine.test.mjs`, `tests/customReports.recipe.test.mjs` | Engine golden totals (SO 30003525), DIV0, blank vs 0, filters, calc loops, preview, charts, KPI, flow; recipe migration, missing columns, templates; the forecast-vs-shipped template (KPI = Σ shipped ÷ Σ due, bar top 11 + Others, SO subtotals) |
| `src/lib/customReports/screen.js` | The small rules of the report screens: reports of a tab in strip order, who may change / delete, Move ←/→ as sort numbers, near-duplicate name warning, "(copy)" names, "Search first" (reports on the same data set), ▾ column filter → report filters, the 6 formula examples, the "Data as of" stamp numbers |
| `src/browser/reports/host.js` | Puts reports into the 9 host tabs (called by `app.js`): `#/<tab>` = the tab's own page with the strip under its heading, `#/<tab>?r=<id>` a report, `?r=<id>&edit=1` / `?r=new` the builder; a report not shared with you is refused |
| `src/browser/reports/strip.js` | The sub-tab strip (`role=tablist`): built-in view, the reports you may see, "+ New report" for builders; ⋯ menu (Edit, Duplicate, Share, Rename, Move ←/→, Delete, owner + last edit); one grey "Reports – waiting for database update" pill before the SQL |
| `src/browser/reports/viewer.js` | A saved report: title, "View only – not saved" chip, "Data as of … · N rows · N filters" + Refresh, 12-column block grid, ▾ column filters never saved, "Download Excel" (`excel.reportLayouts` + `styledWorkbookBlob`) |
| `src/browser/reports/blocks.js` | One block from its model: table (folding groups, bold subtotals, grand total, ▾ filters, resizable columns), KPI card, bar / stacked / line / donut ("Show as table", bars clickable), Flow, Note; ⓘ on every total, bar and KPI; "–" for ÷0, "mixed units", ⓘ "counted once …, so groups overlap" |
| `src/browser/reports/run.js` | Works out every block of a report (data set rows via `reportData.js`, then the engine); used by viewer, builder preview, drill drawer and Excel so all show the same figures |
| `src/browser/reports/builder.js` | The builder: template picker (7 templates + Blank), 360px side panel beside the live preview, name with near-duplicate warning, Save with the "Changed by X – Reload / Save as copy" banner; desktop only |
| `src/browser/reports/sections.js` | The builder's folding sections: Data (set, grain, options, "Search first") → Columns (or chart axis / figures, KPI, Flow stages, Note text) → Calculated (chips, examples, result on 3 rows, plain errors) → Filters → Group & totals → Blocks (add, S/M/L, ↑↓) → Look |
| `src/browser/reports/share.js` | Name picker with chips (owner and admins locked, ≤ 50 people) and the ⋯ › Share window |
| `src/browser/reports/drill.js` | "How was this made?" drawer: the figure, its formula in words, filters, row count, the first 50 rows with "Open SO" |
| `src/browser/reports/dialogs.js` | The report screens' small windows (any content, type a name, are you sure?) in the app's pop-up look |
| `tests/customReports.screen.test.mjs` | The screen rules above (strip order, rights, move, duplicate names, copy names, search first, ▾ filters, examples, stamp) |
| `tests/e2e/scenario_25_reports.py` | Browser: template → calc → group → rename → share → Excel (total = screen); refused by URL; two-editor banner; read-only "View only"; ÷0 "–"; waiting pill; charts, KPI, Flow, drill drawer, phone layout; screenshots; "This month: forecast vs shipped" on the Forecast tab after a plan + shipped file dated around today (KPIs = hand-worked figures, Excel Summary) |
| `src/lib/planPos.js` | Buyer-plan lines grouped per PO (pcs, lines, earliest Proposed IHOD) for the Delete POs window |
| `src/browser/pages/deletePosDialog.js` | Shipments file › Delete POs: tick POs from a wrong ex-factory file, delete them (marked removed), Undo |

## Tab access (groups of tabs per user)

| File | What it does |
|---|---|
| `src/lib/tabGroups.js` | The fixed list of 5 groups (Planning: today, routine, orders, archived · Pre-production · Uploads: upload, daily · Fabric & Store: received, store · Shipping: shipments, forecast, shipped; SO screens and Import SO belong to Planning; Settings is no group), levels None / View / Edit, `levelOf` / `tabLevel` / `canSeeTab` / `canWriteTab` (admin always edit; `tab_access` null = follow the role; missing group = none; report host tabs follow their tab), `landingHash`, `cleanTabAccess`, role defaults, and `WRITE_GROUPS` (which store function writes for which groups) with `writeRefusal` |
| `src/browser/writeGuard.js` | Wraps the data store in `db.js`: a person with View / None for every group a save belongs to is refused at once with "You have view-only access to …" (both stores). Not applied to people with no custom access |
| `src/browser/viewOnly.js` | On a View-level tab switches off typed boxes in tables, file boxes and save / add / delete style buttons (and again after redraws); filters, week pickers and downloads keep working. A convenience on top of the guard and the database |
| `src/browser/app.js` (access part) | Top bar shows only the tabs the person may see, a hidden tab's address shows "You do not have access to this section", `VIEW ONLY` tag, sign-in lands on the first allowed tab |
| `src/browser/pages/settings.js` (Users) | **Access** button per non-admin user (None / View / Edit per group, Save access, Same as role) and the same group boxes in *Add a user* (start from the chosen role); hidden until the SQL update is run |
| `supabase/updates/2026-12-23-tab-access.sql` | `profiles.tab_access`, `tab_groups()`, `group_level()`, `tab_group_tables` (table → owning groups), `can_write_table()`, `can_write()` and `enforce_can_write()` per table, `profiles_guard` (nobody but an admin changes their own is_admin / read_only / tab_access); also at the end of `supabase/schema.sql`. Writes are enforced per table, reads are not (hidden in the app only) |
| `supabase/functions/admin-users/index.ts` | `create` takes optional `tab_access`; `set-role` / `setRole` takes `tab_access` (object, or null = same as role), validated against the same group list |
| `tests/tabGroups.test.mjs` | Level rules (null = role, admin override, missing = none, unknown keys), tabs and report hosts, landing tab, `cleanTabAccess`, write refusals, demo store set / clear / bad values, write guard, SQL and edge function list agree |
| `tests/e2e/scenario_26_tab_access.py` | Add a Shipping-View user from Settings, sign in as them: nav, no-access pages, read-only Shipping inputs, refused save; admin unaffected; Planning Edit + Uploads View; a user with no sections |
