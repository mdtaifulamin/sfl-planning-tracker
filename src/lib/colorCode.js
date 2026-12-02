// colorCode.js — finds the 3-digit color code in any source's color text.
// Handles SAP labels "402-DK NAVY", fabric descriptions "(HB/402 DK N)", PDF "059",
// report numbers 59 -> "059", "100 - WHITE", "17 NORDIC BLUE" -> "017". Returns null when no code.
// Depends on: nothing. Used by: all parsers, autoMatch.

/** @param {string|number|null|undefined} text @returns {string|null} */
export function extractColorCode(text) {
  if (text === null || text === undefined) return null;
  if (typeof text === 'number') {
    return Number.isInteger(text) && text >= 0 && text < 1000 ? String(text).padStart(3, '0') : null;
  }
  const s = String(text).trim();
  if (!s) return null;
  let m = /^(\d{1,3})\s*-/.exec(s);                 // SAP label / "100 - WHITE"
  if (m) return m[1].padStart(3, '0');
  m = /^(\d{3})\s*\(/.exec(s);                    // SAP "069(AR 330-170)"
  if (m) return m[1];
  m = /\((?:HB\/)?(\d{3})\b/.exec(s);               // fabric description
  if (m) return m[1];
  m = /^(\d{1,3})(?:\.0+)?$/.exec(s);               // bare code
  if (m) return m[1].padStart(3, '0');
  m = /^(\d{1,3})\s+[A-Za-z]/.exec(s);              // "17 NORDIC BLUE"
  if (m) return m[1].padStart(3, '0');
  return null;
}
