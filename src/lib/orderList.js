// orderList.js — sorting, searching and neighbours for the Orders list and the SO switcher (pure, no browser).
// Default order is by SO number. Used by: browser/pages/orders.js, browser/pages/soNav.js.

const num = (v) => { const n = Number(String(v ?? '').replace(/\D/g, '')); return Number.isFinite(n) ? n : 0; };
const KEYS = {
  so: (o) => num(o.so_no),
  total: (o) => Number(o.total_qty) || 0,
  ihod: (o) => o.nearest_ihod || '9999-12-31',     // no date → last
  flags: (o) => Number(o.open_flags) || 0,
  buyer: (o) => String(o.buyer ?? '').toLowerCase(),
};

// sortOrders(orders, 'so'|'total'|'ihod'|'flags'|'buyer', 'asc'|'desc') → new array; ties fall back to SO number.
export function sortOrders(orders, key = 'so', dir = 'asc') {
  const get = KEYS[key] ?? KEYS.so;
  const sign = dir === 'desc' ? -1 : 1;
  return [...orders].sort((a, b) => {
    const x = get(a), y = get(b);
    const c = x < y ? -1 : x > y ? 1 : 0;
    return c * sign || KEYS.so(a) - KEYS.so(b) || String(a.so_no).localeCompare(String(b.so_no));
  });
}

// filterOrders(orders, text) → orders whose SO number, buyer or any style contains every word of the text (ignoring case).
export function filterOrders(orders, text) {
  const words = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return orders;
  return orders.filter((o) => { const hay = `${o.so_no} ${o.buyer ?? ''} ${o.styles ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

// neighbours(orders, soNo) → { prev, next } SO numbers in SO-number order (null at either end or when soNo is unknown).
export function neighbours(orders, soNo) {
  const list = sortOrders(orders, 'so').map((o) => o.so_no);
  const i = list.indexOf(soNo);
  return i < 0 ? { prev: null, next: null } : { prev: list[i - 1] ?? null, next: list[i + 1] ?? null };
}

// shortStyles(styles, max) → { shown, more } for a comma-separated style list ("A, B, C" → first max, how many hidden).
export function shortStyles(styles, max = 4) {
  const all = String(styles ?? '').split(/,\s*/).filter(Boolean);
  return { shown: all.slice(0, max).join(', '), more: Math.max(0, all.length - max) };
}
