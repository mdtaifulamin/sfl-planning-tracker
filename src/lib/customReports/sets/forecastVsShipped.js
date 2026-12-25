// forecastVsShipped.js — report data set "Forecast vs shipped (month)": one row per style (SO | style) with what the buyer plan forecasts for one
// calendar month, what of it is due up to today, and what the shipped file says was shipped in the month up to today.
// Forecast = buyer-plan lines (each seq its own qty) whose date falls in the month. The date follows "Date by" (as Shipment lines): Proposed IHOD
// (else Actual), Actual IHOD, or Ex-factory date; a plan line with no such date takes the app's PO date of its PO item — the Shipment
// forecast tab's rule. Plan lines go to a style by PO, then SO + similar style name, then alias (shippedMatch, the same as shipped rows).
// Shipped = shipped-file rows dated in the month and not after today, matched with shippedMatch as the Forecast tab does (PO, SO + style,
// the planner's aliases, exact style). Plan lines of SOs / styles the app does not know get rows of their own (plan SO | plan style,
// "Not in app"), and their PO numbers take shipped rows too; shipped rows nothing knows go to one row "Not in app". So
// Σ forecast = the plan lines of the month and Σ shipped till today = the shipped rows of the month up to today. Planner corrections of the
// Forecast tab (per PO, no date) are not used. Price = the style's qty-weighted price of its shipment lines (PO PDF, else SAP), as the
// Forecast tab: plan qty valued at its PO item's price (else PO, else style), shipped qty at its PO's price (else style). "Today" = loads.today.
// Sewing (owner, 22 Dec 2026): each app style also carries its Order qty and Sewing input as the Production screen shows them (sums of the style's shipment
// lines: input = the colours' latest sewing input split over the lines), both style totals, not only the month's lines. Input balance = this month's
// forecast qty − that sewing input (negative = more put into sewing than the month needs). Styles the app does not know have none of the three.
// Depends on: views, shippedMatch, shipmentWeeks, formula (DIV0), columns, sets/shipmentLines (BASES). Used by: customReports/datasets.js.

import { buildShipmentRows } from '../../views.js';
import { buildIndex, matchShipped } from '../../shippedMatch.js';
import { weekBasisDate } from '../../shipmentWeeks.js';
import { DIV0 } from '../../formula.js';
import { text, num, ordersOf, blank } from './columns.js';
import { BASES } from './shipmentLines.js';

export const NOT_IN_APP = 'Not in app';

const pcs = { unit: 'pcs' };
const usd = { unit: 'USD' };
const r3 = (n) => Math.round(n * 1000) / 1000;

/** 'YYYY-MM' of a 'YYYY-MM-DD' day */
export const monthOfToday = (today) => String(today ?? '').slice(0, 7);

/** qty-weighted average price per key, from shipment rows with a price */
function avgPrices(rows, keyOf) {
  const acc = new Map();
  for (const r of rows) {
    if (r.price === null || r.price === undefined) continue;
    const k = keyOf(r), m = acc.get(k) ?? { v: 0, q: 0 };
    m.v += r.price * r.qty; m.q += r.qty;
    acc.set(k, m);
  }
  return new Map([...acc].filter(([, m]) => m.q > 0).map(([k, m]) => [k, m.v / m.q]));
}

