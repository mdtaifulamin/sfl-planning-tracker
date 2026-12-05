// allOrders.js — reads every active order in full (db.getOrder for each SO), for screens that work across orders (Forecast, Shipped file).
// Depends on: nothing (takes the db). Used by: pages/forecast.js, pages/shipped.js, pages/shipments.js, pages/upload.js.

/** @returns {Promise<object[]>} orders as db.getOrder returns them, ordered by SO number */
export async function loadAllOrders(db, onProgress = null) {
  const list = await db.listOrders();
  return (await getOrders(db, list.map((so) => so.so_no), { onProgress })).sort((a, b) => a.so_no.localeCompare(b.so_no));
}

/**
 * Reads several orders a few at a time (3 at once: the free database is small, more at once makes big SOs time out) and tries a
 * failed one again twice after a short wait. Keeps the given order; SOs that do not exist are left out.
 * @returns {Promise<{orders: object[], failed: {soNo: string, error: Error}[]}>}
 */
export async function readOrders(db, soNos, { atOnce = 3, tries = 3, wait = 700, onProgress = null } = {}) {
  const out = new Array(soNos.length), failed = [];
  let next = 0, done = 0;
  const one = async (so) => {
    for (let t = 1; ; t++) {
      try { return await db.getOrder(so); } catch (error) {
        if (t >= tries) { failed.push({ soNo: so, error }); return null; }
        await new Promise((r) => setTimeout(r, wait * t));
      }
    }
  };
  const worker = async () => { while (next < soNos.length) { const i = next++; out[i] = await one(soNos[i]); done++; onProgress?.(done, soNos.length); } };
  await Promise.all(Array.from({ length: Math.min(atOnce, soNos.length) }, worker));
  return { orders: out.filter(Boolean), failed };
}

/** like readOrders, but stops with an error naming the SOs that could not be read (screens that need every order, e.g. the Forecast) */
export async function getOrders(db, soNos, opts) {
  const { orders, failed } = await readOrders(db, soNos, opts);
  if (failed.length) throw new Error(`Could not read SO ${failed.map((f) => f.soNo).join(', ')} (${failed[0].error.message}). Please refresh in a moment.`);
  return orders;
}
