// countries.js — works out the shipment country from a PO delivery address.
// Case-insensitive "contains" match; the buyer's saved custom map is checked before the defaults.
// Unknown address -> null (the PO review screen then asks the planner once).
// Depends on: nothing. Used by: parsePoPdf, poReview page.

export const DEFAULT_ADDRESS_MAP = {
  Filderstadt: 'Germany',
  Biggleswade: 'UK',
  Toronto: 'Canada',
  Savannah: 'USA',
  Shanghai: 'China',
  'Hong Kong': 'Hong Kong',
};

/** @param {string} address @param {Record<string,string>} [customMap] @returns {string|null} */
export function countryFromAddress(address, customMap = {}) {
  const a = String(address ?? '').toLowerCase();
  for (const map of [customMap, DEFAULT_ADDRESS_MAP]) {
    for (const [key, country] of Object.entries(map)) {
      if (key && a.includes(key.toLowerCase())) return country;
    }
  }
  return null;
}
