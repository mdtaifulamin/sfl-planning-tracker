// storeStock.js — the store's daily "Finished Fabrics Running Stock" file (owner, 8 Dec 2026): read the Hugo Boss rows and suggest the
// store's Remarks (one of its 8 points) from what the app knows; a remark the planner picks by hand wins. The filled file goes back to the
// store with Team Leader = Mr. Arif for Hugo Boss.
// Rules: no SO, or the generic "Left Over Finished Fabrics" item (even with an SO) → Leftover or Closed Style · a material not in the SO's
// booking → the planner chooses (never judged from the style alone) · SO archived → Leftover or Closed Style · SO not in the
// app → the planner chooses · the fabric's colour(s) cut complete (cut ≥ order qty) → Leftover or Closed Style · cutting still open →
// sample not approved → Sample or Approval Pending; PP meeting not held → Pre-production; else Free for production.
// Advance/Buffer Stock, Without Trims, SFL-2 and Use in the upcoming order are set by hand only.
// Depends on: progress (latest cut per colour), fabricLinks. Used by: pages/store.js, classifyFile.
import { latestByColor } from './progress.js';
import { fabricLinksFor } from './fabricLinks.js';

export const REMARKS = ['Free for production', 'Pre-production', 'Sample or Approval Pending', 'Advance/Buffer Stock', 'Leftover or Closed Style', 'Without Trims', 'SFL-2', 'Use in the upcoming order'];
export const TEAM_LEADER = 'Mr. Arif';
export const BUYER = 'HUGO BOSS';
const HEADS = ['material', 'material description', 'team leader', 'sales order', 'buyer', 'sales item', 'batch', 'unit', 'unrestricted stock', 'style number'];

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const mat = (v) => String(v ?? '').trim().replace(/^0+/, '');
const styleKey = (v) => norm(v).replace(/[^a-z0-9]/g, '');

/** index of the heading row (Material … Unrestricted Stock … STYLE Number), or -1 */
export function stockHeaderRow(grid) {
  for (let i = 0; i < Math.min(grid.length, 60); i++) {
    const cells = (grid[i] ?? []).map(norm);
    if (HEADS.every((h) => cells.includes(h))) return i;
  }
  return -1;
}
export const isStockGrid = (grid) => stockHeaderRow(grid) >= 0;

/** column positions by heading (LOACTION / Remarks too) */
export function stockColumns(headRow) {
  const cells = headRow.map(norm), at = (n) => cells.indexOf(n);
  return { material: at('material'), description: at('material description'), teamLeader: at('team leader'), so: at('sales order'), buyer: at('buyer'),
    item: at('sales item'), batch: at('batch'), unit: at('unit'), qty: at('unrestricted stock'), style: at('style number'), remarks: at('remarks') };
}

/** "Reporting Date 07/12/26" / "Reporting Date-07.12.2026" anywhere above the data → YYYY-MM-DD */
function reportDateOf(grid, upto) {
  for (let i = 0; i < upto; i++) for (const c of grid[i] ?? []) {
    const m = /reporting\s*date\s*[-:]?\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})/i.exec(String(c ?? ''));
    if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  }
  return null;
}

/** @param {any[][]} grid the Details sheet @returns {{reportDate:string|null, rows:object[]}} Hugo Boss rows; rowNo = 1-based Excel row */
export function parseStockGrid(grid) {
  const hr = stockHeaderRow(grid);
  if (hr < 0) throw new Error('This is not the store running-stock file (no Material … Unrestricted Stock … STYLE Number headings).');
  const c = stockColumns(grid[hr]);
  const rows = [];
  for (let i = hr + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (norm(r[c.buyer]) !== norm(BUYER)) continue;
    const qty = Number(r[c.qty]);
    if (!Number.isFinite(qty)) continue;
    rows.push({ rowNo: i + 1, material: mat(r[c.material]), description: String(r[c.description] ?? '').trim(), soNo: String(r[c.so] ?? '').trim(),
      soItem: String(r[c.item] ?? '').trim(), batch: String(r[c.batch] ?? '').trim(), unit: String(r[c.unit] ?? '').trim(), qty, style: String(r[c.style] ?? '').trim() });
  }
  return { reportDate: reportDateOf(grid, hr), rows };
}

/** what identifies a stock row from one day's file to the next (a remark typed by hand follows it) */
export const stockKey = (r) => [mat(r.material), r.soNo ?? '', r.soItem ?? '', r.batch ?? '', Number(r.qty)].join('|');

