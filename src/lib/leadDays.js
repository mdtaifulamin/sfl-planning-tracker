// leadDays.js — item types and how many days before a shipment its fabric must be in house.
// Jacket, Trouser and Blazer need 15 days, everything else 10 (owner's rule, 1 Dec 2026; Dress, Blazer and Sweat Shirt added 6 Dec 2026).
// Depends on: nothing. Used by: shipment risk, fabric screen (item type select).

export const ITEM_TYPES = ['Polo', 'Tee', 'Cap', 'Jacket', 'Trouser', 'Short Pant', 'Dress', 'Blazer', 'Sweat Shirt', 'Other'];

const LONG_LEAD = new Set(['Jacket', 'Trouser', 'Blazer']);

/** @param {string|null|undefined} itemType @returns {10|15} */
export function leadDaysFor(itemType) {
  return LONG_LEAD.has(itemType) ? 15 : 10;
}
