// views.js — the numbers behind the Fabric view and the Shipment view, built from a saved order.
// Fabric: per style + fabric → linked colors, order qty, total required, and per IHOD week the qty and
//   fabric required, from the PDF-first ship lines (shipLines.js; SAP dates, marked, only for POs without a PDF).
// Shipment: one row per shipment line + color with country, IHOD, price, qty, priority and production split in fill order.
// Depends on: fabricCalc, orderData. Used by: fabricView.js, shipmentView.js, customReports/datasets.js.
import { sapConsFor } from './sapBom.js';
import { totalRequired, requiredForShipment, fabricNeed, weekStart } from './fabricCalc.js';
import { shipLinesForColor } from './shipLines.js';
import { fillOrder, allocate } from './allocate.js';
import { latestByColor } from './progress.js';
import { isTrim } from './units.js';
import { partRank } from './fabricPart.js';
import { fabricLinksFor } from './fabricLinks.js';

const ROLE_RANK = { '': 0, body: 0, trimFabric: 1, piece: 2 };

export function buildFabricRows(order) {
  const rows = [];
  const allWeeks = new Set();
  for (const s of order.styles) {
    const links = fabricLinksFor(s);   // a booking that came after the colours were linked counts by exact code
    const linesFor = new Map();
    const shipLines = (code) => { if (!linesFor.has(code)) linesFor.set(code, shipLinesForColor(s, code)); return linesFor.get(code); };
    for (const f of s.fabrics) {
      const codes = [...new Set(links.filter((l) => l.target_kind === 'fabric' && l.target_ref === f.id).map((l) => l.sap_color_code))].sort();
      const wholeTotal = totalRequired({ required: Number(f.required), excess: Number(f.excess), leftover: Number(f.leftover) });
      const wholeReceived = (f.fabric_receipts ?? []).reduce((t, r) => t + Number(r.qty), 0);
      const qtyOf = (code) => shipLines(code).reduce((t, l) => t + l.qty, 0);
      const wholeQty = codes.reduce((t, c) => t + qtyOf(c), 0);
      const label = (g) => (s.sap_lines ?? []).find((l) => l.color_code === g)?.color_label;
      const groupLabel = (g) => (label(g) ? (label(g).startsWith(g) ? label(g) : `${g} ${label(g)}`) : g);
      // A fabric linked to several colors is split between them by each color's order qty (equal split if all are 0).
      const slice = (group, sliceCodes, share) => {
        const totalReq = wholeTotal * share, received = wholeReceived * share;
        const weeks = {};
        let orderQty = 0;
        for (const code of sliceCodes) {
          for (const l of shipLines(code)) {
            orderQty += l.qty;
            if (!l.ihod) continue;
            const w = weekStart(l.ihod);
            allWeeks.add(w);
            weeks[w] ??= { qty: 0, required: 0, fromSap: false };
            weeks[w].qty += l.qty;
            weeks[w].fromSap ||= l.fromSap;
          }
        }
        // a week needs its share of (required + excess); leftover already in stock and received fabric cover the earliest week first,
        // so what the weeks are still short adds up to the balance (owner, 5 Dec 2026)
        const grossReq = (Number(f.required) + Number(f.excess)) * share, stock = Number(f.leftover) * share;
        // a week needs SAP consumption x its qty / 12 or its share of the booking; with both, the bigger (owner, 6 Dec 2026)
        const sapCons = sapConsFor(s, f.material);
        let consUsed = 'booking';
        for (const w of Object.values(weeks)) { const n = fabricNeed(w.qty, sapCons, orderQty, grossReq); w.required = n.qty; w.consUsed = n.used; if (n.used === 'sap') consUsed = 'sap'; }
        if (sapCons != null && !Object.keys(weeks).length) consUsed = fabricNeed(1, sapCons, orderQty || 1, grossReq).used;
        const bookingCons = orderQty ? ((Number(f.required) * share) / orderQty) * 12 : null;
        const consDiffPct = sapCons && bookingCons != null ? Math.round(((bookingCons - sapCons) / sapCons) * 1000) / 10 : null;
        let left = Math.max(0, received + stock);
        for (const w of Object.keys(weeks).sort()) {
          const c = Math.min(weeks[w].required, left);
          left -= c;
          Object.assign(weeks[w], { covered: c, short: Math.max(0, weeks[w].required - c) });
        }
        const balance = Math.max(0, Math.round((totalReq - received) * 1000) / 1000);
        rows.push({ group, groupLabel: group === 'other' ? 'Other fabrics & trims (not linked to a color)' : groupLabel(group),
          alsoColors: group === 'other' ? [] : codes.filter((c) => c !== group), share,
          received, balance, id: f.id, styleName: s.sap_name, material: f.material, description: f.description, colorCode: f.color_code,
          linkedCodes: codes, unlinked: codes.length === 0, unit: f.unit, orderQty, required: Number(f.required) * share, excess: Number(f.excess),
          // excess / leftover stay whole (the Fabric screen edits the fabric's own figure); excessShare / leftoverShare are this colour's
          // part of them, so slices of a fabric add up to the fabric (custom reports sum these)
          leftover: Number(f.leftover), excessShare: Number(f.excess) * share, leftoverShare: Number(f.leftover) * share,
          totalReq, weeks, sapCons, bookingCons, consDiffPct, consUsed });
      };
      if (!codes.length) slice('other', [], 1);
      for (const g of codes) slice(g, [g], wholeQty > 0 ? qtyOf(g) / wholeQty : 1 / codes.length);
    }
    // within a style: color groups in code order, "other" last; inside a color the kg / meter fabrics first, the pieces (collar, cuff, bottom,
    // placket, neck, other trims) at the bottom in that order; then material number
    const mine = rows.splice(rows.findIndex((r) => r.styleName === s.sap_name) === -1 ? rows.length : rows.findIndex((r) => r.styleName === s.sap_name));
    // role inside each color: the kg / meter fabric with the most fabric per piece is the Body, other kg fabrics are trim fabrics (piping, tape,
    // contrast placket …), pieces (PC) are pieces. Unlinked ("other") fabrics get no role.
    // fabric per piece = the NEED before any leftover in stock (booking required, or SAP consumption / 12 when that is bigger): a body
    // fabric covered by leftover has a Total near 0 but is still the body (owner, 8 Dec 2026)
    for (const r of mine) {
      const booked = r.orderQty ? r.required / r.orderQty : 0, sap = r.sapCons != null ? r.sapCons / 12 : 0;
      r.perPiece = Math.round(Math.max(booked, sap) * 100000) / 100000;
    }
    for (const g of new Set(mine.map((r) => r.group))) {
      const kg = mine.filter((r) => r.group === g && !isTrim(r.unit));
      const body = g === 'other' ? null : kg.reduce((best, r) => (!best || r.perPiece > best.perPiece || (r.perPiece === best.perPiece && r.material < best.material) ? r : best), null);
      for (const r of mine.filter((x) => x.group === g)) r.role = g === 'other' ? '' : isTrim(r.unit) ? 'piece' : r === body ? 'body' : 'trimFabric';
    }
    mine.sort((a, b) => (a.group === 'other') - (b.group === 'other') || a.group.localeCompare(b.group) || ROLE_RANK[a.role ?? ''] - ROLE_RANK[b.role ?? ''] || isTrim(a.unit) - isTrim(b.unit) || partRank(a.description) - partRank(b.description) || a.material.localeCompare(b.material));
    rows.push(...mine);
  }
  return { rows, weeks: [...allWeeks].sort() };
}

