// fabricByLine.js — report data set "Fabric by ship line": one row per PO item (or SAP date) × fabric × colour, the same numbers as the
// Shipments week sheet (lineFacts.lineFabricFacts, no as-of day, no typed corrections): the fabric the line needs, what of the received fabric
// covers it (earliest line first), balance = need − received, and the colour's cut qty for the line. The ship week is the line's App IHOD week.
// Colour qty and cut qty repeat on every fabric of a line, so they count once per SO + PO + item + IHOD + colour.
// Depends on: lineFacts, shipLines, allocate, shipmentWeeks, columns. Used by: customReports/datasets.js.

import { lineFabricFacts } from '../../lineFacts.js';
import { shipLinesForColor } from '../../shipLines.js';
import { fillOrder } from '../../allocate.js';
import { weekOf } from '../../shipmentWeeks.js';
import { text, date, num, ordersOf, blank, colourOf } from './columns.js';
import { ROLE } from './fabricBooking.js';

const lineKey = (r) => `${r.soNo}|${r.poNo}|${r.itemNo ?? ''}|${r.ihod ?? ''}|${r.colour}`;

export const fabricByLine = {
  key: 'fabricByLine',
  label: 'Fabric by ship line',
  grain: 'One row = a PO item (or SAP date) × fabric × colour',
  version: 1,
  needs: ['orders', 'weekStart'],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('poNo', 'PO'), text('itemNo', 'Item'), text('colour', 'Colour'),
    text('material', 'Material'), text('description', 'Description'), text('unit', 'Unit'), text('role', 'Role'),
    num('colorQty', 'Colour qty', { unit: 'pcs', onceKey: lineKey, onceLabel: 'ship line/colour' }),
    num('fabricQty', 'Fabric need', { onceKey: (r) => `${lineKey(r)}|${r.fabricId}`, onceLabel: 'ship line/colour/fabric' }),
    num('received', 'Received', { onceKey: (r) => `${lineKey(r)}|${r.fabricId}`, onceLabel: 'ship line/colour/fabric' }),
    num('balance', 'Balance', { onceKey: (r) => `${lineKey(r)}|${r.fabricId}`, onceLabel: 'ship line/colour/fabric' }),
    num('cutQty', 'Cut qty', { unit: 'pcs', onceKey: lineKey, onceLabel: 'ship line/colour' }),
    date('ihod', 'App IHOD'), date('expected', 'Expected delivery'), date('shipWeek', 'Ship week'),
  ],
  build(loads) {
    const rows = [];
    for (const order of ordersOf(loads)) {
      const lastCountry = order.buyer?.last_country ?? null;
      const styleOfFabric = new Map(order.styles.flatMap((s) => s.fabrics.map((f) => [f.id, s])));
      // lineFabricFacts lists a key's facts in fill order of each fabric's colour lines; the same lines give each fact its IHOD
      const ihodsOf = new Map();
      const linesOf = (style, colour, k) => {
        const id = `${style.id}|${colour}|${k}`;
        if (!ihodsOf.has(id)) ihodsOf.set(id, fillOrder(shipLinesForColor(style, colour), lastCountry).filter((l) => `${l.poNo}|${l.itemNo ?? ''}` === k).map((l) => l.ihod));
        return ihodsOf.get(id);
      };
      for (const [k, facts] of lineFabricFacts(order, null)) {
        const seen = new Map();   // fabric + colour → how many of its lines under this key were read so far
        for (const f of facts) {
          const style = styleOfFabric.get(f.fabricId);
          const n = seen.get(`${f.fabricId}|${f.color}`) ?? 0;
          seen.set(`${f.fabricId}|${f.color}`, n + 1);
          const ihod = blank(linesOf(style, f.color, k)[n] ?? null);
          const [poNo, itemNo] = k.split('|');
          rows.push({ soNo: order.so_no, styleName: style.sap_name, styleId: style.id, fabricId: f.fabricId, poNo, itemNo: itemNo || null,
            colour: colourOf(style, f.color), material: f.material, description: blank(f.description), unit: blank(f.unit), role: ROLE[f.role ?? ''] ?? f.role,
            colorQty: f.colorQty, fabricQty: f.fabricQty, received: f.received, balance: f.fabricQty - f.received, cutQty: f.cutQty,
            ihod, expected: blank(f.expected), shipWeek: weekOf(ihod, loads.weekStart ?? 1) });
        }
      }
    }
    return rows;
  },
};
