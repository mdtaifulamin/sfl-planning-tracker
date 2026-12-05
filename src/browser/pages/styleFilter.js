// styleFilter.js — the "find a style" bar used on the Fabric and Shipment screens (an SO can have 100+ styles).
// A search box (type part of a style name) plus a drop-down of all styles. Depends on: ui.
import { h } from '../ui.js';

/** @param {string[]} names all style names in the SO  @param {() => void} onChange called when the filter changes
 *  @returns {{el: HTMLElement, matches: (name: string) => boolean, shown: (count: number) => void}} */
export function styleFilter(names, onChange) {
  const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  let text = '', pick = '';
  const search = h('input', { id: 'style-search', type: 'search', placeholder: 'Type a style name…',
    oninput: () => { text = search.value.trim().toLowerCase(); if (text) { pick = ''; select.value = ''; } onChange(); } });
  const select = h('select', { id: 'style-pick', onchange: () => { pick = select.value; if (pick) { text = ''; search.value = ''; } onChange(); } },
    h('option', { value: '' }, `All styles (${unique.length})`), unique.map((n) => h('option', { value: n }, n)));
  const count = h('span.muted.small', { id: 'style-count' });
  const clear = h('button', { type: 'button', onclick: () => { text = ''; pick = ''; search.value = ''; select.value = ''; onChange(); } }, 'Show all');
  return {
    el: h('div.style-filter', h('label', 'Style: '), search, select, clear, count),
    matches: (name) => (pick ? name === pick : !text || name.toLowerCase().includes(text)),
    /** pick one style, as if chosen in the drop-down (used by ?style= links) */
    set: (name) => { if (!unique.includes(name)) return false; pick = name; text = ''; search.value = ''; select.value = name; return true; },
    shown: (n) => { count.textContent = n === unique.length ? '' : `${n} of ${unique.length} styles shown`; },
  };
}
