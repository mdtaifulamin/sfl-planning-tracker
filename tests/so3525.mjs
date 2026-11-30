// so3525.mjs — builds SO-3525 in a demo store (Excel files + chosen PO PDFs + automatic color links) for tests.
import { loadSheetRows, loadPdfItems } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parseFabricBooking } from '../src/lib/parseFabricBooking.js';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';
import { groupImport, poRows } from '../src/lib/importRows.js';
import { autoLink } from '../src/lib/autoMatch.js';
import { createDemoDb } from '../src/browser/dbDemo.js';

export async function so3525({ pdfs = ['po-91.pdf'], link = true } = {}) {
  const db = createDemoDb();
  await db.signIn('a@b', 'x');
  await db.saveImport(groupImport({
    sapLines: parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1')),
    priceLines: parsePrices(loadSheetRows('price.xlsx', 'Sheet1')),
    fabrics: parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1')),
  }));
  let order = await db.getOrder('30003525');
  for (const f of pdfs) {
    const doc = parsePoPdf(await loadPdfItems(f));
    const style = order.styles.find((s) => s.sap_lines.some((l) => l.po_no === doc.poNo));
    await db.savePo(style.id, poRows(doc));
  }
  order = await db.getOrder('30003525');
  if (link) {
    for (const s of order.styles) {
      const sapColors = [...new Set(s.sap_lines.map((l) => l.color_code))].map((code) => ({ code }));
      const poColors = s.pos.flatMap((p) => [...new Set(p.po_items.flatMap((i) => i.po_item_qty.map((q) => q.color_code)))].map((code) => ({ id: `${p.po_no}|${code}`, code })));
      await db.saveColorLinks(s.id, autoLink({ sapColors, fabrics: s.fabrics.map((f) => ({ id: f.id, colorCode: f.color_code })), poColors }).links);
    }
  }
  return { db, order: await db.getOrder('30003525') };
}

