// poReview.js — "PO PDFs" step for one SO: drop PO PDFs, check and correct each one, then Confirm to save.
// Shows the saved POs, POs still missing a PDF, and for the PO under review a banner comparing the grid
// with the PDF's own totals and with SAP. Re-uploading a PDF keeps earlier corrections.
// Depends on: db, files, ui, poGrid, lib parsePoPdf/countries/importRows/importDiff/checks/orderData.
import { db } from '../db.js';
import { readPdfItems } from '../files.js';
import { take } from '../handoff.js';
import { h, fmt, clear, showError, dropZone } from '../ui.js';
import { itemBlock } from './poGrid.js';
import { soNav } from './soNav.js';
import { parsePoPdf } from '../../lib/parsePoPdf.js';
import { DEFAULT_ADDRESS_MAP, countryFromAddress } from '../../lib/countries.js';
import { poRows } from '../../lib/importRows.js';
import { mergeCorrections } from '../../lib/importDiff.js';
import { findMismatches } from '../../lib/checks.js';
import { orderToParsed } from '../../lib/orderData.js';

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const { buyers } = await db.getSettings();
  const buyer = buyers.find((b) => b.id === order.buyer_id) ?? buyers[0];
  const queue = [];
  const err = h('div.error');
  const savedBox = h('div.card', { id: 'saved-pos' });
  const queueBox = h('div', { id: 'po-queue' });
  const reviewBox = h('div');
  const input = h('input', { type: 'file', id: 'po-files', multiple: true, accept: '.pdf' });

  el.append(soNav(soNo, 'po'), h('h1', `PO PDFs — SO ${soNo}`),
    h('p', h('a', { href: `#/so/${encodeURIComponent(soNo)}/colors` }, 'Next: link colors →')),
    savedBox,
    h('div.card', dropZone('Drop PO PDFs here', 'One or several; each is checked before saving', input, (fs) => add(fs)), queueBox, err),
    reviewBox);
  drawSaved();
  const waiting = take(`po:${soNo}`);
  if (waiting) await add(waiting);

  function drawSaved() {
    const parsed = orderToParsed(order);
    const savedPos = new Set(parsed.poDocs.map((d) => d.poNo));
    const sapPos = [...new Set(parsed.sapLines.map((l) => l.poNo))];
    const corrected = (p) => order.styles.flatMap((s) => s.pos).find((x) => x.po_no === p)
      ?.po_items.flatMap((i) => i.po_item_qty).filter((q) => Number(q.qty) !== Number(q.read_qty)).length ?? 0;
    clear(savedBox).append(h('h3', 'POs of this SO'), h('table', h('thead', h('tr', ['PO', 'Style', 'PDF', 'Items', 'Qty (PDF)', 'Corrected cells'].map((t) => h('th', t)))),
      h('tbody', sapPos.map((p) => {
        const d = parsed.poDocs.find((x) => x.poNo === p);
        return h('tr', h('td', p), h('td', parsed.sapLines.find((l) => l.poNo === p)?.styleName ?? d?.styleName ?? ''),
          h('td', savedPos.has(p) ? h('span.pill.ok', 'saved') : h('span.pill.warn', 'missing')),
          h('td.num', d ? d.items.length : ''), h('td.num', d ? fmt.qty(d.items.flatMap((i) => i.colors).reduce((t, c) => t + c.total, 0)) : ''),
          h('td.num', corrected(p) || ''));
      }))));
  }

  async function add(files) {
    showError(err, null);
    for (const f of files) {
      try {
        const doc = parsePoPdf(await readPdfItems(f), buyer?.address_map ?? {});
        if (!doc.poNo) throw new Error('no PO number found — is this a HUGO BOSS PO?');
        queue.push(doc);
      } catch (ex) { showError(err, `${f.name}: ${ex.message}`); }
    }
    if (!reviewBox.firstChild) next();
    else drawQueue();
  }

  function drawQueue() {
    clear(queueBox).append(queue.length ? h('p.muted', `${queue.length} more waiting`) : '');
  }

  function next() {
    clear(reviewBox);
    const doc = queue.shift();
    drawQueue();
    if (doc) review(doc);
  }

  function review(doc) {
    const parsed = orderToParsed(order);
    const savedDoc = order.styles.flatMap((s) => s.pos.map((p) => ({ p, s }))).find(({ p }) => p.po_no === doc.poNo);
    const savedCells = savedDoc ? savedDoc.p.po_items.flatMap((i) => i.po_item_qty.map((q) => ({ key: `${i.item_no}|${q.color_code}|${q.size}`, qty: q.qty, readQty: q.read_qty }))) : [];
    const incoming = doc.items.flatMap((i) => i.colors.flatMap((c) => Object.entries(c.sizes).map(([s, q]) => ({ key: `${i.itemNo}|${c.code}|${s}`, readQty: q }))));
    const corrections = {};
    for (const m of mergeCorrections(savedCells, incoming)) if (m.kept) corrections[m.key] = m.qty;
    if (savedDoc) {   // keep planner's saved country/IHOD choices too
      for (const it of doc.items) {
        const s = savedDoc.p.po_items.find((x) => x.item_no === it.itemNo);
        if (s) { it.country = s.country ?? it.country; it.ihod = s.ihod ?? it.ihod; }
      }
    }
    const sapStyle = parsed.sapLines.find((l) => l.poNo === doc.poNo)?.styleName;
    const styleSel = h('select', order.styles.map((s) => h('option', { value: s.id, selected: s.sap_name === (sapStyle ?? savedDoc?.s.sap_name) }, s.sap_name)));
    const countries = [...new Set([...Object.values(DEFAULT_ADDRESS_MAP), ...Object.values(buyer?.address_map ?? {})])];
    const banner = h('div', { id: 'po-banner' });

    const drawBanner = () => {
      const qty = (it, c, s) => corrections[`${it.itemNo}|${c.code}|${s}`] ?? c.sizes[s];
      const grid = doc.items.reduce((t, it) => t + it.colors.reduce((u, c) => u + Object.keys(c.sizes).reduce((v, s) => v + qty(it, c, s), 0), 0), 0);
      const value = doc.items.reduce((t, it) => t + it.colors.reduce((u, c) => u + Object.keys(c.sizes).reduce((v, s) => v + qty(it, c, s) * (c.price ?? 0), 0), 0), 0);
      const sapQty = parsed.sapLines.filter((l) => l.poNo === doc.poNo).reduce((t, l) => t + l.qty, 0);
      const current = { ...doc, items: doc.items.map((it) => ({ ...it, colors: it.colors.map((c) => ({ ...c, sizes: Object.fromEntries(Object.keys(c.sizes).map((s) => [s, qty(it, c, s)])) })) })) };
      const diffs = findMismatches({ sapLines: parsed.sapLines.filter((l) => l.poNo === doc.poNo), priceLines: [], poDocs: [current] })
        .filter((f) => f.kind === 'qty_differs' || f.kind === 'date_differs');
      const okQty = grid === doc.totalQty, okVal = Math.abs(value - (doc.totalValue ?? 0)) < 0.01;
      clear(banner).append(
        h(`div.notice.${okQty ? 'ok' : 'bad'}`, `Grid total ${fmt.qty(grid)} pcs — ${okQty ? 'matches' : 'differs from'} PDF Total Quantity ${fmt.qty(doc.totalQty)}`),
        h(`div.notice.${okVal ? 'ok' : 'warn'}`, `Grid value ${fmt.dec(value)} USD — PDF Total Value ${fmt.dec(doc.totalValue)} USD`),
        sapQty ? h(`div.notice.${diffs.length ? 'warn' : 'ok'}`, `SAP ship-date file: ${fmt.qty(sapQty)} pcs for this PO${diffs.length ? ` — ${diffs.length} differences:` : ' — sizes and dates agree'}`)
          : h('div.notice.warn', 'This PO is not in the SAP ship-date file — choose its style below.'),
        ...diffs.slice(0, 30).map((f) => h('div.small', `⚠ ${f.message}`)),
        ...doc.warnings.map((w) => h('div.notice.warn', `PDF: ${w}`)));
    };

    reviewBox.append(h('div', { id: 'po-review' },
      h('div.card',
        h('h2', `PO ${doc.poNo}`),
        h('div.row', h('span', `Created ${fmt.date(doc.createdOn)}`), h('span', doc.season), h('span', doc.formName), h('label', 'Style ', styleSel)),
        banner),
      doc.items.map((it) => itemBlock(it, corrections, { countries, onChange: drawBanner })),
      h('div.row',
        h('button.primary', {
          onclick: async (e) => {
            if (doc.items.some((it) => !it.country)) return showError(err, 'Choose the country for every item first.');
            e.target.disabled = true;
            try {
              const map = { ...(buyer?.address_map ?? {}) };
              let mapChanged = false;
              for (const it of doc.items) {      // remember a country the planner chose for a new address
                if (countryFromAddress(it.address, map) !== it.country) { map[it.address] = it.country; mapChanged = true; }
              }
              if (mapChanged && buyer) { buyer.address_map = map; await db.saveBuyer(buyer); }
              await db.savePo(styleSel.value, poRows(doc, corrections));
              order = await db.getOrder(soNo);
              await db.saveFlags(order.id, findMismatches(orderToParsed(order)));
              drawSaved();
              next();
            } catch (ex) { showError(err, ex); e.target.disabled = false; }
          },
        }, 'Confirm and save'),
        h('button', { onclick: () => next() }, 'Cancel (save nothing)'))));
    drawBanner();
  }
}
