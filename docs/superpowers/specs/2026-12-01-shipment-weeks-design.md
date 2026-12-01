# Shipment weeks — design (1 Dec 2026)

Status: waiting for owner approval. Nothing built yet.

## Intent and why
The planner (Square Fashions Ltd, Hugo Boss) tracks shipments by week and rebuilds a weekly Excel file by hand after every
buyer update (buyer plan file arrives twice a week). The app should do this: show what is at risk of missing its shipment,
what the buyer moved, and each week's shipments, across all SOs, and produce the weekly file.

## Goals
1. Upload the buyer plan file (`Ex-factory plan…xls`, sheet "Ex-factory for all SFL"); keep the lines of SOs the app holds.
2. A cross-SO **Shipments** screen with, top to bottom: **At risk**, **Moved by buyer since last upload**, **Shipments by week**.
3. Planner types Scan qty, TR, Line number, Remarks per shipment line, and can correct any computed number with a reason.
4. "As of" date box: see fabric balance, received and cut qty as they stood on a past day.
5. Download the weekly shipment Excel in the owner's current layout (sheet "24-Nov" columns, plus the pending-fabric sheet).

## Non-goals / anti-goals
- Not a replacement for the buyer's system; the buyer file stays the source of dates.
- No automatic scan-qty import (typed by the planner).
- No history of typed values by date (the as-of date covers fabric receipts and cutting only).
- A wrong number must never be hidden: a corrected cell always shows the app's own value beside it.

## Rules (decided by the owner)
- **Week = shipment Monday.** Basis is **Proposed IHOD** (fallback: Actual IHOD when Proposed is empty — my call).
  Mon–Thu of a week belong to that Monday; Fri–Sun belong to the **Monday before**. The basis can be switched to
  Actual IHOD or Ex-factory date by a filter. Month view groups by the month of the shipment Monday (my call).
- **Fabric deadline** = the line's own Proposed IHOD minus **10 days**; **15 days** for Jacket and Trouser. Days per item
  type are editable in Settings.
- **At risk** when any is true: (a) fabric balance for a style+color of the line is still open; (b) fabric expected delivery
  date is later than the deadline, or still open after the deadline passed; (c) cut qty is behind order qty
  (the gap matters more the nearer the Proposed IHOD).
- Lines of SOs not in the app are shown greyed "SO not in app" and take no part in risk (my call).

## Approaches considered
A. New cross-SO Shipments screen + upload + typed fields + Excel download (**chosen by the owner**).
B. Download only — no screen, typing or risk list. Rejected: owner would still edit in Excel.
C. Week filter on the existing per-SO "Shipment & production" screen. Rejected: the weekly file mixes SOs.

## Design
**Line key = PO no + item no** (item from Destination: `CAN Sea 50` → `00050`). SO `SO-3525` maps to app SO `30003525`.
Dates in the file are Excel serials.

New tables (all keyed by PO+item so they survive archiving an SO; RLS like the others: planners edit, admin deletes):
- `shipment_uploads` (id, file name, uploaded_at, uploaded_by, line_count).
- `shipment_plan_lines` (po_no, item_no, so_no, season, style_no, style_name, destination, order_qty, actual_ihod,
  proposed_ihod, exfactory_date, tr_sho_no, buyer_remarks, buyer_comments, last_upload_id).
- `shipment_changes` (upload_id, po_no, item_no, field, old_value, new_value) — filled at each upload; feeds "Moved by buyer".
  A line missing from a newer file is recorded as "removed from buyer file".
- `shipment_line_notes` (po_no, item_no, scan_qty, short_qty, tr, line_number, remarks, updated_by/at).
- `shipment_overrides` (po_no, item_no, fabric_id, field, value, reason, updated_by/at) — field is e.g. fabric needed or received.
- New typed fields: `styles.item_type` (Polo, Tee, Cap, Jacket, Trouser, Short Pant, Other) and `fabrics.expected_delivery`
  (typed on the Fabric screen). Existing styles start as "Polo" — my call, owner can change per style.

Computation (pure functions in `src/lib`, one file per job, tested):
- `shipmentWeeks.js`: week/month of a date by the rules above.
- `shipmentRisk.js`: per line, from the Fabric/Shipment data of the app as of a date. Fabric received is allocated to lines in the
  existing fill order, as cut qty already is (my call). Overrides replace the computed value and are flagged.
- `parseBuyerPlan.js`: reads the buyer file; `shipmentDiff.js`: upload vs previous → changes.
- `shipmentFile.js`: builds the weekly Excel sheets (shipment lines with their fabric rows; pending-fabric sheet titled
  "Shipment: <Monday>, Buyer: Hugo Boss").

Build in three steps, each usable alone:
1. Upload, weeks/months, At risk, Moved by buyer, as-of date.
2. Typed fields and corrections with reasons.
3. Weekly Excel download.

## What is left to the builder
Screen layout, exact "gap matters more near the date" threshold for cut qty (start: behind by more than the cutting
allowance when ≤14 days remain — my call), migration script naming, test fixtures from the owner's two files.

## Calls I made (owner please check)
Fallback to Actual IHOD · month = month of the shipment Monday · greyed lines for SOs not in the app · existing styles
default to Polo · fabric allocation in fill order · cut-qty risk threshold · typed values are current only (no date history).
