import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fabricLinksFor } from '../src/lib/fabricLinks.js';

const style = (links, fabrics) => ({
  sap_lines: [{ po_no: 'P1', color_code: '001', qty: 10 }, { po_no: 'P1', color_code: '100', qty: 5 }],
  fabrics, color_links: links,
});
const fab = (id, code, description = `BODY (${code} X)`) => ({ id, color_code: code, description });

test('a booking that came after the colours were linked: exact-code fabrics count as linked', () => {
  const s = style([{ target_kind: 'po', sap_color_code: '001', target_ref: 'P1|001' }], [fab('f1', '001'), fab('f2', '100'), fab('f3', '999')]);
  assert.deepEqual(fabricLinksFor(s).filter((l) => l.target_kind === 'fabric').map((l) => [l.target_ref, l.sap_color_code]), [['f1', '001'], ['f2', '100']]);
});

test('a style with fabric links of its own is left as the planner set it', () => {
  const s = style([{ target_kind: 'fabric', sap_color_code: '001', target_ref: 'f1' }], [fab('f1', '001'), fab('f2', '100')]);
  assert.deepEqual(fabricLinksFor(s).filter((l) => l.target_kind === 'fabric').map((l) => l.target_ref), ['f1']);
});

test('common items (hangtag loop) are never linked', () => {
  const s = style([], [fab('f1', '001', 'HANGTAG LOOP (001 BLACK) 100%C 3MM')]);
  assert.deepEqual(fabricLinksFor(s).filter((l) => l.target_kind === 'fabric'), []);
});
