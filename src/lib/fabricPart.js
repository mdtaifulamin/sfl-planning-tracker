// fabricPart.js — the garment part named by the letters after the bracketed colour in a fabric description:
// "SD LY SOL 60/2+70D LY Y/S (001 BLACK)CO" = collar. CO collar, CU cuff, BO bottom, PL placket, NE neck.
// Depends on: nothing. Used by: Fabric screen, Colors screen, Shipments week sheet (+ its Excel).

const PARTS = { CO: 'Collar', CU: 'Cuff', BO: 'Bottom', PL: 'Placket', NE: 'Neck' };

/** @param {string|null|undefined} description @returns {string} 'Collar' | 'Cuff' | 'Bottom' | 'Placket' | 'Neck' | '' (none) */
export function fabricPart(description) {
  const m = /\)\s*([A-Za-z]{2})\s*$/.exec(String(description ?? ''));
  return m ? (PARTS[m[1].toUpperCase()] ?? '') : '';
}

/** the description with the part name added ("… (001 BLACK)CO – Collar"); unchanged when it has no part letters */
export function withPart(description) {
  const p = fabricPart(description);
  return p ? `${description} – ${p}` : String(description ?? '');
}

const PART_ORDER = ['Collar', 'Cuff', 'Bottom', 'Placket', 'Neck'];
/** sort rank of the part named in a description: Collar, Cuff, Bottom, Placket, Neck, then anything else */
export const partRank = (description) => { const i = PART_ORDER.indexOf(fabricPart(description)); return i === -1 ? PART_ORDER.length : i; };