/** order qty and latest cut of each colour of a style */
function colourFacts(style) {
  const qty = new Map();
  for (const l of style.sap_lines ?? []) qty.set(l.color_code, (qty.get(l.color_code) ?? 0) + (Number(l.qty) || 0));
  const cut = new Map([...latestByColor(style.daily_progress ?? []).values()].map((x) => [x.color_code, Number(x.cut_total) || 0]));
  return { qty, cut };
}

/** the style and colours a stock row belongs to: by material in the SO's fabrics (the file's style name breaks a tie), else by style name */
function placeRow(row, order) {
  const byName = (s) => styleKey(s.sap_name) === styleKey(row.style);
  const withMat = (order.styles ?? []).filter((s) => (s.fabrics ?? []).some((f) => mat(f.material) === row.material));
  const style = withMat.find(byName) ?? withMat[0] ?? null;
  if (!style) return { notBooked: true };   // the material is not in this SO's booking: never judged from the style alone
  const { qty } = colourFacts(style);
  const fabIds = new Set((style.fabrics ?? []).filter((f) => mat(f.material) === row.material).map((f) => f.id));
  let codes = [...new Set(fabricLinksFor(style).filter((l) => l.target_kind === 'fabric' && fabIds.has(l.target_ref)).map((l) => l.sap_color_code))];
  if (!codes.length) codes = [...new Set((style.fabrics ?? []).filter((f) => fabIds.has(f.id)).map((f) => f.color_code).filter((c) => qty.has(c)))];   // not linked: its own colour code
  return { style, codes };
}

/**
 * @param {object[]} rows parsed stock rows
 * @param {{orders: Map<string, object>, archived: Set<string>, pp: Map<string, {sample_approval?:string, pp_date?:string|null}>, overrides: Map<string, string>}} ctx
 * @returns {object[]} each row + { styleName, remark, auto, why }
 */
export function storeList(rows, { orders, archived, pp, overrides }) {
  return rows.map((row) => {
    const auto = suggest(row, orders, archived, pp);
    const typed = overrides.get(stockKey(row));
    return { ...row, styleName: auto.styleName ?? '', styleId: auto.styleId ?? null, why: auto.why, autoRemark: auto.remark,
      remark: typed ?? auto.remark, auto: typed === undefined };
  });
}

function suggest(row, orders, archived, pp) {
  const LEFT = 'Leftover or Closed Style';
  if (!row.soNo) return { remark: LEFT, why: 'Leftover without SO' };
  // the store's generic leftover item has no fabric type or colour: leftover, even when it carries an SO (owner, 8 Dec 2026)
  if (/left\s*over/i.test(row.description)) return { remark: LEFT, why: `Generic leftover fabric (${row.description})` };
  const order = orders.get(row.soNo);
  if (!order) return archived.has(row.soNo) ? { remark: LEFT, why: `SO ${row.soNo} is archived` } : { remark: '', why: `SO ${row.soNo} is not in the app: choose a remark` };
  const place = placeRow(row, order);
  if (place.notBooked) return { remark: '', why: `Material ${row.material} is not in SO ${row.soNo}'s fabric booking: choose a remark` };
  const { style, codes } = place;
  const { qty, cut } = colourFacts(style);
  const facts = codes.map((c) => ({ code: c, qty: qty.get(c) ?? 0, cut: cut.get(c) ?? 0 })).filter((f) => f.qty > 0);
  const said = facts.map((f) => `${f.code}: cut ${f.cut.toLocaleString('en-US')} of ${f.qty.toLocaleString('en-US')}`).join(' · ');
  const base = { styleName: style.sap_name, styleId: style.id };
  if (!facts.length) return { ...base, remark: '', why: `Colour of ${row.material} not known in ${style.sap_name} (check Colors): choose a remark` };
  if (facts.length && facts.every((f) => f.cut >= f.qty)) return { ...base, remark: LEFT, why: `Cutting complete (${said})` };
  const p = pp.get(style.id) ?? {};
  const open = `Cutting open (${said || 'no cutting yet'})`;
  if (['Wait for App', 'Rejected', 'Resubmitted'].includes(p.sample_approval)) return { ...base, remark: 'Sample or Approval Pending', why: `${open} · sample: ${p.sample_approval}` };
  if (!p.pp_date) return { ...base, remark: 'Pre-production', why: `${open} · PP meeting not held` };
  return { ...base, remark: 'Free for production', why: `${open} · PP meeting held` };
}
