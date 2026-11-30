# Planning Tracker — Phase 1: Import, Color Matching and Views — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shared web app where planners log in, import an SO (SAP ship-date Excel, SAP price Excel, fabric booking Excel, HUGO BOSS PO PDFs), check and correct each PO, link colors, and see the fabric and shipment views with mismatch flags.

**Architecture:** Plain HTML + ES-module JavaScript with no build step, served as static files; libraries load from a CDN. All parsing and calculation lives in dependency-free modules under `src/lib/` that take plain data (row objects, PDF text items) and are unit-tested in Node. Browser-only code (`src/browser/`) turns files into that plain data, talks to Supabase, and renders pages.

**Tech Stack:** Supabase (Postgres, Auth, RLS) via `@supabase/supabase-js@2`; SheetJS `xlsx@0.18.5`; `pdfjs-dist@4` (legacy build in Node tests, CDN build in browser); Node 22 built-in test runner (`node --test`); free static hosting (Netlify or GitHub Pages, chosen in Task 13).

**Spec:** `docs/superpowers/specs/2026-11-30-planning-tracker-design.md` (approved 30 Nov 2026)

**Phasing (spec is split into three plans):**
- **Phase 1 — this plan:** spec §2, §6, §7 (except daily receive and production uploads), §8, §9 (fabric totals and per-shipment required), §10 screens 1–6 and 8, §11.
- **Phase 2:** daily fabric receive and production report uploads, fill-order allocation (covered/short), production balances. Blocked on the two file formats (spec §14).
- **Phase 3:** export-all, archive and restore (§12b), database size meter (§12a).

## Global Constraints

- Runs free: Supabase Free plan (500 MB database), free static hosting. No server code besides SQL in Supabase.
- No build step: files are served as-is; browser imports libraries from `https://esm.sh/`.
- `src/lib/*` must not import anything outside `src/lib/` (so Node tests and the browser share them).
- Original PDF/Excel files are never uploaded or stored; only extracted data.
- PO PDF is the source of truth for shipment date, country and PO-item qty; SAP values are stored and compared, never overwritten.
- Every row the app writes records `updated_by` and `updated_at`; every change is in `activity_log`.
- Roles: every logged-in planner can read and write everything; only an admin (`profiles.is_admin`) can delete an SO.
- Color code = 3 digits. Never auto-link anything without a code match; unmatched items show ⚠.
- Defaults: cutting allowance 4%, sewing allowance 3% (per style, editable). HUGO BOSS `last_country` = `Germany`.
- Fabric per shipment uses **Total required** = Required + Excess − Leftover.
- Real sample files go in `tests/fixtures/` and are **gitignored** (buyer documents must not reach a public repo).
- **Modular (owner requirement):** one file per job as in the File Structure below; no file reaches into another page's internals; every file starts with a 3–5 line header comment: what it does, what it depends on, who uses it. `docs/modules.md` lists every file with that one-line purpose and is updated in the same commit as any new file.
- Phase 2 report formats are fixed in spec §7a; Phase 1 tables must not block them (Task 7 includes `style_aliases` and `daily_progress` tables now so Phase 2 adds no migrations).

## Review Focus

1. **Blank size cell in a PO PDF** (PO 4901977292, item 00010, color 001 has no L): must read as no quantity, not shift later values left. → Task 4 test `blank size cell stays blank`.
2. **One PO item spread over two pages** (PO 4901977294 item 00010 runs across pages 2–3): must merge into one item totaling 6,523. → Task 4 test `item spanning pages is merged`.
3. **Re-importing the same SO or PO**: must update rows, not duplicate them, and keep manual corrections. → Task 9 test `diffImport reports changes without duplicates`, Task 10 test `mergeCorrections keeps manual values`.
4. **Fabric description with no color code** (`(HB/WHITE)` rows in SO-3525): must stay unmatched, not be guessed. → Task 2 test, Task 6 test `uncoded fabric stays unmatched`.
5. **SO number and date formats differ between files** (`0030003525` vs `30003525`; Excel date cells vs `05.01.2027` text): must normalize to one SO and one ISO date. → Task 1 tests.

---

## File Structure

