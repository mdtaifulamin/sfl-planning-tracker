// datasets.js — the ready-made data sets a custom report is built on (spec §3). Each set says what one row is (grain), which loads it needs
// (`needs`, filled by browser/reportData.js), its columns (key, label, type T/N/D, unit, aggregates, count-once key, allocated) and a pure
// build(loads, params) → rows. Every number comes from the app's own functions (views, lineFacts, shipmentRisk, progress …), so a report
// shows the same figures as the screens. A set is `ready` only when its golden test (tests/customReports.datasets.test.mjs) passes.
// Depends on: customReports/sets/*. Used by: browser/reportData.js, the report builder and engine.

import { orderLines } from './sets/orderLines.js';
import { fabricBooking } from './sets/fabricBooking.js';
import { fabricByLine } from './sets/fabricByLine.js';
import { fabricReceived } from './sets/fabricReceived.js';
import { shipmentLines } from './sets/shipmentLines.js';
import { progress } from './sets/progress.js';
import { shipped } from './sets/shipped.js';
import { forecastVsShipped } from './sets/forecastVsShipped.js';

export { dayDeltas } from './sets/progress.js';
export { receiptRange } from './sets/fabricReceived.js';

/** golden test passed (key → true), or why not (key → reason) */
const STATUS = {
  orderLines: true, fabricBooking: true, fabricByLine: true, fabricReceived: true, shipmentLines: true, progress: true, shipped: true, forecastVsShipped: true,
};

const withStatus = (set) => ({ ...set, ready: STATUS[set.key] === true, ...(STATUS[set.key] === true ? {} : { notReadyReason: STATUS[set.key] }) });

export const DATASETS = Object.freeze(Object.fromEntries([orderLines, fabricBooking, fabricByLine, fabricReceived, shipmentLines, progress, shipped, forecastVsShipped]
  .map((s) => [s.key, Object.freeze(withStatus(s))])));

/** the sets in picker order, ready ones only unless `all` */
export const datasetList = (all = false) => Object.values(DATASETS).filter((s) => all || s.ready);

/** @param {string} key @returns {object|null} */
export const datasetOf = (key) => DATASETS[key] ?? null;

/** the params of a set with their defaults filled in (e.g. progress mode 'latest'; a null default = worked out at build time, e.g. this month) */
export function paramsWithDefaults(key, params = {}) {
  const out = {};
  for (const p of DATASETS[key]?.params ?? []) out[p.key] = params?.[p.key] ?? p.default ?? null;
  return out;
}
