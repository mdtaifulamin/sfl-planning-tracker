import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoLink } from '../src/lib/autoMatch.js';

const input = {
  sapColors: [{ code: '402', label: '402-DK NAVY' }, { code: '103', label: '103-WHITE' }, { code: '555', label: '555-RED' }],
  fabrics: [{ id: 'f1', colorCode: '402' }, { id: 'f2', colorCode: '402' }, { id: 'f3', colorCode: null }],
  poColors: [{ id: '4901|402', code: '402' }, { id: '4901|103', code: '103' }, { id: '4901|999', code: '999' }],
};

test('links by matching 3-digit code', () => {
  const r = autoLink(input);
  assert.equal(r.links.filter((l) => l.sapColorCode === '402').length, 3);
  assert.ok(r.links.every((l) => l.auto === true));
  assert.deepEqual(r.links.find((l) => l.targetId === 'f1'), { sapColorCode: '402', targetKind: 'fabric', targetId: 'f1', auto: true });
});

test('uncoded fabric stays unmatched', () => {
  assert.deepEqual(autoLink(input).unmatched.fabrics, ['f3']);
});

test('unknown PO code and SAP colors without links are unmatched', () => {
  const r = autoLink(input);
  assert.deepEqual(r.unmatched.po, ['4901|999']);
  assert.deepEqual(r.unmatched.sap, ['555']);
});

import { linkStatus } from '../src/lib/autoMatch.js';
test('linkStatus counts matched items and lists what needs the planner', () => {
  const links = [{ sapColorCode: '402', targetKind: 'fabric', targetId: 'f1' }, { sapColorCode: '402', targetKind: 'po', targetId: 'P|402' }];
  const s = linkStatus(links, { sapColors: [{ code: '402' }, { code: '100' }], fabrics: [{ id: 'f1' }, { id: 'f2' }], poColors: [{ id: 'P|402' }] });
  assert.equal(s.matched, 2);
  assert.deepEqual(s.needYou, { sap: ['100'], fabrics: ['f2'], po: [] });
  assert.equal(s.needCount, 2);
});
