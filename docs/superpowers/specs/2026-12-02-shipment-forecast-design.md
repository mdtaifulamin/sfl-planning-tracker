# Shipment Forecast tab — design (2 Dec 2026)

Status: BUILT (4 Dec 2026), owner approved approach A (in-app Excel-like grid) and asked for it to be built unattended. Calls made while the owner slept: first two columns (SO, Style) stay frozen; a month on the Forecast is the month of the shipment Monday (same rule as Shipments) while the Shipped file tab's day grid uses calendar days; Shipped column includes excess; extra Short and Unit columns; Past due and Later/no-date columns; late flag after 14 days. Builds on the week sheet (`2026-12-02-shipment-week-sheet-design.md`)
and the existing Fabric/Shipment numbers (`views.js`, `fabricCalc.js`, `shipLines.js`, `lineFacts.js`).

## Intent
The planner needs one sheet that answers, per style: how much is ordered, how much has left, what is still to go, what each
month of upcoming shipments is worth, and whether the fabric will be there for it. Today this is built by hand in Excel.
The new **Forecast** tab shows it as an Excel-like grid for the next four months, fed by the app's order data plus a
**shipped-quantity Excel file the planner uploads** (daily shipped qty).

## Goals / non-goals
- One row per style. Next four months by default; date-range picker; Excel download of exactly what is on screen.
- Moves like Excel: click a cell, arrow keys / Tab / Enter move, Shift+arrows select a block, Ctrl+C copies it, header row and
  the left columns stay in place while scrolling.
