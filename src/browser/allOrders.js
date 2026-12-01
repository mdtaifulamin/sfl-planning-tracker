// allOrders.js — reads every active order in full (db.getOrder for each SO), for screens that work across orders (Forecast, Shipped file).
// Depends on: nothing (takes the db). Used by: pages/forecast.js, pages/shipped.js.

/** @returns {Promise<object[]>} orders as db.getOrder returns them, ordered by SO number */
export async function loadAllOrders(db) {
  const list = await db.listOrders();
  const orders = [];
  for (const so of list) {
    const order = await db.getOrder(so.so_no);
    if (order) orders.push(order);
  }
  return orders.sort((a, b) => a.so_no.localeCompare(b.so_no));
}
