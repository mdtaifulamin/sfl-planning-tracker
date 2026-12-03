# Planning Tracker Web App — Design (v1)

Square Fashions Ltd · Planning team · Drafted 30 Nov 2026 · Status: **APPROVED 30 Nov 2026**

## 1. Intent — why we are building this

After an order is placed, Marketing & Merchandising hand Planning a set of documents (SAP sales-order exports, a fabric booking, buyer PO PDFs). Today planners rebuild an Excel production file from these by hand for every SO: color-wise order qty, color-wise fabric need, fabric received vs balance, shipment-wise requirement, and cutting → print → embroidery → sewing progress per PO/country.

That file works, but it is slow to build, dates in the SAP Excel are sometimes wrong, color codes don't always match across documents, and several planners need the same live picture. The app replaces the manual file with one shared web app that reads the documents directly and keeps the numbers current.

**Success looks like:** a planner uploads an SO's documents, confirms color links, and in minutes sees — per style, color, PO item and country — what is ordered, what fabric is needed, what has arrived, what is produced, and which shipments are at risk.

## 2. Users

- Several planners at Square Fashions, each with their own login, all seeing the same orders.
- Every change records who made it and when.
- Roles: all planners can view and edit everything; one admin adds and removes users and archives/deletes completed SOs.

## 3. Goals, non-goals, anti-goals

**Goals (v1)**
1. Import an SO from: SAP ship-date Excel, SAP price Excel, fabric booking Excel, buyer PO PDFs (HUGO BOSS layout first).
2. Planner-controlled color matching across order / fabric / PO (auto-match by 3-digit code, drag-line to fix).
3. Fabric tracking per style + fabric material: required, excess, leftover, total required, received (from daily receive uploads), balance.
4. Shipment view per PO item (country + delivery address + IHOD), with fabric and production allocated to it.
5. Production tracking (cutting, print in/out, embroidery in/out, sewing) from the color-wise production report.
6. Mismatch flags between SAP Excel and PO PDF.
7. Export to Excel (reporting and backup).

**Non-goals (v1)**
- Line loading / capacity planning (covered by the separate Line Plan app).
- Trims and accessories other than fabric, collar and cuff.
- Finishing, packing, inspection and shipping documents.
- Buyers other than HUGO BOSS for PDF reading (design keeps room for them).

**Anti-goals — failure even if it "works"**
- Silently choosing between conflicting numbers (SAP vs PDF) instead of flagging.
- Guessing a color link the planner didn't confirm.
- Planners overwriting each other's work with no trace.
- Needing a programmer to keep it running.

## 4. Constraints

- **Free to run.** Supabase Free plan (500 MB database per project, 2 active projects, paused after 7 days without activity, no automatic backups) + free static hosting for the page.
- Maintained by a non-programmer through chat with Claude, so it should be simple: one front-end codebase, plain tables, no build server.
- Runs in a normal browser on office PCs.
- **Modular:** one file per job (each parser, each calculation, each screen in its own file), with a header comment stating what it does and what it depends on, and a module map (`docs/modules.md`), so any change can be made in one file without touching the rest.
- PDFs and Excel files are read in the browser; original files are not stored (keeps storage small).

## 5. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Web app + Supabase (Postgres database, logins) | Shared data, change history, smooth drag UI, scales to a full season. One-time ~30 min setup of a free Supabase account. |
| B | Google Sheets as database + web front end | Familiar sheets, but slow at thousands of size rows; drag UI and PDF reading harder; needs Google accounts. |
| C | Claude artifact with built-in storage | Fastest start, but every planner needs Claude access in the same org; harder to extend or move. |

**Picked A** — the only option that handles shared data, the matching screen and season-scale volume without hitting a wall.

## 6. Data model

