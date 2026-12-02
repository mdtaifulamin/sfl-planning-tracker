// units.js — which fabric lines are counted in pieces (trims: collar, cuff, buttons …) and not in kg or meters.
// Depends on: nothing. Used by: lineFacts, views, forecast.

/** @param {string|null|undefined} unit @returns {boolean} true for PC / PCS / piece */
export const isTrim = (unit) => /^pcs?$|^piece/i.test(String(unit ?? '').trim());
