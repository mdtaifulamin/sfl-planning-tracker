// ppImport.js — imports an old pre-production workbook ("PPM - List SO Wise": one sheet per SO, a buyer line, then a header row with
// SO, Buyer, Style Name, …, PP Date, Operations / O/P, Pilot, Pilot Line, Pilot Start / End date, Remarks, Remarks2, Brand, M&M,
// Sample Approval (Status)). Columns are found by their header, so sheets with older layouts work too. Styles are matched to the app by
// SO + style name (spaces, dashes, case ignored). Depends on: normalize, shippedFile (dates). Used by: pages/preproduction.js.
import { looseDate } from './shippedFile.js';

const norm = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const HEADERS = {
  ppdate: 'pp_date', operations: 'operations', op: 'operations', operation: 'operations', pilot: 'pilot', pilotline: 'pilot_line',
  pilotstartdate: 'pilot_start', pilotstart: 'pilot_start', pilotenddate: 'pilot_end', pilotend: 'pilot_end', remarks: 'remarks', remarks1: 'remarks',
  remarks2: 'remarks2', brand: 'brand', mm: 'mm', sampleapproval: 'sample_approval', sampleapprovalstatus: 'sample_approval', sample: 'sample_approval',
};
const DATES = new Set(['pp_date', 'pilot_start', 'pilot_end']);
const SAMPLE = [[/^approv/i, 'Approved'], [/^wait/i, 'Wait for App'], [/^reject/i, 'Rejected'], [/^resub/i, 'Resubmitted'], [/^carry\s*over/i, 'Carry Over']];

const soOf = (v) => { const digits = String(v ?? '').replace(/\D/g, ''); return digits ? `3000${digits.slice(-4)}` : null; };
const text = (v) => (v instanceof Date ? looseDate(v) ?? '' : String(v ?? '').trim());

/** @param {Record<string, any[][]>} sheets name → rows (readWorkbookGrid) @returns {{soNo, styleName, styleNo, values, sheet, row}[]} */
export function parsePpWorkbook(sheets) {
  const out = [];
  for (const [name, rows] of Object.entries(sheets)) {
    const hi = rows.slice(0, 8).findIndex((r) => (r ?? []).some((c) => norm(c) === 'STYLENAME'));
    if (hi < 0) continue;
    const head = rows[hi].map((c) => norm(c).toLowerCase());
    const at = (k) => head.indexOf(k);
    const cSo = at('so'), cStyle = at('stylename'), cNo = head.findIndex((h) => h === 'styleno');
    const cols = head.map((h, i) => [HEADERS[h], i]).filter(([k]) => k);
    rows.slice(hi + 1).forEach((r, i) => {
      const styleName = String(r?.[cStyle] ?? '').trim();
      if (!styleName) return;
      const values = {};
      for (const [k, c] of cols) {
        const v = r[c];
        if (v === null || v === undefined || v === '') continue;
        if (DATES.has(k)) { const iso = looseDate(v); if (iso) values[k] = iso; continue; }
        let s = text(v);
        if (!s) continue;
        if (k === 'sample_approval') s = SAMPLE.find(([re]) => re.test(s))?.[1] ?? s;
        values[k] = s.slice(0, 500);
      }
      out.push({ soNo: soOf(cSo >= 0 ? r[cSo] : null) ?? soOf(name), styleName, styleNo: cNo >= 0 && r[cNo] != null ? String(r[cNo]).trim() : '', values, sheet: name, row: hi + 2 + i });
    });
  }
  return out;
}

/** @param {object[]} recs @param {{style_id, so_no, sap_name}[]} list app styles @returns {{matched, noSo, noStyle}} */
export function matchPpRecords(recs, list) {
  const bySo = new Map();
  for (const s of list) { if (!bySo.has(s.so_no)) bySo.set(s.so_no, new Map()); bySo.get(s.so_no).set(norm(s.sap_name), s.style_id); }
  const matched = [], noSo = [], noStyle = [];
  for (const r of recs) {
    const styles = bySo.get(r.soNo);
    if (!styles) { noSo.push(r); continue; }
    const id = styles.get(norm(r.styleName));
    if (id) matched.push({ ...r, styleId: id }); else noStyle.push(r);
  }
  return { matched, noSo, noStyle };
}