```
Buyer (HUGO BOSS; settings: country-last rule = Germany)
 └─ SO (30003525)
     └─ Style (BOSS style no 50566736, SAP name "PADDY PROX6736", form name "Paddy Pro X", season, price)
         ├─ Garment color (code 001, names as seen in each source)
         │    └─ linked fabrics (many-to-many, see §8)
         ├─ Fabric material (SAP material no, grey material, description, UN KG/PC,
         │                   required, excess, leftover, received)
         └─ PO (4901977294, created date, season, terms)
              └─ PO item (00010 = country + delivery address + IHOD + priority)
                   └─ color × size qty  (from PDF)
```

Plus: daily fabric receipts (date, style, material, qty, uploaded by), production entries (date, style, color, one column per stage, uploaded by — see §12a), and an activity log.

## 7. Imports

| Source | Gives | Level |
|---|---|---|
| SAP ship-date Excel (Sheet1) | SO, style, color, size, PO, qty, delivery date, SO metadata | SO line (size × date) |
| SAP price Excel | net price per line | SO line |
| Fabric booking Excel | material, grey material, description, dia, UN, required, excess, inhouse/issue/stock | SO + style + material |
| Buyer PO PDF | PO no, item no, delivery address → country, IHOD, style no, form name, quality, color code + description, size qty, unit price, season, terms | PO item × color × size |
| Daily fabric receive Excel | received qty per posting date | SO + material (see §7a) |
| Cutting summary report (.xls) | total cutting; total sewing input (helper only) | SO + style + color (see §7a) |
| Printing report | print in (received total), print out (delivery total) | SO + style + color + part (see §7a) |
| Embroidery report | emb in (input total), emb out (delivery total) | SO + style + color + part (see §7a) |
| Sewing input | **entered by planner in the app** | style + color running total |

**PO PDF check & correction step (required).** After a PO PDF is read, the planner sees an editable review grid before anything is saved:
- Header: PO no, created date, season, terms, buyer contact.
- One block per PO item: item no, delivery address, country, IHOD; under it the color × size qty grid with row/column totals and unit price.
- Totals are compared with the PDF's own "Total Quantity" / "Total Value" and with the SAP Excel; differences are highlighted.
- Any cell can be corrected by hand. Corrected cells are marked, keep the original read value, and are logged (who, when, old → new).
- Planner clicks **Confirm** to save. Re-uploading the same PO later shows a comparison; manual corrections are kept unless the planner chooses to replace them.

Rules:
- **PO PDF is the source of truth for shipment date, country and PO-item qty.** SAP Excel is kept and compared, never silently overwritten.
- Re-importing a file updates in place; anything removed or changed is listed for the planner to accept.
- Country is derived from the delivery address (Filderstadt → Germany, Biggleswade → UK, Toronto → Canada, Savannah → USA, Shanghai → China, Hong Kong → Hong Kong); unknown addresses are asked once and remembered.

## 7a. Daily report formats (received 30 Nov 2026; used as-is, no department changes needed)

**Common rules**
- Reports cover all buyers; only rows whose SO exists in the app are stored.
- Production reports give **running totals**; the app stores the total per day and derives daily figures, so missed or repeated uploads are harmless. A row is stored only when a total changed since the last stored value (keeps the database small).
- Color codes are normalized to 3 digits (`59` → `059`, `002-BLACK` → `002`, `100 - WHITE` → `100`, `17 NORDIC BLUE` → `017`).
- **Style aliases:** a report style name not yet known for that SO (e.g. embroidery `Paule X ` for SAP `PAULE X(4210`) is shown to the planner once to pick the matching style; the choice is remembered per SO. Exact SAP names match automatically.
- Subtotal / total / blank rows are skipped.

**Fabric received** (`Fabric_Received_at_<date>.xlsx`, Sheet1): columns `Sales order`, `Sales order item`, `STYLE`, `Material`, `Material Description`, `Batch`, `Unit of Entry`, `Qty in unit of entry`, `Movement Type`, `Posting Date`. Match to booking on SO + material (ignore leading zeros: `1500080844` = `000000001500080844`). Every movement type is added with the sign the file gives it (returns and transfers are already negative in SAP, so they subtract by themselves). Uploading a file **replaces** stored receipts for the posting dates it contains.

