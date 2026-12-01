// readyToArchive.js — is an SO finished enough to archive? Rule (owner, 1 Dec 2026): every PO has its PDF saved and
// one calendar month has passed since the latest PO-PDF ship date. The admin can also mark an SO ready by hand.
// Pure functions, no dependencies. Used by: pages/orders.js, pages/archiveSo.js.

/** Add whole calendar months to an ISO date (YYYY-MM-DD); the day is clamped to the end of a shorter month. */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const idx = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** @param {{lastIhod: string|null, posWithoutPdf: number, readyManual: boolean}} so
 *  @param {string} today YYYY-MM-DD
 *  @returns {{ready: boolean, reason: string, readyOn: string|null}} */
export function readyToArchive({ lastIhod, posWithoutPdf, readyManual }, today) {
  const readyOn = lastIhod ? addMonths(String(lastIhod).slice(0, 10), 1) : null;
  if (readyManual) return { ready: true, reason: 'marked ready by admin', readyOn };
  if (posWithoutPdf > 0) return { ready: false, reason: `${posWithoutPdf} PO${posWithoutPdf === 1 ? '' : 's'} still need a PO PDF`, readyOn };
  if (!lastIhod) return { ready: false, reason: 'no ship dates yet (no PO PDF saved)', readyOn };
  if (today >= readyOn) return { ready: true, reason: `one month passed since the last ship date (${String(lastIhod).slice(0, 10)})`, readyOn };
  return { ready: false, reason: `ready on ${readyOn} (one month after the last ship date ${String(lastIhod).slice(0, 10)})`, readyOn };
}
