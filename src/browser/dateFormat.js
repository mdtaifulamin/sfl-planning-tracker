// dateFormat.js — date boxes show "05 Dec 2026" instead of the browser's mm/dd/yyyy, everywhere in the app.
// Each <input type="date"> keeps working as before (same value "2026-12-05", same calendar picker, same events); a label laid over it shows
// the friendly date while the box is not being typed in. New date boxes are picked up as pages draw. Used by: app.js.
const DESC = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-05" -> "05 Dec 2026"; '' for nothing or a bad date */
export function friendlyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
}

function enhance(input) {
  if (input.dataset.fmt) return;
  input.dataset.fmt = '1';
  const label = document.createElement('span');
  label.className = 'date-text';
  const wrap = document.createElement('span');
  wrap.className = 'date-fmt';
  input.parentNode.insertBefore(wrap, input);
  wrap.append(input, label);
  const update = () => { const t = friendlyDate(DESC.get.call(input)); label.textContent = t || 'dd mmm yyyy'; label.classList.toggle('empty', !t); };
  // a value set by the page's own code updates the label too
  Object.defineProperty(input, 'value', { configurable: true, get: () => DESC.get.call(input), set: (v) => { DESC.set.call(input, v); update(); } });
  for (const ev of ['input', 'change', 'blur']) input.addEventListener(ev, update);
  update();
}

/** start: format every date box now and every one added later */
export function startDateFormat(root = document.body) {
  root.querySelectorAll('input[type="date"]').forEach(enhance);
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches?.('input[type="date"]')) enhance(n); else n.querySelectorAll?.('input[type="date"]').forEach(enhance);
    }
  }).observe(root, { childList: true, subtree: true });
}
