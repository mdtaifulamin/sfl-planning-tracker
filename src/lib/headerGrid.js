// headerGrid.js — which header cell "owns" each column of a table header with colspans / rowspans: the lowest cell that spans just that
// column. Used to put a resize grip on the right cell. Depends on: nothing. Used by: browser/tableResize.js.

/** @param {{colSpan:number,rowSpan:number}[][]} rows header rows → cells @returns {{columns:number, owner:([number,number]|null)[]}} */
export function headerGrid(rows) {
  const taken = [];           // taken[r][c] = true when a rowspan from above sits there
  const owner = [];
  let columns = 0;
  rows.forEach((cells, r) => {
    taken[r] ??= [];
    let c = 0;
    cells.forEach((cell, i) => {
      while (taken[r][c]) c++;
      const span = Math.max(1, cell.colSpan || 1), down = Math.max(1, cell.rowSpan || 1);
      for (let rr = r; rr < r + down; rr++) { taken[rr] ??= []; for (let cc = c; cc < c + span; cc++) taken[rr][cc] = true; }
      if (span === 1) owner[c] = [r, i];          // later (lower) rows overwrite: the lowest single-column cell wins
      c += span;
      columns = Math.max(columns, c);
    });
  });
  return { columns, owner: Array.from({ length: columns }, (_, i) => owner[i] ?? null) };
}