```
planning-tracker/
  index.html                  app shell, nav, <div id="app">
  styles.css
  package.json                devDeps: pdfjs-dist, xlsx; "test": "node --test tests/"
  .gitignore                  node_modules/, tests/fixtures/
  supabase/schema.sql         tables, RLS, triggers (Task 7)
  docs/setup.md               owner steps: Supabase project, keys, hosting (Tasks 7, 13)
  src/
    config.js                 SUPABASE_URL, SUPABASE_ANON_KEY
    lib/                      pure, Node-tested
      normalize.js            numbers, dates, SO numbers
      colorCode.js            extract 3-digit code
      countries.js            delivery address → country
      parseShipDates.js       SAP ship-date rows → SapLine[]
      parsePrices.js          SAP price rows → PriceLine[]
      parseFabricBooking.js   booking rows → Fabric[]
      parsePoPdf.js           PDF text items → PoDoc
      checks.js               mismatch flags
      fabricCalc.js           totals, per-shipment required, week buckets
      autoMatch.js            code-based auto links
      importDiff.js           re-import comparison, correction merge
    browser/
      files.js                File → rows (SheetJS) / text items (pdf.js)
      db.js                   Supabase client and all queries
      app.js                  router, auth guard, nav
      pages/login.js, orders.js, importWizard.js, poReview.js,
            colorMatch.js, fabricView.js, shipmentView.js, settings.js
  tests/
    fixtures/                 copies of the SO-3525 sample files (gitignored)
    helpers.mjs               loadSheetRows(file, sheet), loadPdfItems(file)
    *.test.mjs
```

**Shared types (JSDoc, defined in the module named):**
- `SapLine` (parseShipDates): `{ so, styleName, sapItem, material, colorLabel, colorCode, size, poNo, qty, deliveryDate }`
- `PriceLine` (parsePrices): `{ so, styleName, poNo, sapItem, qty, netPrice, deliveryDate }`
- `Fabric` (parseFabricBooking): `{ so, styleName, material, greyMaterial, description, dia, unit, required, excess, colorCode }`
- `PoDoc` (parsePoPdf): `{ poNo, createdOn, season, formName, totalQty, totalValue, items: PoItem[], warnings: string[] }`
- `PoItem`: `{ itemNo, address, country, ihod, styleNo, colors: PoColor[] }`
- `PoColor`: `{ code, desc, price, sizes: { [size: string]: number }, total }`
- `Flag` (checks): `{ kind, poNo?, styleName?, colorCode?, size?, sap?, po?, message }`
- `Link` (autoMatch): `{ sapColorCode, targetKind: 'fabric'|'po', targetId, auto: boolean }`

---

### Task 1: Project scaffold and normalizers

**Files:**
- Create: `package.json`, `.gitignore`, `tests/helpers.mjs`, `src/lib/normalize.js`
- Test: `tests/normalize.test.mjs`

**Interfaces:**
- Produces: `parseDeNumber(s: string|number|null): number|null`, `parseDeDate(s: string): string|null` (ISO `YYYY-MM-DD`), `toIsoDate(v: Date|number|string): string|null` (Excel serial, Date, ISO or `DD.MM.YYYY`), `normalizeSo(v: string|number): string` (strip leading zeros). Test helpers `loadSheetRows(file, sheetName): object[]` (SheetJS `sheet_to_json` with `cellDates:true`, `defval:null`) and `loadPdfItems(file): {x,y,str}[][]` (one array per page; x,y rounded from `transform[4]`, `transform[5]`; empty strings dropped).

- [ ] **Step 1:** `git init`, create `package.json` (`"type":"module"`, `"test":"node --test tests/"`, devDeps `pdfjs-dist@4`, `xlsx@0.18.5`), `.gitignore`, run `npm install`. Copy the 8 SO-3525 sample files into `tests/fixtures/` with short names: `ship.xlsx`, `price.xlsx`, `fabric.xlsx`, `po-91.pdf`, `po-92.pdf`, `po-93.pdf`, `po-94.pdf`, `po-1183.pdf`.
- [ ] **Step 2: Write failing tests**

```js
assert.equal(parseDeNumber('1.390'), 1390);
assert.equal(parseDeNumber('140.685,25'), 140685.25);
assert.equal(parseDeNumber('10,75'), 10.75);
assert.equal(parseDeNumber(''), null);
assert.equal(parseDeDate('05.01.2027'), '2027-01-05');
assert.equal(toIsoDate(new Date(Date.UTC(2026, 11, 29))), '2026-12-29');
assert.equal(toIsoDate(46385), '2026-12-29');      // Excel serial
assert.equal(toIsoDate('29.12.2026'), '2026-12-29');
assert.equal(normalizeSo('0030003525'), '30003525');
assert.equal(normalizeSo(30003525), '30003525');
```

