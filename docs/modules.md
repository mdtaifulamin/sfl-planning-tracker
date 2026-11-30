# Module map

One file, one job. To change a behavior, find its file here and edit only that file.

| File | What it does |
|---|---|
| `src/lib/normalize.js` | German numbers, dates (Excel/Date/DD.MM.YYYY → ISO), SO numbers without leading zeros |
| `tests/helpers.mjs` | Loads sample files for tests (Excel rows, PDF text items) |
| `src/lib/colorCode.js` | Finds the 3-digit color code in any color text (SAP, fabric, PDF, reports) |
| `src/lib/countries.js` | Delivery address → country (default map + buyer's saved map) |