/**
 * One row per shipment line (PO item, or SAP delivery date for POs without a PDF) per order color.
 * Each production figure (latest totals of the color) is split over the color's lines in fill order:
 * manual priority → earliest IHOD → buyer's last country last → PO → item.
 */
export function buildShipmentRows(order) {
  const lastCountry = order.buyer?.last_country ?? null;
  const rows = [];
  for (const s of order.styles) {
    const latest = latestByColor(s.daily_progress ?? []);
    const codes = [...new Set(s.sap_lines.map((l) => l.color_code))].sort();
    const poByNo = new Map(s.pos.map((p) => [p.po_no, p]));
    for (const code of codes) {
      const lines = fillOrder(shipLinesForColor(s, code), lastCountry);
      const prog = latest.get(`${s.id}|${code}`) ?? {};
      const split = (field) => allocate(Number(prog[field] ?? 0), lines).map((l) => l.allocated);
      const [cut, printIn, printOut, embIn, embOut, sew] = ['cut_total', 'print_in', 'print_out', 'emb_in', 'emb_out', 'sew_input'].map(split);
      const sapLabel = s.sap_lines.find((l) => l.color_code === code)?.color_label ?? code;
      lines.forEach((l, i) => {
        const p = poByNo.get(l.poNo);
        const item = p?.po_items.find((x) => x.id === l.poItemId);
        const pdfColor = item?.po_item_qty.find((q) => (s.color_links ?? []).some((k) => k.target_kind === 'po' && k.sap_color_code === code && k.target_ref === `${l.poNo}|${q.color_code}`));
        const sapPrice = s.sap_lines.find((x) => x.po_no === l.poNo && x.color_code === code && x.net_price !== null && x.net_price !== undefined)?.net_price;
        const price = pdfColor?.price ?? sapPrice ?? null;
        const status = !cut[i] ? 'not started' : sew[i] >= l.qty ? 'covered' : `short by ${l.qty - sew[i]}`;
        rows.push({ soNo: order.so_no, season: l.fromSap ? null : p?.season ?? null, styleNo: l.fromSap ? null : p?.style_no ?? null, styleName: s.sap_name, styleId: s.id,
          formName: l.fromSap ? null : p?.form_name ?? null, poNo: l.poNo, itemNo: l.itemNo, poItemId: l.poItemId, country: l.country, ihod: l.ihod,
          priority: l.priority, fromSap: l.fromSap, colorCode: code, colorDesc: pdfColor?.color_desc ?? sapLabel.replace(/^\d{3}-/, ''), price: price === null ? null : Number(price), qty: l.qty,
          cut: cut[i], printIn: printIn[i], printOut: printOut[i], embIn: embIn[i], embOut: embOut[i], sew: sew[i],
          cutBalance: l.qty * (1 + Number(s.cut_pct ?? 4) / 100) - cut[i], sewBalance: l.qty * (1 + Number(s.sew_pct ?? 3) / 100) - sew[i], status,
          parts: prog.parts ?? {} });
      });
    }
  }
  const k = (r) => `${r.ihod ?? '9999'}|${r.poNo}|${r.itemNo ?? ''}|${r.colorCode}`;
  return rows.sort((a, b) => k(a).localeCompare(k(b)));
}
