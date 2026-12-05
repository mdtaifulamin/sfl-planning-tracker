// ui.js — tiny shared helpers for building screens: h() makes elements, fmt formats numbers/dates,
// showError puts a message in a box. No page logic lives here.
// Depends on: nothing. Used by: every page.

/** h('div.card', {onclick}, child, ...) — tag with optional .classes, attributes/props, children. */
export function h(spec, attrs = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs === null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) { children.unshift(attrs); attrs = {}; }
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const fmt = {
  qty: (n) => (n === null || n === undefined || n === '' ? '' : nf0.format(n)),
  dec: (n) => (n === null || n === undefined || n === '' ? '' : nf2.format(n)),
  date: (iso) => {
    if (!iso) return '';
    const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  },
};

export function showError(box, err) {
  box.textContent = err ? (err.message ?? String(err)) : '';
}

export function clear(el) { el.replaceChildren(); return el; }

/** A dashed box that accepts dropped files or a click-to-choose; calls onFiles(File[]). */
export function dropZone(title, hint, input, onFiles) {
  const zone = h('label.drop', {
    ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); },
    ondragleave: () => zone.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); onFiles([...e.dataTransfer.files]); },
  }, h('strong', title), h('div.muted', hint), input);
  input.addEventListener('change', () => { onFiles([...input.files]); input.value = ''; });
  return zone;
}

/**
 * A loading placeholder: a sliding bar, a message and shimmering rows (styles.css .loading). Call .say(text) to update the message,
 * e.g. "Loading orders… 3 of 17".
 * @param {string} text
 */
export function loadingView(text = 'Loading…') {
  const msg = h('div.load-msg', text);
  const box = h('div.loading', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div.load-bar'), msg,
    h('div.load-rows', h('div'), h('div'), h('div'), h('div', { style: { width: '70%' } }), h('div', { style: { width: '85%' } })));
  box.say = (t) => { msg.textContent = t; };
  return box;
}

/** Page help folded away: a small "How this works" toggle that opens the explanation (keeps screens calm for daily users). */
export function helpNote(...content) {
  return h('details.help-note', h('summary', h('span.help-i', 'i'), 'How this works'), h('div.help-body', ...content));
}