**Cutting summary** (`.xls`, first sheet): header rows 4–5; data from row 6. SO, buyer and style are filled only on the first row of a block (carry down). SO is shown as the last digits (`3525`, `02258`) — match against the end of the app's SO number. Columns used: `Color`, `Order Qty`, `Total Cutting`, `Total Input` (sewing input, helper only). Its print/embroidery columns are not used (often empty).

**Printing** (first sheet, header rows 3–4): `Sales Order`, `Buyer`, `Pro. Area`, `Style` (SAP name), `MPO`, `Color & Code`, `Order Quantity`, Received `Total` → print in, Delivery `Total` → print out. The part name appears on the `Sub Total` row (`Front`, `Moon`, `L Slv`); a style + color can have several parts.

**Embroidery** (sheet `29-Nov-26`/date sheet; header rows 3–4): `SO`, `Buyer`, `Style` (short name — alias needed), `Emb Part`, `Fabric colour & code`, `Order qty(c/w)`, Input `Total` → emb in, Delivery `Total` → emb out. Part name on the `Sub Total` row.

**Several parts on one color:** print in/out and emb in/out for a style + color = the **lowest** part's figure (the garment is not ready until every part is done). Each part's own figure is shown on hover.

**Sewing input:** typed by the planner as the running total per style + color. Next to each color the app shows the latest cutting-report `Total Input` with a **Use ▸** button, plus **Fill all from cutting report** per style. Nothing is copied automatically. Each value records its source (manual / cutting report + date), user and time.

## 8. Color matching screen

- After import, three columns: **Order colors (SAP)** · **Fabric materials** · **PO colors (PDF)**.
- Auto-link where the 3-digit code agrees; everything else shown as ⚠ unmatched.
- Planner drags a line to link, drags it off to unlink.
- One garment color can link to several fabrics (body KG + collar PC + cuff PC); one fabric can serve several garment colors.
- Links are saved per SO + style and reused by fabric receipts and production uploads.
- Nothing unmatched is hidden or guessed; summaries show it as ⚠.

## 9. Calculations

**Fabric (per style + fabric material)** — mirrors the current Excel:
- Total required = Required + Excess − Leftover
- Received = sum of daily receipts for that style + material
- Balance = max(Total required − Received, 0)
- Order qty for the fabric = sum of order qty of the garment colors linked to it.

