// reportData.js — reads what a report data set needs from the database and builds its rows, once per browser session.
// Each load (all orders, the buyer plan, typed notes, receipts of a range, progress, shipped file, shipped aliases, week start, item types, today) is read
// once and shared by every set that needs it; the built rows are kept per set + params. "Refresh" calls clearReportCache() and reads again.
// "Today" is the local calendar day (Dhaka), never a UTC date. At most 50,000 rows are kept (`capped` says so).
// Depends on: lib/customReports/datasets, allOrders. Used by: the report screens (browser/reports).

import { DATASETS, paramsWithDefaults, receiptRange } from '../lib/customReports/datasets.js';
import { readOrders } from './allOrders.js';

export const ROW_CAP = 50000;

/** local calendar day 'YYYY-MM-DD' (not toISOString: that is the UTC day, wrong in Dhaka before 6 am) */
export const todayIso = () => new Date().toLocaleDateString('en-CA');

const newCache = () => ({ loads: new Map(), rows: new Map(), readAt: new Map() });
let sessionCache = newCache();

/** forget everything read so far (Refresh); with a cache object given, clears that one */
export function clearReportCache(cache) {
  const c = cache ?? sessionCache;
  c.loads?.clear();
  c.rows?.clear();
  c.readAt?.clear();
}

/** a promise kept in the cache under `key`, with the moment it was read (cache.readAt); a failed read is not kept, so the next try reads
 * again. `used` collects the keys a data set read, for its "Data as of" stamp. */
function once(cache, key, read, used) {
  used?.add(key);
  if (!cache.loads.has(key)) {
    cache.readAt.set(key, new Date().toISOString());
    cache.loads.set(key, read().catch((e) => { cache.loads.delete(key); cache.readAt.delete(key); throw e; }));
  }
  return cache.loads.get(key);
}

/** one entry of `loads` */
async function loadOne(need, params, db, cache, today, warnings, used) {
  switch (need) {
    case 'today': return today;
    case 'weekStart': return once(cache, 'weekStart', () => db.getWeekStart().catch(() => 1), used);
    case 'items': return once(cache, 'items', () => (db.getItemTypes ? db.getItemTypes().catch(() => undefined) : Promise.resolve(undefined)), used);
    case 'plan': return once(cache, 'plan', () => db.getShipmentPlan(), used);
    // typed values live in tables of the shipment-sheet SQL update; without them the plan still shows (as on the Shipments screen)
    case 'notes': return once(cache, 'notes', () => db.getShipmentNotes().catch(() => ({ lines: [], fabrics: [] })), used);
    case 'shipped': return once(cache, 'shipped', () => db.getShippedRows(), used);
    // the planner's shipped-file style aliases (Shipped tab); without the table (or getShippedMeta) rows simply match without them
    case 'aliases': return once(cache, 'aliases', () => (db.getShippedMeta ? db.getShippedMeta().then((m) => m?.aliases ?? {}).catch(() => ({})) : Promise.resolve({})), used);
    case 'receipts': {
      const { from, to } = receiptRange(params, today);
      return once(cache, `receipts|${from}|${to}`, () => db.listReceipts(from, to), used);
    }
    case 'orders': {
      const read = await once(cache, 'orders', async () => {
        const list = await db.listOrders();
        return readOrders(db, list.map((so) => so.so_no));
      }, used);
      for (const f of read.failed) warnings.push(`Could not read SO ${f.soNo} (${f.error?.message ?? 'error'}); its rows are missing. Refresh in a moment.`);
      return new Map(read.orders.map((o) => [o.so_no, o]));
    }
    case 'progress': {
      const orders = await loadOne('orders', params, db, cache, today, [], used);
      const ids = [...orders.values()].flatMap((o) => o.styles.map((s) => s.id));
      return once(cache, 'progress', () => db.listProgress(ids), used);
    }
    default: throw new Error(`Unknown data need: ${need}`);
  }
}

/**
 * @param {string} key data set key @param {object} params the block's params @param {object} db @param {object} [cache] defaults to the session cache
 * @returns {Promise<{rows:object[], columns:object[], asOf:string, rowCount:number, capped:boolean, warnings:string[]}>}
 *   asOf = when the oldest load used was read from the database (an ISO date-time, shown in local time by the screen)
 */
export async function loadDataset(key, params, db, cache) {
  const c = cache ?? sessionCache;
  c.loads ??= new Map(); c.rows ??= new Map(); c.readAt ??= new Map();
  const set = DATASETS[key];
  if (!set) throw new Error(`Unknown data set: ${key}`);
  const p = paramsWithDefaults(key, params);
  const rowKey = `${key}|${JSON.stringify(p)}`;
  if (c.rows.has(rowKey)) return c.rows.get(rowKey);
  const today = todayIso();
  const warnings = [];
  const loads = {};
  const used = new Set();
  await Promise.all(set.needs.map(async (n) => { loads[n] = await loadOne(n, p, db, c, today, warnings, used); }));
  // the buyer plan can name SOs that are not in the order list (e.g. archived): a set that lists plan lines (planOrders) reads those too, as
  // the Shipments screen does; Order lines reads the plan only for its countries and keeps to the order list
  if (set.planOrders && loads.plan && loads.orders) {
    const missing = [...new Set(loads.plan.lines.map((l) => l.soNo).filter((so) => so && !loads.orders.has(so)))];
    if (missing.length) {
      const extra = await once(c, `orders+${missing.join(',')}`, () => readOrders(db, missing), used);
      loads.orders = new Map([...loads.orders, ...extra.orders.map((o) => [o.so_no, o])]);
    }
  }
  const all = set.build(loads, p);
  const capped = all.length > ROW_CAP;
  if (capped) warnings.push(`Only the first ${ROW_CAP.toLocaleString('en-US')} of ${all.length.toLocaleString('en-US')} rows are used; filter the data set.`);
  // the data is as old as the oldest thing it was built from (orders may have been read minutes before this set was built)
  const asOf = [...used].map((k) => c.readAt.get(k)).filter(Boolean).sort()[0] ?? new Date().toISOString();
  const result = { rows: capped ? all.slice(0, ROW_CAP) : all, columns: set.columns, asOf, rowCount: all.length, capped, warnings };
  c.rows.set(rowKey, result);
  return result;
}