- [ ] **Step 3:** Run `npm test` → FAIL (module not found).
- [ ] **Step 4:** Implement `src/lib/normalize.js`. German format: `.` thousands, `,` decimal. Dates from SheetJS `Date` objects must use UTC parts.
- [ ] **Step 5:** Run `npm test` → PASS.
- [ ] **Step 6:** Commit `chore: scaffold project and add normalizers`.

### Task 2: Color codes and countries

**Files:**
- Create: `src/lib/colorCode.js`, `src/lib/countries.js`
- Test: `tests/colorCode.test.mjs`, `tests/countries.test.mjs`

**Interfaces:**
- Produces: `extractColorCode(text: string): string|null`. Rules, first match wins: `^(\d{3})-` (SAP label `402-DK NAVY`); `\((?:HB\/)?(\d{3})\b` (fabric description); bare `^\d{3}$` (PDF). `countryFromAddress(address: string, customMap?: Record<string,string>): string|null`, case-insensitive substring match; `customMap` checked first. `DEFAULT_ADDRESS_MAP = { Filderstadt:'Germany', Biggleswade:'UK', Toronto:'Canada', Savannah:'USA', Shanghai:'China', 'Hong Kong':'Hong Kong' }`.

- [ ] **Step 1: Write failing tests**

```js
assert.equal(extractColorCode('402-DK NAVY'), '402');
assert.equal(extractColorCode('SD L/P/PIQUE 180 (402 DK NAVY)'), '402');
assert.equal(extractColorCode('YD LY JACQ TIP 60/2+ Y/S (HB/402 DK N)CO'), '402');
assert.equal(extractColorCode('059'), '059');
assert.equal(extractColorCode('YD TIP 60/2COMP DY Y/S (HB/WHITE)CO'), null);
assert.equal(countryFromAddress('HUGO BOSS AG DC FPG Filderstadt'), 'Germany');
assert.equal(countryFromAddress('HUGO BOSS FASHIONS, INC. DC SAVANNAH'), 'USA');
assert.equal(countryFromAddress('Some DC Milano'), null);
assert.equal(countryFromAddress('Some DC Milano', { Milano: 'Italy' }), 'Italy');
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement.  **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: color code and country helpers`.

### Task 3: SAP and fabric booking Excel parsers

**Files:**
- Create: `src/lib/parseShipDates.js`, `src/lib/parsePrices.js`, `src/lib/parseFabricBooking.js`
- Test: `tests/excelParsers.test.mjs`

**Interfaces:**
- Consumes: Task 1 normalizers, Task 2 `extractColorCode`.
- Produces: `parseShipDates(rows: object[]): SapLine[]` (header names exactly as in Sheet1: `Sales Document`, `Style`, `Item`, `Material`, `Color`, `Size`, `PO`, `Order Quantity`, `Delivery Date`); `parsePrices(rows): PriceLine[]` (headers `Sales Document`, `Material Description` → styleName, `Customer Reference` → poNo, `Sales Document Item`, `Order Quantity (Schedule Line)`, `Net Price`, `Delivery Date`); `parseFabricBooking(rows): Fabric[]` (headers `SO`, `Style`, `Material`, `Grey Material`, `Material Description`, `Dia`, `UN`, `Required Qty`, `Excess Req`). All three skip rows with no material/PO (subtotal rows) and throw `Error('Missing column: <name>')` when a required header is absent.

- [ ] **Step 1: Write failing tests** (fixtures via `loadSheetRows`)

```js
const ship = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
assert.equal(ship.length, 304);
assert.equal(sum(ship), 42698);
assert.equal(sum(ship.filter(l => l.poNo === '4901981183')), 104);
assert.deepEqual(ship[0], { so:'30003525', styleName:'PADDY PRO-9102', sapItem:'1', material:'2110014087032',
  colorLabel:'002-BLACK', colorCode:'002', size:'S', poNo:'4901977291', qty:186, deliveryDate:'2027-01-05' });
const price = parsePrices(loadSheetRows('price.xlsx', 'Sheet1'));
assert.equal(price.length, 295);
assert.equal(price[0].netPrice, 12.65);
const fab = parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1'));
assert.equal(fab.length, 83);
assert.equal(fab.filter(f => f.colorCode === null).length, 3);
assert.equal(fab.find(f => f.material === '000000001500074373').required, 543.589);
assert.equal(fab[0].so, '30003525');
assert.throws(() => parseFabricBooking([{ SO: '1' }]), /Missing column/);
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement.  **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: SAP and fabric booking parsers`.

