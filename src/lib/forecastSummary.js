// forecastSummary.js — the numbers behind the Forecast dashboard: headline figures, one entry per month, and the styles that matter most
// (most past due, most value coming, most fabric still to get). Pure functions over the model from forecast.js.
// Depends on: forecastGrid (monthTitle). Used by: pages/forecastDashboard.js.
import { monthTitle } from './forecastGrid.js';

const r1 = (n) => Math.round(n * 10) / 10;
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);

/** Only the chosen months count: no past shipments and no past-due quantity. @param {ReturnType<import('./forecast.js').buildForecast>} model @returns the dashboard figures */
export function summarizeForecast(model, { topN = 6 } = {}) {
  const t = model.totals;
  const months = model.months.map((m) => ({ month: m, label: monthTitle(m), ...t.byMonth[m] }));
  const sum = (key) => months.reduce((s, m) => s + m[key], 0);
  const qty = sum('qty'), value = sum('value'), fabReq = sum('fabReq'), fabRec = sum('fabRec'), fabBal = sum('fabBal');
  const peak = months.reduce((best, m) => (!best || m.value > best.value ? m : best), null);
  const top = (list, key, n = topN) => list.filter((x) => x[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, n);
  const inRange = (r, key) => model.months.reduce((s, m) => s + r.byMonth[m][key], 0);
  const rows = model.rows.map((r) => ({ styleName: r.styleName, soNo: r.soNo, unit: r.unit, qty: inRange(r, 'qty'), value: inRange(r, 'value'), fabricBal: inRange(r, 'fabBal') }));
  return {
    kpis: {
      qty, value, styles: rows.filter((r) => r.qty > 0).length, peakMonth: peak && peak.value > 0 ? peak.label : '', peakValue: peak?.value ?? 0,
      fabReq, fabRec, fabBal, fabCoveredPct: r1(pct(fabRec, fabReq)),
    },
    months,
    maxMonthValue: Math.max(0, ...months.map((m) => m.value)),
    topValue: top(rows, 'value'), topQty: top(rows, 'qty'), topFabric: top(rows, 'fabricBal'),
  };
}

/** 1,234 → "1,234"; 1,234,567 → "1.23M"; 45,300 → "45.3K" (for cards and bar labels) */
export function compact(n) {
  const a = Math.abs(n ?? 0);
  if (a >= 1e6) return `${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: a < 100 ? 1 : 0 }).format(n ?? 0);
}
