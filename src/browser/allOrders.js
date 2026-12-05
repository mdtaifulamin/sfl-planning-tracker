// allOrders.js — reads every active order in full (db.getOrder for each SO), for screens that work across orders (Forecast, Shipped file).
// Depends on: nothing (takes the db). Used by: pages/forecast.js, pages/shipped.js, pages/shipments.js, pages/upload.js.

/** @returns {Promise<object[]>} orders as db.getOrder returns them, ordered by SO number */
export async function loadAllOrders(db) {
  const list = await db.listOrders();
  return (await getOrders(db, list.map((so) => so.so_no))).sort((a, b) => a.so_no.localeCompare(b.so_no));
}

/** reads several orders at the same time (6 at once, so the database is not flooded); missing SOs are left out; keeps the given order */
export async function getOrders(db, soNos, atOnce = 6) {
  const out = new Array(soNos.length);
  let next = 0;
  const worker = async () => { while (next < soNos.length) { const i = next++; out[i] = await db.getOrder(soNos[i]); } };
  await Promise.all(Array.from({ length: Math.min(atOnce, soNos.length) }, worker));
  return out.filter(Boolean);
}