### Task 4: HUGO BOSS PO PDF parser

**Files:**
- Create: `src/lib/parsePoPdf.js`
- Test: `tests/parsePoPdf.test.mjs`

**Interfaces:**
- Consumes: Task 1 normalizers, Task 2 `countryFromAddress`.
- Produces: `parsePoPdf(pages: {x,y,str}[][], addressMap?): PoDoc`.

**Layout facts (verified on the samples):**
- Page 1: line after `PO-No.  Creation date` holds PO no and `DD.MM.YYYY`; a line like ` S27SU NOS Offprice` / ` W27FA Bulk` is the season; `Total Quantity 12.439 PC` and `Total Value (VAT excluded) 127.499,75 USD`; `Form` value under the Brand/Gender/Line/MPG/Form header row.
- Pages 2+: lines after `Delivery address:` until `Sustainable Material` or `Item` form the address. Rows are labelled at x≈46–63: `Item`, `IHOD`, `Style`, `Color`, `Color Description`, size rows (`Size S` / `Size XS` then bare labels such as `M`, `XXXL`, `4XL`, `6XL`, `SA`, `3XLA`), `Total`, `Total per item`, `Price per unit`, `Value`.
- **Columns:** take the x positions of the values in the `Color` row as column anchors. Assign every value on other rows to the nearest anchor (values are right-aligned and drift by about ±8 px; anchors are about 68 px apart). Never assign by position in the row.
- Size labels are whatever the row label says (strip the leading `Size `). Rows with no values (`SA`, `MA`, …) add nothing.
- The same item number can continue on the next page with more colors: merge colors into the existing item.
- Warnings (strings, never throw): a color whose sizes don't add up to its `Total`; items not adding up to `Total Quantity`; an address with no country.

- [ ] **Step 1: Write failing tests** (fixtures via `loadPdfItems`)

```js
const p94 = parsePoPdf(await loadPdfItems('po-94.pdf'));
assert.equal(p94.poNo, '4901977294'); assert.equal(p94.createdOn, '2026-10-30');
assert.equal(p94.totalQty, 12439); assert.equal(p94.totalValue, 127499.75);
assert.deepEqual(p94.items.map(i => i.country), ['Germany','China','UK','Hong Kong','Canada','USA']);
const it = p94.items[0];
assert.equal(it.itemNo, '00010'); assert.equal(it.ihod, '2026-12-29'); assert.equal(it.styleNo, '50566736');
// test: item spanning pages is merged
assert.equal(it.colors.length, 8);
assert.equal(it.colors.reduce((s, c) => s + c.total, 0), 6523);
assert.deepEqual(it.colors[0].sizes, { S:113, M:135, L:346, XL:329, XXL:225, XXXL:153 });
assert.equal(it.colors.find(c => c.code === '402').sizes.XS, 12);
assert.equal(it.colors[0].price, 10.25);
assert.deepEqual(p94.warnings, []);

// test: blank size cell stays blank
const p92 = parsePoPdf(await loadPdfItems('po-92.pdf'));
assert.deepEqual(p92.items[0].colors[0].sizes, { S:225, M:428, XL:438, XXL:206, XXXL:93 });
assert.equal(p92.items[0].colors[0].total, 1390);
assert.equal(p92.items[0].ihod, '2027-01-05');

const p1183 = parsePoPdf(await loadPdfItems('po-1183.pdf'));
assert.equal(p1183.season, 'W27FA Bulk');
assert.equal(p1183.items.length, 1); assert.equal(p1183.items[0].country, 'UK');
assert.deepEqual(p1183.items[0].colors[0].sizes, { S:4, M:23, L:28, XL:25, XXL:9, XXXL:1, '4XL':8, '5XL':4, '6XL':2 });
for (const f of ['po-91.pdf','po-93.pdf']) assert.deepEqual(parsePoPdf(await loadPdfItems(f)).warnings, []);
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement.  **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: HUGO BOSS PO PDF parser`.

