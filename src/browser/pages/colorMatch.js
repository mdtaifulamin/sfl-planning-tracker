// colorMatch.js — "Colors" screen: for each style, fabrics (left) · SAP colors (middle) · PO colors (right),
// with lines for links. Drag from a dot to another dot to link (or click one dot, then another).
// Click a line, then "Remove selected link". First visit links by matching 3-digit code; every change saves.
// Depends on: db, ui, lib/autoMatch. Used by: app.js route #/so/:soNo/colors.
import { withPart } from '../../lib/fabricPart.js';
import { db } from '../db.js';
import { h, fmt, clear, helpNote } from '../ui.js';
import { autoLink, linkStatus } from '../../lib/autoMatch.js';
import { fabricLinksFor } from '../../lib/fabricLinks.js';
import { soNav } from './soNav.js';
import { isCommonItem } from '../../lib/commonItems.js';

const SVG = 'http://www.w3.org/2000/svg';

function styleData(style) {
  const sapColors = [];
  for (const l of style.sap_lines) {
    let c = sapColors.find((x) => x.code === l.color_code);
    if (!c) sapColors.push(c = { code: l.color_code, label: l.color_label, qty: 0 });
    c.qty += Number(l.qty);
  }
  sapColors.sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const fabrics = style.fabrics.filter((f) => !isCommonItem(f.description)).map((f) => ({ id: f.id, colorCode: f.color_code, label: withPart(f.description), unit: f.unit, required: Number(f.required) || 0, excess: Number(f.excess) || 0 }))
    .sort((a, b) => String(a.colorCode ?? 'zzz').localeCompare(String(b.colorCode ?? 'zzz')));
  const poColors = [];
  for (const p of style.pos) for (const it of p.po_items) for (const q of it.po_item_qty) {
    const id = `${p.po_no}|${q.color_code}`;
    let c = poColors.find((x) => x.id === id);
    if (!c) poColors.push(c = { id, code: q.color_code, label: `PO ${p.po_no} · ${q.color_code} ${q.color_desc ?? ''}`, qty: 0 });
    c.qty += Number(q.qty);
  }
  poColors.sort((a, b) => a.id.localeCompare(b.id));
  return { sapColors, fabrics, poColors };
}