export const forecastVsShipped = {
  key: 'forecastVsShipped',
  label: 'Forecast vs shipped (month)',
  grain: 'One row = a style (SO | style) of the month, plus "Not in app"',
  version: 1,
  needs: ['orders', 'plan', 'shipped', 'aliases', 'today'],
  planOrders: true,
  params: [
    { key: 'month', label: 'Month', type: 'T', input: 'month', default: null, hint: 'this month' },
    { key: 'basis', label: 'Date by', type: 'T', default: 'proposed', options: BASES },
  ],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('inApp', 'In app'), text('poNos', 'POs'),
    num('forecastQty', 'Forecast this month', pcs), num('dueTillToday', 'Due till today', pcs), num('shippedTillToday', 'Shipped till today', pcs),
    num('excess', 'Excess shipped', pcs), num('short', 'Short shipped', pcs),
    num('balanceMonth', 'Balance of month', pcs), num('behindToday', 'Behind today', pcs),
    num('orderQty', 'Order qty (style)', pcs), num('sewInput', 'Sewing input (style)', pcs), num('inputBalance', 'Input balance (month forecast − input)', pcs),
    num('achievementPct', 'Achievement %', { unit: '%', aggs: ['avg', 'min', 'max'], fmt: 'pct' }),
    num('pricePcs', 'Price / pcs', { ...usd, aggs: ['avg', 'min', 'max'] }),
    num('forecastValue', 'Forecast value', usd), num('shippedValue', 'Shipped value', usd),
  ],
  /** @param {{orders?: Map<string,object>, plan?: {lines: object[]}, shipped?: object[], aliases?: Record<string,string>, today: string}} loads */
  build(loads, params = {}) {
    const today = loads.today;
    const month = /^\d{4}-\d{2}$/.test(params?.month ?? '') ? params.month : monthOfToday(today);
    const basis = BASES.some(([k]) => k === params?.basis) ? params.basis : 'proposed';
    const aliases = loads.aliases ?? {};
    const inMonth = (d) => !!d && d.slice(0, 7) === month;
    const orders = ordersOf(loads);

    // ───────── the app's styles: PO item dates and prices (the Shipment screen rows)
    const appDate = new Map(), styles = new Map();
    for (const o of orders) {
      const rows = buildShipmentRows(o);
      for (const r of rows) if (r.itemNo && r.ihod && !appDate.has(`${r.poNo}|${r.itemNo}`)) appDate.set(`${r.poNo}|${r.itemNo}`, r.ihod);
      for (const s of o.styles) {
        const mine = rows.filter((r) => r.styleId === s.id);
        const all = avgPrices(mine, () => 'style').get('style');
        const sumOf = (k) => Math.round(mine.reduce((t, r) => t + (Number(r[k]) || 0), 0));
        styles.set(s.id, { soNo: o.so_no, styleName: s.sap_name, inApp: true, item: avgPrices(mine, (r) => `${r.poNo}|${r.itemNo ?? ''}`),
          po: avgPrices(mine, (r) => r.poNo), price: all === undefined ? null : r3(all),
          orderQty: sumOf('qty'), sewInput: sumOf('sew') });
      }
    }
    const index = buildIndex(orders);

    // ───────── buckets
    const buckets = new Map();
    const bucket = (id, info) => {
      if (!buckets.has(id)) buckets.set(id, { ...info, pos: new Set(), forecastQty: 0, dueTillToday: 0, shippedTillToday: 0, excess: 0, short: 0, forecastValue: 0, shippedValue: 0, priced: false });
      return buckets.get(id);
    };
    const priceOfLine = (st, poNo, itemNo) => st?.item?.get(`${poNo}|${itemNo ?? ''}`) ?? st?.po?.get(poNo) ?? st?.price ?? null;

    // plan lines of the month: to an app style (by PO, SO + style, alias), else to their own plan SO | style
    const planIn = (loads.plan?.lines ?? []).map((l) => ({ l, date: weekBasisDate(l, basis) ?? appDate.get(`${l.poNo}|${l.itemNo}`) ?? null }))
      .filter((x) => inMonth(x.date));
    const planMatch = matchShipped(planIn.map(({ l }) => ({ poNo: l.poNo, soNo: l.soNo, fileStyle: l.styleName })), index, aliases);
    const outside = new Map();   // plan SO | plan style → pseudo style of a plan the app does not know
    planIn.forEach(({ l, date }, i) => {
      const m = planMatch[i].match;
      let b, st = null;
      if (m) { st = styles.get(m.styleId); b = bucket(m.styleId, st); } else {
        const id = `plan|${l.soNo ?? ''}|${l.styleName ?? ''}`;
        if (!outside.has(id)) outside.set(id, { id, so_no: blank(l.soNo), sap_name: blank(l.styleName) ?? NOT_IN_APP, pos: new Set() });
        outside.get(id).pos.add(l.poNo);
        b = bucket(id, { soNo: blank(l.soNo), styleName: blank(l.styleName) ?? NOT_IN_APP, inApp: false });
      }
      const qty = Number(l.orderQty) || 0;
      b.forecastQty += qty;
      if (date <= today) b.dueTillToday += qty;
      if (l.poNo) b.pos.add(l.poNo);
      const p = priceOfLine(st, l.poNo, l.itemNo);
      if (p !== null) { b.forecastValue += qty * p; b.priced = true; }
    });

    // shipped rows of the month up to today: app styles first, then the plan-only styles (their POs / SO + style), else "Not in app"
    const shipIn = (loads.shipped ?? []).filter((r) => inMonth(r.shipDate) && r.shipDate <= today);
    const pseudo = [...outside.values()].map((x) => ({ so_no: x.so_no, styles: [{ id: x.id, sap_name: x.sap_name, sap_lines: [...x.pos].map((po) => ({ po_no: po })), pos: [] }] }));
    const second = buildIndex(pseudo);
    second.soSet = null;   // a row of an SO the app knows can still be a plan-only style's
    const shipMatch = matchShipped(shipIn, index, aliases).map((r) => (r.match ? r : matchShipped([r], second, aliases)[0]));
    shipMatch.forEach((r) => {
      const m = r.match;
      const st = m ? styles.get(m.styleId) : null;
      const b = !m ? bucket('none', { soNo: null, styleName: NOT_IN_APP, inApp: false })
        : st ? bucket(m.styleId, st) : bucket(m.styleId, { soNo: m.soNo, styleName: m.styleName, inApp: false });
      const shipped = Number(r.shipped) || 0;
      b.shippedTillToday += shipped;
      b.excess += Number(r.excess) || 0;
      b.short += Number(r.short) || 0;
      if (r.poNo) b.pos.add(r.poNo);
      const p = (r.by === 'po' ? st?.po?.get(r.poNo) : null) ?? st?.price ?? null;
      if (p !== null) { b.shippedValue += shipped * p; b.priced = true; }
    });

    const rows = [...buckets.entries()].map(([id, b]) => ({
      soNo: b.soNo ?? null, styleName: b.styleName, styleId: b.inApp ? id : null, inApp: b.inApp ? 'In app' : NOT_IN_APP,
      poNos: b.pos.size ? [...b.pos].sort().join(', ') : null,
      forecastQty: b.forecastQty, dueTillToday: b.dueTillToday, shippedTillToday: b.shippedTillToday, excess: b.excess, short: b.short,
      balanceMonth: b.forecastQty - b.shippedTillToday, behindToday: b.dueTillToday - b.shippedTillToday,
      orderQty: b.orderQty ?? null, sewInput: b.sewInput ?? null, inputBalance: b.sewInput == null ? null : b.forecastQty - b.sewInput,
      achievementPct: b.dueTillToday === 0 ? DIV0 : b.shippedTillToday / b.dueTillToday,
      pricePcs: b.price ?? null,
      forecastValue: b.priced || b.price != null ? r3(b.forecastValue) : null, shippedValue: b.priced || b.price != null ? r3(b.shippedValue) : null,
      last: id === 'none',
    }));
    rows.sort((a, b) => a.last - b.last || String(a.soNo ?? '').localeCompare(String(b.soNo ?? ''), 'en', { numeric: true })
      || String(a.styleName).localeCompare(String(b.styleName), 'en', { numeric: true, sensitivity: 'base' }));
    return rows.map(({ last, ...r }) => r);
  },
};