### Task 5: Mismatch checks and fabric calculations

**Files:**
- Create: `src/lib/checks.js`, `src/lib/fabricCalc.js`
- Test: `tests/checks.test.mjs`, `tests/fabricCalc.test.mjs`

**Interfaces:**
- Consumes: `SapLine`, `PriceLine`, `PoDoc`, `Fabric`.
- Produces:
  - `findMismatches({ sapLines, priceLines, poDocs }): Flag[]` with `kind` one of `po_missing_in_price`, `po_missing_in_sap`, `po_missing_pdf`, `date_differs` (SAP `deliveryDate` ≠ PDF `ihod` for the same PO + color code + size + qty-bearing item), `qty_differs` (PO + color code + size totals across items vs SAP sum), `destination_not_in_sap` (a PDF item's country has no matching SAP line with its PO and IHOD).
  - `totalRequired(f: {required, excess, leftover}): number` = required + excess − leftover.
  - `fabricOrderQty(linkedColorCodes: string[], sapLines: SapLine[], styleName: string): number`.
  - `requiredForShipment(itemColorQty: number, fabricOrderQty: number, totalReq: number): number` (0 when fabricOrderQty is 0).
  - `weekStart(isoDate: string): string` (Monday of that ISO week) and `bucketByWeek(rows: {ihod, qty}[]): {week: string, qty: number}[]` sorted ascending.

- [ ] **Step 1: Write failing tests**

```js
const flags = findMismatches({ sapLines: ship, priceLines: price, poDocs: allFivePdfs });
assert.ok(flags.some(f => f.kind === 'po_missing_in_price' && f.poNo === '4901981183'));
assert.ok(flags.some(f => f.kind === 'destination_not_in_sap' && f.poNo === '4901977294'));
assert.equal(flags.filter(f => f.kind === 'po_missing_pdf').length, 0);
assert.equal(totalRequired({ required: 759.26, excess: 10, leftover: 5 }), 764.26);
assert.equal(requiredForShipment(1140, 2841, 759.26).toFixed(3), '304.666');
assert.equal(requiredForShipment(10, 0, 50), 0);
assert.equal(weekStart('2026-12-29'), '2026-12-28');
assert.deepEqual(bucketByWeek([{ihod:'2027-01-07',qty:5},{ihod:'2027-01-05',qty:3},{ihod:'2026-12-29',qty:2}]),
  [{week:'2026-12-28',qty:2},{week:'2027-01-04',qty:8}]);
```

  Before writing the `destination_not_in_sap` expectation, run the parser on `po-94.pdf` against `ship.xlsx` and confirm China/Hong Kong lines are indeed absent from SAP; if SAP has them, replace that assertion with the actual flag set and note it in the commit message.

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement.  **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: mismatch checks and fabric calculations`.

### Task 6: Automatic color links

**Files:**
- Create: `src/lib/autoMatch.js`
- Test: `tests/autoMatch.test.mjs`

**Interfaces:**
- Produces: `autoLink({ sapColors: {code,label}[], fabrics: {id, colorCode}[], poColors: {id, code}[] }): { links: Link[], unmatched: { sap: string[], fabrics: string[], po: string[] } }`. A fabric or PO color links to every SAP color with the same code (`auto: true`). Anything with a null code, or a code no SAP color has, goes to `unmatched`. Ids: fabric id = `fabrics.id`; PO color id = `"<po_no>|<color_code>"`. Both are stored as `color_links.target_ref`.

- [ ] **Step 1: Write failing tests**

```js
const r = autoLink({ sapColors:[{code:'402',label:'402-DK NAVY'},{code:'103',label:'103-WHITE'}],
  fabrics:[{id:'f1',colorCode:'402'},{id:'f2',colorCode:'402'},{id:'f3',colorCode:null}],
  poColors:[{id:'p1',code:'402'},{id:'p2',code:'103'},{id:'p3',code:'999'}] });
assert.equal(r.links.filter(l => l.sapColorCode === '402').length, 3);   // two fabrics + one PO color
assert.deepEqual(r.unmatched.fabrics, ['f3']);                           // test: uncoded fabric stays unmatched
assert.deepEqual(r.unmatched.po, ['p3']);
assert.deepEqual(r.unmatched.sap, []);
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement.  **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: automatic color links`.

### Task 7: Supabase schema, owner setup, data layer

**Files:**
- Create: `supabase/schema.sql`, `docs/setup.md`, `src/config.js`, `src/browser/db.js`

**Interfaces:**
- Produces tables (all with `id uuid pk default gen_random_uuid()`, `updated_by uuid default auth.uid()`, `updated_at timestamptz default now()`):
  `profiles(user_id pk → auth.users, name, is_admin bool default false)`, `buyers(name unique, last_country text, address_map jsonb default '{}')`, `sales_orders(so_no unique, buyer_id, status text default 'active')`, `styles(so_id, sap_name, boss_style_no, form_name, season, cut_pct numeric default 4, sew_pct numeric default 3, unique(so_id, sap_name))`, `sap_lines(style_id, sap_item, material, color_label, color_code, size, po_no, qty, delivery_date, net_price, unique(style_id, sap_item))`, `fabrics(style_id, material, grey_material, description, dia, unit, required, excess, leftover numeric default 0, color_code, unique(style_id, material))`, `pos(style_id, po_no unique, created_on, season, total_qty, total_value, terms)`, `po_items(po_id, item_no, address, country, ihod date, priority int, unique(po_id, item_no))`, `po_item_qty(po_item_id, color_code, color_desc, size, qty, read_qty, price, unique(po_item_id, color_code, size))`, `color_links(style_id, sap_color_code, target_kind, target_ref text, auto bool)`, `flags(so_id, kind, detail jsonb, checked bool default false, note text)`, `style_aliases(so_id, source text, alias text, style_id, unique(so_id, source, alias))`, `fabric_receipts(fabric_id, posting_date date, batch, movement, qty)`, `daily_progress(style_id, color_code, day date, cut_total, print_in, print_out, emb_in, emb_out, sew_input, sew_source text, parts jsonb, unique(style_id, color_code, day))`, `activity_log(table_name, row_id, action, old jsonb, new jsonb, user_id, at)`.
  Trigger `touch_and_log` on every table except `activity_log`: sets `updated_by`/`updated_at`, inserts into `activity_log`. RLS: `authenticated` may select/insert/update all; delete on `sales_orders` only where `exists(select 1 from profiles where user_id = auth.uid() and is_admin)`; child tables `on delete cascade`. Seed `buyers('HUGO BOSS', 'Germany', '{}')`.
  `po_item_qty.read_qty` holds what the PDF said; `qty` holds the value in use. A cell is "corrected" when they differ.
- Produces `db.js`: `db` (Supabase client), `signIn(email, password)`, `signOut()`, `currentProfile()`, plus one exported async function per query that the later pages need: `listOrders()`, `getOrder(soNo)`, `saveImport(payload)`, `savePo(styleId, poDoc, corrections)`, `listColorLinks(styleId)`, `saveColorLinks(styleId, links)`, `setPriority(poItemId, priority)`, `updateFabric(id, {leftover})`, `setFlagChecked(id, note)`, `getSettings()`, `saveBuyer(buyer)`, `saveStyleAllowances(id, cut, sew)`. Payload shapes are the `src/lib` types.

- [ ] **Step 1:** Write `schema.sql` (it is verified by running it in the Supabase SQL editor in Step 3).
- [ ] **Step 2:** Write `docs/setup.md` for a non-programmer: create a free Supabase account and project (region Singapore), paste `schema.sql` into the SQL editor and run it, Authentication → disable public sign-ups, invite each planner by email, set the owner's `profiles.is_admin = true`, copy Project URL and anon key into `src/config.js`.
- [ ] **Step 3: Owner checkpoint.** The owner follows `docs/setup.md`. Expected: SQL runs with no errors; table list shows all tables above; HUGO BOSS row exists.
- [ ] **Step 4:** Implement `db.js`. Verify in the browser console on `index.html` (served with `npx serve .`): `await signIn(...)` succeeds; `await listOrders()` returns `[]`; deleting a sales order as a non-admin returns an RLS error.
- [ ] **Step 5:** Commit `feat: Supabase schema, setup guide and data layer` (do not commit real keys if the repo is public; `src/config.js` holds only the URL and the anon key, which are safe to publish with RLS enabled).

### Task 8: App shell, login, orders list

**Files:**
- Create: `index.html`, `styles.css`, `src/browser/app.js`, `src/browser/pages/login.js`, `src/browser/pages/orders.js`

**Interfaces:**
- Consumes: `db.js` (`signIn`, `signOut`, `currentProfile`, `listOrders`).
- Produces: hash router `route(path)` with routes `#/login`, `#/orders`, `#/import`, `#/so/:soNo/po/:poNo`, `#/so/:soNo/colors`, `#/so/:soNo/fabric`, `#/so/:soNo/shipment`, `#/settings`; each page module exports `render(el: HTMLElement, params): Promise<void>`. Not logged in → `#/login`.
- Orders list columns: SO, buyer, styles, total qty, nearest IHOD, ⚠ count (unchecked flags), links to fabric / shipment / colors.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Verify** with `npx serve .`: unauthenticated visit lands on login; wrong password shows an error message; correct login shows the empty orders list and the user's name; sign-out returns to login.
- [ ] **Step 3:** Commit `feat: app shell, login and orders list`.

### Task 9: Import wizard (Excel files)

**Files:**
- Create: `src/lib/importDiff.js`, `src/browser/files.js`, `src/browser/pages/importWizard.js`
- Test: `tests/importDiff.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–3, 5, 6; `db.saveImport`, `db.getOrder`.
- Produces: `diffImport(existing: SapLine[], incoming: SapLine[], key = l => l.sapItem): { added, removed, changed: {before, after}[] }`; `files.js`: `readSheetRows(file: File, sheetName?: string): Promise<object[]>`, `readPdfItems(file: File): Promise<{x,y,str}[][]>` (same item shape as `tests/helpers.mjs`).
- Wizard flow: drop ship-date, price and fabric booking files (any order; detected by headers) → show per-style summary (style, colors, qty, fabrics) and any parse errors → if the SO exists, show `diffImport` result and require **Accept changes** → save → continue to PO upload (Task 10).

- [ ] **Step 1: Write failing test** — `diffImport reports changes without duplicates`:

```js
const a = [{sapItem:'1',qty:10},{sapItem:'2',qty:5}];
const b = [{sapItem:'1',qty:12},{sapItem:'3',qty:7}];
const d = diffImport(a, b);
assert.deepEqual(d.added.map(x => x.sapItem), ['3']);
assert.deepEqual(d.removed.map(x => x.sapItem), ['2']);
assert.equal(d.changed[0].after.qty, 12);
assert.deepEqual(diffImport(b, b), { added: [], removed: [], changed: [] });
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement `importDiff.js` → PASS.
- [ ] **Step 4:** Implement `files.js` and the wizard page. `saveImport` upserts on the unique keys from Task 7, so a repeat import never duplicates.
- [ ] **Step 5: Verify** in browser with the SO-3525 files: summary shows 3 styles and 42,698 pcs; after saving, orders list shows SO 30003525. Import again → "no changes"; the row count in Supabase is unchanged.
- [ ] **Step 6:** Commit `feat: Excel import wizard with re-import diff`.

### Task 10: PO PDF check and correction screen

**Files:**
- Modify: `src/lib/importDiff.js` (add `mergeCorrections`)
- Create: `src/browser/pages/poReview.js`
- Test: `tests/importDiff.test.mjs`

**Interfaces:**
- Consumes: `parsePoPdf`, `countryFromAddress`, `findMismatches`, `readPdfItems`, `db.savePo`.
- Produces: `mergeCorrections(saved: {key, qty, readQty}[], incoming: {key, readQty}[]): {key, qty, readQty, kept: boolean}[]`. A saved cell whose `qty ≠ readQty` keeps its `qty` (kept = true) unless the planner chooses "replace corrections"; otherwise `qty` = incoming `readQty`.
- Screen (spec §7): header (PO no, created, season, terms); one block per item (item no, address, country dropdown, IHOD date input, editable color × size grid with row/column totals and unit price). Banner compares grid total with the PDF `totalQty` / `totalValue` and with the SAP sum for that PO; differences are highlighted. Edited cells get a marker and a tooltip "PDF said X". An unknown address → country dropdown is required; the chosen value is saved into `buyers.address_map`. **Confirm** saves; **Cancel** saves nothing. Several PDFs can be dropped at once and reviewed one after another.

- [ ] **Step 1: Write failing test** — `mergeCorrections keeps manual values`:

```js
const m = mergeCorrections([{key:'00010|001|S', qty:120, readQty:113}], [{key:'00010|001|S', readQty:113},{key:'00010|001|M', readQty:135}]);
assert.deepEqual(m.find(x => x.key === '00010|001|S'), { key:'00010|001|S', qty:120, readQty:113, kept:true });
assert.equal(m.find(x => x.key === '00010|001|M').qty, 135);
```

- [ ] **Step 2:** Run → FAIL.  **Step 3:** Implement → PASS.
- [ ] **Step 4:** Implement `poReview.js`.
- [ ] **Step 5: Verify** with the 5 PDFs: PO 4901977294 shows 6 items with countries and grid total 12,439 matching the PDF; changing a cell shows the marker and an activity_log row appears; re-uploading the same PDF keeps the change; Cancel leaves the database unchanged.
- [ ] **Step 6:** Commit `feat: PO PDF check and correction screen`.

### Task 11: Color matching screen

**Files:**
- Create: `src/browser/pages/colorMatch.js`

**Interfaces:**
- Consumes: `autoLink`, `db.listColorLinks`, `db.saveColorLinks`.
- Screen (spec §8): per style, three columns (SAP colors | fabrics | PO colors), SVG lines between linked items. Drag from a dot to another dot to link; click a line then **Remove** (or drag its end away) to unlink. First visit: links come from `autoLink`. Saved links are reused and never recomputed automatically. Header shows "✓ N matched · ⚠ M need you". Works with a mouse; a "link" button on each item makes it usable without dragging.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Verify** on SO-3525: the 3 `(HB/WHITE)` fabrics show ⚠; dragging one to `100-WHITE` links it and the count drops by one; reload keeps the link; a link from one fabric to two SAP colors is allowed.
- [ ] **Step 3:** Commit `feat: drag-to-link color matching screen`.

### Task 12: Fabric view, shipment view, flags, settings

**Files:**
- Create: `src/browser/pages/fabricView.js`, `src/browser/pages/shipmentView.js`, `src/browser/pages/settings.js`

**Interfaces:**
- Consumes: `totalRequired`, `fabricOrderQty`, `requiredForShipment`, `bucketByWeek`, `findMismatches`; `db.getOrder`, `db.updateFabric`, `db.setPriority`, `db.setFlagChecked`, `db.getSettings`, `db.saveBuyer`, `db.saveStyleAllowances`.
- **Fabric view** (spec §10.5): one row per style + fabric: material, description, color code (⚠ if unlinked), unit, order qty, required, excess, leftover (editable), total required; then one column group per IHOD week: order qty, required (from `requiredForShipment` using PDF quantities). Received/balance columns appear but show "—" until Phase 2.
- **Shipment view** (spec §10.6): one row per PO item + color: SO, season, style no, PO, form name, country, IHOD, price, qty, priority (editable number, blank = automatic). Production columns are placeholders until Phase 2.
- **Flags panel** on both views: every `findMismatches` flag for the SO, each with a **Mark checked** + note action.
- **Settings:** buyers (`last_country`, address map editor), per-style cutting/sewing %, list of users with admin flag (read-only; invites are done in the Supabase dashboard as `docs/setup.md` explains).

- [ ] **Step 1:** Implement the three pages.
- [ ] **Step 2: Verify** on SO-3525: the fabric row `SD L/P/PIQUE 180 (002 BLACK)` for PADDY PRO-9102 shows total required 759.26 and a 29-Dec week required of ≈ 304.67 (1,140 / 2,841 × 759.26) when leftover and excess are 0; setting leftover 10 reduces total required to 749.26 and the week values scale. The flags panel lists PO 4901981183 missing from the price file. Priority edits survive reload.
- [ ] **Step 3:** Commit `feat: fabric view, shipment view, flags and settings`.

### Task 13: Deploy and hand over

**Files:**
- Modify: `docs/setup.md` (hosting section)

- [ ] **Step 1:** Choose the host: check the current free limits for Netlify and GitHub Pages, and pick one that serves a private-repo or drag-and-drop static site free. Record the choice and reason in `docs/setup.md`.
- [ ] **Step 2:** Deploy. Add the site URL to Supabase → Authentication → URL configuration.
- [ ] **Step 3: Verify** from a second PC: an invited planner logs in, opens SO 30003525, and sees the same data; an edit by one planner appears for the other after refresh, with their name in `activity_log`.
- [ ] **Step 4:** Commit `docs: hosting and handover`.