export async function render(el, { soNo }) {
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  let selectedLine = null;   // { section, key }
  const removeBtn = h('button', { disabled: true, onclick: () => selectedLine?.remove() }, 'Remove selected link');
  el.append(h('div.sticky-head', soNav(soNo, 'colors'), h('div.row', h('h1', 'Link colors'), removeBtn)),
    helpNote('Drag from a dot to a dot to link (or click one dot, then the other). Click a line to select it: a ✕ Remove link button appears on it (or press Delete). One fabric may serve several colors.'));

  window.addEventListener('keydown', (e) => {
    if (!el.isConnected || !selectedLine || !['Delete', 'Backspace'].includes(e.key) || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
    e.preventDefault(); selectedLine.remove();
  });

  for (const style of order.styles) {
    const data = styleData(style);
    let links = style.color_links.map((l) => ({ sapColorCode: l.sap_color_code, targetKind: l.target_kind, targetId: l.target_ref, auto: l.auto }));
    // common items (hangtag loop) are not colour-specific: drop any link made to one earlier
    const common = new Set(style.fabrics.filter((f) => isCommonItem(f.description)).map((f) => f.id));
    if (links.some((l) => l.targetKind === 'fabric' && common.has(l.targetId))) {
      links = links.filter((l) => !(l.targetKind === 'fabric' && common.has(l.targetId)));
      await db.saveColorLinks(style.id, links);
    }
    if (!links.length) {
      links = autoLink(data).links;
      if (links.length) await db.saveColorLinks(style.id, links);
    } else if (!links.some((l) => l.targetKind === 'fabric')) {
      // the booking came after the colours were linked: link its fabrics by exact colour code, as the numbers already do
      const add = fabricLinksFor(style).filter((l) => l.target_kind === 'fabric').map((l) => ({ sapColorCode: l.sap_color_code, targetKind: 'fabric', targetId: l.target_ref, auto: true }));
      if (add.length) { links = [...links, ...add]; await db.saveColorLinks(style.id, links); }
    }
    el.append(styleSection(style, data, () => links, async (next) => { links = next; await db.saveColorLinks(style.id, links); }));
  }

  function styleSection(style, data, getLinks, setLinks) {
    const status = h('span.link-status');
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'links');
    const item = (kind, attrs, label, sub) => h(`div.item.${kind}`, attrs, h('span.dot'), h('span.label', label), sub ? h('span.muted.small', sub) : null);
    // booked quantity (Required from the booking file) beside each fabric, excess in the tooltip (owner, 6 Dec 2026)
    const bq = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const colFab = h('div.col', h('h3', 'Fabric booking'), data.fabrics.map((f) => item('fabric', { 'data-id': f.id, title: `Booked ${bq(f.required)} ${f.unit ?? ''}${f.excess ? ` + excess ${bq(f.excess)}` : ''}` },
      `${f.colorCode ?? '⚠ no code'} · ${f.label}`, `${bq(f.required)} ${f.unit ?? ''}`.trim())));
    const colSap = h('div.col', h('h3', 'Order colors (SAP)'), data.sapColors.map((c) => item('sap', { 'data-code': c.code }, c.label, `${fmt.qty(c.qty)} pcs`)));
    const colPo = h('div.col', h('h3', 'PO colors (PDF)'), data.poColors.length ? data.poColors.map((p) => item('po', { 'data-id': p.id }, p.label, `${fmt.qty(p.qty)} pcs`))
      : h('p.muted.small', 'No PO PDFs saved for this style yet.'));
    const grid = h('div.link-grid', colFab, colSap, colPo);
    // the delete option appears right on the selected line (and the top button / Delete key do the same)
    const chip = h('button.link-remove', { type: 'button', hidden: true, title: 'Remove this link', onclick: () => selectedLine?.remove() }, '✕ Remove link');
    const section = h('section.card.style-links', { 'data-style': style.sap_name },
      h('div.row', h('h2', style.sap_name), status), h('div.link-area', svg, grid, chip));

    const find = (kind, id) => section.querySelector(kind === 'sap' ? `.item.sap[data-code="${CSS.escape(id)}"]` : `.item.${kind}[data-id="${CSS.escape(id)}"]`);
    // where a line touches an item: its dot, or (SAP color linked to a PO color) the SAP box's right edge
    const centre = (elm, rightEdge = false) => {
      const a = section.querySelector('.link-area').getBoundingClientRect(), d = elm.querySelector('.dot').getBoundingClientRect();
      if (rightEdge) { const r = elm.getBoundingClientRect(); return [r.right - a.left, d.top + d.height / 2 - a.top]; }
      return [d.left + d.width / 2 - a.left, d.top + d.height / 2 - a.top];
    };

    let selectedLink = null;   // the selected link of this style; kept when the lines are redrawn (resize, another change)
    // click a color (or a fabric / PO color) on its name: its lines and everything linked to it light up, the rest fades (owner, 8 Dec 2026);
    // click it again, or anywhere else, to clear
    let focus = null;          // { kind: 'sap'|'fabric'|'po', id }
    const touches = (l, f) => (f.kind === 'sap' ? l.sapColorCode === f.id : l.targetKind === f.kind && l.targetId === f.id);
    function paintFocus() {
      const links = getLinks();
      const on = focus ? links.filter((l) => touches(l, focus)) : [];
      section.classList.toggle('focusing', !!focus);
      svg.querySelectorAll('path.link').forEach((p) => p.classList.toggle('lit', on.includes(p.__link)));
      const lit = new Set();
      for (const l of on) { lit.add(`sap|${l.sapColorCode}`); lit.add(`${l.targetKind}|${l.targetId}`); }
      section.querySelectorAll('.item').forEach((x) => {
        const kind = x.classList.contains('sap') ? 'sap' : x.classList.contains('fabric') ? 'fabric' : 'po';
        const id = kind === 'sap' ? x.dataset.code : x.dataset.id;
        x.classList.toggle('lit', lit.has(`${kind}|${id}`));
        x.classList.toggle('focus', !!focus && focus.kind === kind && focus.id === id);
      });
    }
    function draw() {
      const links = getLinks();
      const st = linkStatus(links, data);
      status.replaceChildren(h('span.pill.ok', `✓ ${st.matched} matched`), ' ', st.needCount ? h('span.pill.warn', `⚠ ${st.needCount} need you`) : h('span.pill.ok', 'all linked'));
      for (const [kind, ids] of [['fabric', st.needYou.fabrics], ['po', st.needYou.po], ['sap', st.needYou.sap]]) {
        section.querySelectorAll(`.item.${kind}`).forEach((x) => x.classList.toggle('unlinked', ids.includes(kind === 'sap' ? x.dataset.code : x.dataset.id)));
      }
      const area = section.querySelector('.link-area');
      svg.setAttribute('width', area.offsetWidth); svg.setAttribute('height', area.offsetHeight);
      svg.replaceChildren();
      chip.hidden = true;
      for (const l of links) {
        const a = find('sap', l.sapColorCode), b = find(l.targetKind, l.targetId);
        if (!a || !b) continue;
        const [x1, y1] = centre(a, l.targetKind === 'po'), [x2, y2] = centre(b);
        const path = document.createElementNS(SVG, 'path');
        const mx = (x1 + x2) / 2;
        path.setAttribute('d', `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`);
        path.setAttribute('class', `link${l.auto ? ' auto' : ''}`);
        path.__link = l;
        // a wider invisible line on top makes the thin line easy to click
        const hit = document.createElementNS(SVG, 'path');
        hit.setAttribute('d', path.getAttribute('d')); hit.setAttribute('class', 'hit');
        const pick = () => {
          document.querySelectorAll('.link-area svg path.selected').forEach((p) => p.classList.remove('selected'));
          document.querySelectorAll('.link-remove').forEach((c) => { c.hidden = true; });
          path.classList.add('selected'); selectedLink = l;
          selectedLine = { remove: async () => { await setLinks(getLinks().filter((x) => x !== l)); selectedLine = null; selectedLink = null; removeBtn.disabled = true; draw(); } };
          removeBtn.disabled = false;
          chip.style.left = `${mx}px`; chip.style.top = `${(y1 + y2) / 2}px`; chip.hidden = false;
        };
        hit.addEventListener('click', pick); path.addEventListener('click', pick);
        svg.append(path, hit);
        if (l === selectedLink) pick();
      }
      paintFocus();
    }

    section.addEventListener('click', (e) => {
      if (e.target.closest('.link-remove') || e.target.closest('path')) return;
      const it = e.target.closest('.item');
      if (it && !e.target.closest('.dot')) {
        const kind = it.classList.contains('sap') ? 'sap' : it.classList.contains('fabric') ? 'fabric' : 'po';
        const id = kind === 'sap' ? it.dataset.code : it.dataset.id;
        focus = focus && focus.kind === kind && focus.id === id ? null : { kind, id };
      } else if (!it) focus = null;
      paintFocus();
      chip.hidden = true; selectedLink = null; svg.querySelectorAll('path.selected').forEach((p) => p.classList.remove('selected'));
      if (selectedLine && !section.querySelector('path.selected')) { selectedLine = null; removeBtn.disabled = true; }
    });

    // linking by drag or by two clicks
    let start = null, pending = null;
    const temp = document.createElementNS(SVG, 'path');
    temp.setAttribute('class', 'temp');
    const asLink = (p, q) => {
      const [s, t] = p.classList.contains('sap') ? [p, q] : [q, p];
      if (!s.classList.contains('sap') || t.classList.contains('sap')) return null;
      return { sapColorCode: s.dataset.code, targetKind: t.classList.contains('fabric') ? 'fabric' : 'po', targetId: t.dataset.id, auto: false };
    };
    const connect = async (p, q) => {
      const l = asLink(p, q);
      if (!l) return;
      if (getLinks().some((x) => x.sapColorCode === l.sapColorCode && x.targetKind === l.targetKind && x.targetId === l.targetId)) return;
      await setLinks([...getLinks(), l]);
      draw();
    };
    section.addEventListener('pointerdown', (e) => {
      const it = e.target.closest('.dot') && e.target.closest('.item');
      if (!it) return;
      e.preventDefault();
      start = it;
      svg.append(temp);
    });
    window.addEventListener('pointermove', (e) => {
      if (!start) return;
      const [x1, y1] = centre(start);
      const a = section.querySelector('.link-area').getBoundingClientRect();
      temp.setAttribute('d', `M${x1},${y1} L${e.clientX - a.left},${e.clientY - a.top}`);
    });
    window.addEventListener('pointerup', async (e) => {
      if (!start) return;
      const from = start; start = null; temp.remove();
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.item');
      if (!target || !section.contains(target)) return;
      section.querySelectorAll('.item.picked').forEach((x) => x.classList.remove('picked'));
      if (target !== from) { pending = null; await connect(from, target); return; }
      if (pending && pending !== from) { const p = pending; pending = null; await connect(p, from); return; }
      pending = from; from.classList.add('picked');
    });
    window.addEventListener('resize', draw);
    requestAnimationFrame(draw);
    return section;
  }
}
