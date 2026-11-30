// poGrid.js — draws one PO item block for the PO review screen: address, country, IHOD and an
// editable color × size grid with totals. Edited cells are marked and show "PDF said X".
// Depends on: ui.js, lib/normalize (compareSizes). Used by: poReview.js.
import { h, fmt } from '../ui.js';
import { compareSizes } from '../../lib/normalize.js';

/**
 * @param {object} item PoItem (mutated: country, ihod)
 * @param {Record<string, number>} corrections key "<itemNo>|<color>|<size>" -> qty (mutated)
 * @param {{countries:string[], onChange:()=>void}} opts
 */
export function itemBlock(item, corrections, { countries, onChange }) {
  const sizes = [...new Set(item.colors.flatMap((c) => Object.keys(c.sizes)))].sort(compareSizes);
  const value = (c, s) => corrections[`${item.itemNo}|${c.code}|${s}`] ?? c.sizes[s];
  const rowTotal = (c) => sizes.reduce((t, s) => t + (value(c, s) ?? 0), 0);

  const totals = h('tr.sub');
  const drawTotals = () => {
    totals.replaceChildren(h('td', 'Total'), ...sizes.map((s) => h('td.num', fmt.qty(item.colors.reduce((t, c) => t + (value(c, s) ?? 0), 0)))),
      h('td.num', fmt.qty(item.colors.reduce((t, c) => t + rowTotal(c), 0))), h('td'));
  };

  const rows = item.colors.map((c) => {
    const totalCell = h('td.num', fmt.qty(rowTotal(c)));
    const cells = sizes.map((s) => {
      const key = `${item.itemNo}|${c.code}|${s}`;
      const read = c.sizes[s];
      if (read === undefined) return h('td');
      const input = h('input.cell', { type: 'number', min: 0, value: String(value(c, s)), 'data-key': key });
      const mark = () => {
        const edited = key in corrections && corrections[key] !== read;
        input.classList.toggle('edited', edited);
        input.title = edited ? `PDF said ${read}` : '';
      };
      input.addEventListener('change', () => {
        const n = Number(input.value);
        if (input.value === '' || Number.isNaN(n) || n < 0) { input.value = String(value(c, s)); return; }
        if (n === read) delete corrections[key]; else corrections[key] = n;
        mark(); totalCell.textContent = fmt.qty(rowTotal(c)); drawTotals(); onChange();
      });
      mark();
      return h('td.num', input);
    });
    return h('tr', h('td', `${c.code} ${c.desc}`), ...cells, totalCell, h('td.num', fmt.dec(c.price)));
  });
  drawTotals();

  const country = h('select.country', { onchange: () => { item.country = country.value || null; onChange(); } },
    h('option', { value: '' }, '— choose country —'),
    [...new Set([...countries, item.country].filter(Boolean))].sort().map((c) => h('option', { value: c, selected: c === item.country }, c)));
  const ihod = h('input', { type: 'date', value: item.ihod ?? '', onchange: () => { item.ihod = ihod.value || null; onChange(); } });

  return h('div.card.po-item',
    h('div.row', h('strong', `Item ${item.itemNo}`), h('label', 'Country ', country), h('label', 'IHOD ', ihod),
      item.country ? null : h('span.warn-mark', '⚠ choose the country')),
    h('div.muted.small', item.address),
    h('div.table-wrap', h('table',
      h('thead', h('tr', h('th', 'Color'), ...sizes.map((s) => h('th.num', s)), h('th.num', 'Total'), h('th.num', 'Price'))),
      h('tbody', rows, totals))));
}
