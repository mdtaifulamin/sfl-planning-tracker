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
| `src/lib/autoMatch.js` | First-pass color links by exact 3-digit code; lists unmatched items |
