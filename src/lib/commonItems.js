// commonItems.js — fabric-booking lines that belong to every style whatever its colours (e.g. the hangtag loop).
// They are not tracked at all: skipped when the fabric booking is read, and hidden from orders already saved.
// Depends on: nothing. Used by: parseFabricBooking, both db stores (getOrder), pages/colorMatch.js. To add another item, add its words below.
const COMMON_WORDS = ['hangtag', 'hang tag'];

/** @param {string|null|undefined} description a fabric line's description */
export function isCommonItem(description) {
  const d = String(description ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return COMMON_WORDS.some((w) => d.includes(w));
}