**Fabric per shipment** — required for a PO item = (PO item color qty ÷ fabric's order qty) × **Total required** (incl. excess and leftover, so shipment figures add up to the total — a deliberate change from the current Excel, which used Required). Received fabric is used up by PO items in **fill order** (below); each PO item shows required / covered / short.

**Production per shipment** — each stage's color total is allocated to PO items in the same fill order. Each PO item shows cut / sewn vs its qty, and a status: covered · short by X · not started.

**PDF first (owner decision 30 Nov 2026):** for a PO with a saved PDF, the PDF quantities (with the planner's corrections) are used everywhere — fabric order qty, week requirement, orders total, production allocation. SAP quantities are used only for POs with no PDF yet, marked `*`.

**Fill order** (fabric and production):
1. Manual priority set by a planner on a PO item (overrides everything).
2. Earliest IHOD first.
3. Same IHOD: buyer's "last" country goes last (HUGO BOSS: Germany); others by PO no, then item no.

**Allowances** — cutting balance = qty × (1 + cutting %) − cut; sewing balance = qty × (1 + sewing %) − sewn. Defaults 4% and 3%, editable per style.

## 10. Screens

1. **Login.**
2. **Orders list** — all SOs with buyer, styles, total qty, nearest IHOD, ⚠ count.
3. **Import wizard** — drop the files for an SO; check and correct what was read from each PO PDF (§7); see mismatches.
4. **Color matching** — §8.
5. **Fabric view** — mirrors the current "Fabric" sheet: one row per style + material, with weekly shipment columns (order qty / required / balance).
6. **Shipment & production view** — mirrors the current "Sewing" sheet: one row per PO item + color, with country, IHOD, actual ex-factory, price, qty, cutting, print, emb, sewing, balances, status; manual priority editable here.
7. **Uploads** — daily fabric receive and production report, with upload history (date, who, rows).
8. **Settings** — buyers (country-last rule, address → country map), per-style allowances, users.

## 11. Mismatch checks

- PO/qty present in one source and missing in another (e.g. PO 4901981183 missing from price file).
- Delivery date differs between SAP Excel and PO PDF.
- Color/size qty differs between SAP Excel and PO PDF.
- PO destinations not seen in SAP (e.g. China, Hong Kong in PO 4901977294).
- Unmatched colors or fabrics.

Each flag links to the rows involved; a planner can mark it "checked" with a note.

**Grouped (owner decision 30 Nov 2026):** checks are grouped per PO + color — one line, one note, one "Mark checked" per group, sizes shown on demand; checked groups fold away; when totals match but every size is one step off, the group says "SAP sizes look shifted by one".

## 12. Backup and running cost

- Everything runs on free tiers. Daily use keeps the Supabase project from pausing; if it ever pauses, it is restored from the dashboard.
- Free plan has no automatic backups, so the app has an **Export all to Excel** button; planners download a backup weekly.
- If the team later wants automatic backups and no pausing, Supabase Pro is $25/month — not needed to start.

## 12a. Scale

- ~2,000 styles per year, ~500 styles active at any time.
- Estimated size: ~300 MB for a full year kept live; ~75–100 MB for 500 active styles. Free limit is 500 MB.
- Design rules that keep it within free limits:
  1. Production stored as **one row per style + color + day**, with each stage (cutting, print in/out, emb in/out, sewing) as a column — not one row per stage.
  2. Original PDF/Excel files are not stored.
  3. Screens load one SO or a filtered set, never all styles at once (keeps it fast and within the 5 GB/month transfer allowance).
  4. **Archive completed SOs** (typically 3–4 months after import, once all shipments are done) — see §12b.
- Settings shows current database size, so the team sees well before the limit is reached. Fallback: Supabase Pro ($25/month, 8 GB), no app changes needed.

## 12b. Archive: back up to PC, then delete from Supabase

1. Orders list marks an SO **"Ready to archive"** when every PO item has an actual ex-factory date (planner can also mark it manually).
2. **Archive SO** button downloads two files to the PC:
   - an **Excel workbook** (readable): fabric sheet, shipment & production sheet, PO items with size breakdown, daily receipts, production history, color links, manual corrections and change log;
   - a **restore file** (same data in machine-readable form) so the SO can be loaded back into the app if ever needed.
3. The app deletes the SO from Supabase **only after** both files have downloaded and the user types the SO number to confirm. Deletion cannot be undone except by restoring from the file.
4. **Only the admin can archive/delete** (my call: it is irreversible, so one responsible person).
5. Archived SOs stay listed in an "Archived" log (SO, buyer, styles, total qty, archived by, date, file name) — a few bytes each — so anyone can see where the backup went.
6. **Restore SO** (admin): load a restore file to bring an archived SO back.

## 13. Left to the builder

- Front-end framework, styling, table component.
- Exact database tables, columns and access rules, as long as they implement §6 and record who/when.
- PDF parsing method for the HUGO BOSS layout.
- Hosting choice among free static hosts.

## 14. Open items (to settle before or during build)

None. (Report formats received 30 Nov 2026 — §7a.)

**Decided 30 Nov 2026:** fabric per shipment uses Total required (§9); all planners can edit everything, one admin adds and removes users; PO PDF review/correction step added (§7); daily report formats, lowest-part rule and planner-entered sewing input (§7a); modular structure (§4).
