// bookingFile.js — the "New booking file" a planner sends to the planning manager when an SO is created or its qty changes
// (owner, 9 Dec 2026): one row per style (Job No, Factory, Buyer, Style, Merchandiser, Gmt Type, Order receive date, Booking month,
// Solid / Yarn dyed, Gmt Qty, Req. Fab, Ship dt, Price, Remarks). Gmt Qty and Ship dt (earliest) come from the SAP ship-date file, Price
// from the price file (the planner picks one when a style has several). When the SO is updated, every style is listed and those whose qty
// changed are highlighted with a remark ("1,000 pcs increased (was 3,966)"). Booking month, Solid / Yarn dyed and Req. Fab stay blank.
// Depends on: nothing. Used by: pages/bookingFileCard.js (Import SO and Update SO).

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const fmtN = (v) => Math.abs(v).toLocaleString('en-US');

/** @param {{name:string, lines:{qty:number, delivery_date?:string, net_price?:number}[]}[]} styles
 *  @returns {{style:string, qty:number, ship:string|null, prices:number[]}[]} prices: distinct, largest qty first */
export function styleSummary(styles) {
  return styles.map((s) => {
    const byPrice = new Map();
    let qty = 0, ship = null;
    for (const l of s.lines) {
      qty += n(l.qty);
      const d = l.delivery_date ? String(l.delivery_date).slice(0, 10) : null;
      if (d && (!ship || d < ship)) ship = d;
      if (l.net_price !== null && l.net_price !== undefined && l.net_price !== '') byPrice.set(n(l.net_price), (byPrice.get(n(l.net_price)) ?? 0) + n(l.qty));
    }
    const prices = [...byPrice.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([p]) => p);
    return { style: s.name, qty, ship, prices };
  });
}

/** after (today) against before (the SO as it was before this update; null for a new SO) → rows with change and remark, sorted by style */
export function bookingRows(before, after) {
  const was = new Map((before ?? []).map((s) => [s.style, s]));
  const rows = after.map((s) => {
    if (!before) return { ...s, change: 0, remark: '' };
    const old = was.get(s.style);
    if (!old) return { ...s, change: s.qty, remark: `New style: ${fmtN(s.qty)} pcs` };
    const change = s.qty - old.qty;
    return { ...s, change, remark: change > 0 ? `${fmtN(change)} pcs increased (was ${fmtN(old.qty)})` : change < 0 ? `${fmtN(change)} pcs decreased (was ${fmtN(old.qty)})` : '' };
  });
  if (before) for (const old of before) if (!after.some((s) => s.style === old.style)) rows.push({ style: old.style, qty: 0, ship: old.ship, prices: old.prices, change: -old.qty, remark: `Style removed (was ${fmtN(old.qty)} pcs)` });
  return rows.sort((a, b) => a.style.localeCompare(b.style));
}

export const HEAD = ['Job No', 'Factory', 'Buyer', 'Style', 'Merchandiser', 'Gmt Type', 'Order receive date', 'Booking month', 'Solid / Yarn dyed', 'Gmt Qty ', 'Req. Fab', 'Ship dt', 'Price', 'Remarks'];

/** @param {object[]} rows from bookingRows @param {{soNo:string, factory:string, receiveDate:string, merchandiser:string, itemType:(style)=>string, price:(style)=>number|null}} p */
export function bookingGrid(rows, p) {
  const so = String(p.soNo).replace(/^3000/, '');
  const grid = [['Square Fashions Ltd.', ...Array(HEAD.length - 1).fill('')], HEAD], meta = [{ kind: 'title' }, { kind: 'header' }];
  for (const r of rows) {
    grid.push([`SO-${so}`, p.factory, 'Hugo Boss', r.style, p.merchandiser, p.itemType(r.style) ?? '', p.receiveDate, '', '', r.qty, '', r.ship ?? '', p.price(r.style) ?? '', r.remark]);
    meta.push({ kind: 'line', changed: !!r.change });
  }
  grid.push(['Total', '', '', '', '', '', '', '', '', rows.reduce((t, r) => t + r.qty, 0), '', '', '', '']);
  meta.push({ kind: 'total' });
  return { name: `Booking-${so}`, grid, meta };
}
