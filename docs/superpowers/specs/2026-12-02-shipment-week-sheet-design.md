# Shipment week sheet — design (1 Dec 2026, evening)

Status: waiting for owner approval. Nothing built yet. Builds on `2026-12-01-shipment-weeks-design.md` (steps 2 and 3
are merged and re-planned here, because the owner's weekly sheet needs both the typed boxes and the download).

## Intent
The planner's weekly shipment file (sheet "24-Nov": one block per style, shipment lines with fabric and trim rows under
them, a Total row per style) is rebuilt by hand twice a week. The Shipments tab should **show exactly that sheet for ONE
week at a time**, filled by the app, with the planner typing only what the app cannot know. Excel download follows (part B).

## Goals / non-goals
- One week at a time (week picker ◀ Monday ▶, default = this week's Monday); the week's lines follow the Proposed IHOD rules
  already built (Mon–Thu in that week, Fri–Sun in the Monday before, fallback Actual IHOD).
- Same columns, same order as the owner's sheet. Non-goals: no automatic scan qty import; no history of typed values by date.
- Anti-goal: a number the planner corrected must never hide the app's own value.

## The sheet (columns, left to right)
SO · Style · PO · Destination · Style Number · Order qty · **Scan qty · Short Qty · TR · Line Number · Remarks** ·
Unit · Fabric color · Fabric consumption · Fabric QTY · Received · Deli. Bal · Colorwise qty · Cut Qty · Cut Bal ·
**Remarks (cutting status)** · Fab. Del. Date · Item.   (bold = typed by the planner)
Per style a **Total** row (sums of Order qty, Scan, Short, Fabric QTY, Received, Deli. Bal, Colorwise qty, Cut Qty, Cut Bal)
carrying the typed **merchandiser name** (e.g. "Mr. Khalil") in the Destination column, as in the owner's file.

## Where each column comes from
- Buyer plan line (PO, item, Destination, Style No, Order qty, SO). Style name and Item type from the app.
- Typed per shipment line: Scan qty, Short qty, TR, Line number, Remarks. Typed per fabric row of a line: **cutting status**
  (free text, e.g. "Cutting ok" — typed by the owner, not automatic).
- Fabric rows of a line = the fabrics linked to the colors of that PO item, fabrics first, trims (Pcs, e.g. Collar) after.
  Fabric consumption = kg per **dozen** (Fabric QTY ÷ Colorwise qty × 12 — checked against the owner's file: 1,696 pcs × 3.053 ÷ 12 = 431.49 kg).
  Fabric QTY = fabric needed for that line (existing per-shipment split); Received = received fabric covering the earliest
  shipment first; Deli. Bal = Fabric QTY − Received; Colorwise qty = order qty of that color in the line; Cut Qty = cut qty
  split over lines in the existing fill order; Cut Bal = Colorwise qty − Cut Qty. Fab. Del. Date = the fabric's expected delivery date.
- **As-of date** box (already built) applies: fabric and cutting as on that day.

## Corrections
Any computed number of a fabric row (Fabric QTY, Received, Cut Qty) can be overwritten by the planner with a **reason**
(one line). The cell then shows the planner's number, a marker, and the app's own number in the tooltip; Deli. Bal, Cut Bal,
totals, risk and the at-risk list use the corrected number. "Clear" restores the app's number.

## Data (new, keyed by PO + item + seq so it survives archiving an SO)
- `shipment_line_notes (po_no, item_no, seq, scan_qty, short_qty, tr, line_number, remarks)`.
- `shipment_fabric_notes (po_no, item_no, seq, fabric_id, cutting_status, override_field, override_value, reason)`.
- `styles.merchandiser text`.
Same RLS as the other shipment tables (planners write, admin deletes). Update script `2026-12-03-shipment-sheet.sql`.

## Parts
A. Week sheet screen with typed fields, corrections, week picker, totals (builds on the Shipments screen; the long list of
   all weeks is replaced by this one-week sheet; At risk and Moved by buyer now show for the chosen week).
B. "Download this week" Excel in the owner's layout (sheet name = the Monday, e.g. "7-Dec"; plus the pending-fabric sheet
   "Shipment: 7-Dec'26, Buyer: Hugo Boss" listing fabric rows with a balance).
Part A is usable on its own; B follows in its own plan.

## Calls I made (owner please check)
1. Layout is built from the app's data: each shipment line gets a header row, then its fabric rows, then trims; the owner's hand-made
   sheet sometimes shows the destination once for several fabric rows and collars once per PO — mine repeats nothing and is sorted by PO, item.
2. Consumption shown per dozen (matches the owner's numbers).
3. Week picker lists weeks that have lines; month view and the Actual/Ex-factory basis switch stay available above the sheet.
4. Cutting status is free text typed per fabric row (no automatic "Cutting ok").
5. A corrected number is per shipment line + fabric row, not per fabric overall.
6. Merchandiser name is one box per style (applies to all weeks).

## Left to the builder
Exact CSS of the wide table (sticky headers, grouping), keyboard tabbing between boxes, migration details, tests from the owner's two files.
