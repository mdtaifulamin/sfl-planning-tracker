// leadDays.js — item types and how many days before a shipment their fabric must be in house.
// Default list (owner's rule, 1 Dec 2026; Dress, Blazer, Sweat Shirt, Tank Top added 6 Dec 2026): Jacket, Trouser and Blazer 15 days,
// everything else 10. An admin can change the list and the days in Settings › Item types (stored in app_settings 'item_types').
// Depends on: nothing. Used by: shipment risk, fabric screen (item type select), settings.

export const DEFAULT_ITEMS = [
  ['Polo', 10], ['Tee', 10], ['Cap', 10], ['Jacket', 15], ['Trouser', 15], ['Short Pant', 10], ['Dress', 10], ['Blazer', 15],
  ['Sweat Shirt', 10], ['Tank Top', 10], ['Other', 10],
].map(([name, leadDays]) => ({ name, leadDays }));

export const ITEM_TYPES = DEFAULT_ITEMS.map((i) => i.name);

/** a saved list made safe: names trimmed, no blanks or repeats (case ignored), lead days 1–90 (else 10), "Other" always last */
export function cleanItems(list) {
  if (!Array.isArray(list) || !list.length) return DEFAULT_ITEMS;
  const seen = new Set(), out = [];
  for (const it of list) {
    const name = String(it?.name ?? '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key) || key === 'other') continue;
    seen.add(key);
    const d = Math.round(Number(it.leadDays));
    out.push({ name, leadDays: d >= 1 && d <= 90 ? d : 10 });
  }
  const other = list.find((it) => String(it?.name ?? '').trim().toLowerCase() === 'other');
  const od = Math.round(Number(other?.leadDays));
  out.push({ name: 'Other', leadDays: od >= 1 && od <= 90 ? od : 10 });
  return out;
}

/** @param {string|null|undefined} itemType @param {{name:string, leadDays:number}[]} [items] @returns {number} */
export function leadDaysFor(itemType, items = DEFAULT_ITEMS) {
  return items.find((i) => i.name === itemType)?.leadDays ?? 10;
}