- Shipped file may have any column names and any style names; the app asks once, remembers, and lists what it could not match.
- Planner-added columns, shared by everyone: **text columns** (typed per style) and **calculated columns** (a formula over the
  grid's column names, e.g. `=Balance*Price`).
- Non-goals: not a full spreadsheet (no cell-by-cell formulas like `=C5+D7`, no typing over the app's computed numbers except
  "correct with reason"); no spreadsheet library; no automatic import from the shipping department's system; no change to the Shipments week sheet.
- Anti-goal: a shipped file must never silently change numbers. Every upload shows what it matched, what it did not, and what
  looks wrong before anything is saved.

## The grid (left to right)
Frozen left: **Style · Order qty · Shipped · Balance · Price/pcs · Fabric required · Fabric received · Fabric balance**.
Then **Past due** (open balance dated before the first month of the range whose date has already passed; owner, 4 Dec 2026: open qty dated inside a shown month stays in that month even when its date has passed, so a month always matches the buyer plan), then for each month in range:
**Qty · Value · Fabric req. · Fabric rec. · Fabric bal.**, with a `+` on the month header that opens its **day columns**
(planned qty per day; for past days in the range, shipped qty per day). Bottom row: totals. Fabric columns show the fabric's
unit (kg or yds); trims counted in pieces are left out of fabric columns.

## Numbers
- **Order qty** = all colors and all countries of the style added up (PO PDF lines first, SAP dates only for POs without a PDF — the existing `shipLinesForColor` rule).
- **Excess shipped** is added on top of the style's order qty. **Short shipped** is counted as short (it is not coming).
- **Balance** = order + excess − shipped − short, never below 0 per PO line (an over-shipment shows as a flag, not a negative).
- **Price/pcs** = qty-weighted average of line prices; each line's price is the PO PDF colour price, else SAP net price.
  **Month value** = planned qty × each line's own price (not the average).
- **Planned qty by month/day** = the open balance of each PO line, placed on that line's shipment date (Proposed IHOD,
  fallback Actual — every quantity sits on its exact date, so a month is the calendar month of that date (owner, 4 Dec 2026: the Shipments tab keeps its Monday weeks). A **Plot** choice per planner (remembered in the browser) switches between Day wise (exact date, the default) and Week wise with any opening day: each qty — open and shipped — sits on the opening day of its week, and the week counts in the month it opens in (owner's pick, 4 Dec 2026); [+] then opens week columns named "Wk <opening day>".
  Open balance of a PO line comes from the shipped qty of that PO (shipped file is per PO), taken against its lines earliest first.
- **Shipped value per month** = shipped qty by date × that PO line's price, shown for the months/days in range that are already past.
- **Fabric required (order)** = Required + Excess − Leftover of the style's fabrics (existing `totalRequired`), fabric received = sum of receipts, balance = required − received.
- **Month fabric required** = fabric needed for the pieces still shipping that month (existing `requiredForShipment`).
  Fabric already used by shipped pieces is taken out first; what is left of received fabric covers upcoming months earliest first.
  Month balance = required − covered.

## Shipped-quantity file
1. Planner picks the Excel/CSV file. The app finds the header row (first row with three recognisable names) and guesses
   columns from common spellings (PO / P.O. / Purchase order; SO / Sales order; Style; Date / Ship date / Invoice date;
   Shipped qty / Ship qty; Excess; Short).
2. **Mapping screen**: a drop-down per field (Date, PO, SO, Style, Shipped qty, Excess qty, Short qty) with five sample rows.
   Date and Shipped qty and (PO or SO) are required. The choice is remembered per header signature (the exact list of headings), so the same file layout is never asked twice; a changed layout asks again.
3. **Matching**: by PO number first (SO as backup, then style name as the last resort). Style names in the file are matched to the
   app's style names with the existing normaliser; the planner's pick for an unmatched file style is remembered as an alias.
4. **Check screen** before saving: matched rows, unmatched rows (list, with a picker to assign a style or to ignore), and flags.
5. **Re-uploading**: shipped rows are stored per ship date; uploading a file replaces every row of the dates it contains
   (daily, not cumulative — so re-sending an overlapping file never double counts).
- **Flags** (planner can correct each with a one-line reason; the correction replaces the shipped total of that PO, the file's rows stay):
  PO shipped more than ordered + excess; PO ship date passed by more than 14 days and a balance is still open;
  file rows with a PO not in the app; file style name that does not match the PO's style in the app.

## Added columns (shared)
- `+ Add column` at the right end of the left block: name + type (Text or Formula). Everyone sees the same added columns; any planner can add, edit or delete one.
- **Text column**: one typed value per style row, saved to the database.
- **Formula column**: written with the grid's column names (Order qty, Shipped, Balance, Price/pcs, Fabric required, Fabric received, Fabric balance, Past due, and
  the planner's other columns). Operators + − × ÷ ( ), comparison, and functions SUM, IF, MIN, MAX, ROUND, ABS. Checked live with a sample result; calculated per style row
  for the whole column. Division by zero shows blank, a mistake in the formula shows a clear message instead of saving. Circular references are refused.
- Added columns appear in the Excel download (formula columns as their values).
- A formula over a month's columns (e.g. `Jan Value`) is allowed; it follows the months on screen.

## Data (new; keyed by PO number so it survives archiving an SO)
- `shipped_uploads (id, file_name, uploaded_at, uploaded_by, date_from, date_to, row_count)`.
- `shipped_qty (id, upload_id, ship_date, po_no, so_no, file_style, style_name, shipped_qty, excess_qty, short_qty)`.
- `shipped_column_maps (signature text primary key, mapping jsonb)`; `shipped_style_aliases (file_style text primary key, style_name text)`.
- `forecast_corrections (po_no text primary key, shipped_qty, excess_qty, short_qty, reason)`.
- `forecast_columns (id, name, kind 'text'|'formula', formula text, position int)`; `forecast_cells (column_id, style_name, value text)`.
Same RLS as the shipment tables (planners read/write, admin deletes). Update script `2026-12-04-forecast.sql`, appended to `schema.sql`.

## Approaches considered
- **A. Grid built into the app, behaving like Excel (chosen).** Light, no new library, computed cells with corrections.
- B. Embed a full spreadsheet component. Real cell formulas and typing, but a heavy library and a risk to the zip hosting. The owner ruled it out: shared added columns by name cover the need.

## Build order (each part usable on its own)
1. **Shipped file**: parse, mapping screen, matching, check screen, storage + SQL, demo store.
2. **Forecast numbers + grid**: calculation library (tested), the Forecast tab with Excel-like navigation, month/day columns, range picker, flags list with corrections.
3. **Excel download** of the visible grid + a "Shipped by PO" check sheet.
4. **Added columns**: add/edit/delete text and formula columns, a small formula engine (tested), shown in grid and Excel.

## Calls I made (owner please check)
1. **"Shipped qty" column is read as the full quantity that left, excess included.** Excess is also added to the order qty as you said, so Balance = order + excess − shipped − short. If the file's shipped column excludes excess, tell me and Balance becomes order − shipped − short.
2. Past-due balance gets its own column instead of being pushed into this month.
3. Fabric columns are in the fabric's own unit; trims in pieces are excluded.
4. Day columns show planned qty for future days and actual shipped qty for past days.
5. 14 days is the threshold for the "date passed, balance still open" flag (changeable later in Settings).
6. Re-upload replaces by date, never adds.
7. Added columns are shared by everyone (owner's choice); formulas work by column name, not cell address.


**Typed values from the Shipments file (owner, 5 Dec 2026):** the forecast's monthly fabric figures use the Shipments file's corrections (Fabric QTY / Received fixed with the Fix button) and its balance adjustment (Bal. adj.): fabric still to get for an open line = required − covered − its share of the adjustment (never below 0).
