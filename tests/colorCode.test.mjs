import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractColorCode } from '../src/lib/colorCode.js';

test('SAP labels', () => {
  assert.equal(extractColorCode('402-DK NAVY'), '402');
  assert.equal(extractColorCode('002-BLACK'), '002');
});

test('fabric descriptions', () => {
  assert.equal(extractColorCode('SD L/P/PIQUE 180 (402 DK NAVY)'), '402');
  assert.equal(extractColorCode('YD LY JACQ TIP 60/2+ Y/S (HB/402 DK N)CO'), '402');
  assert.equal(extractColorCode('YD LY TIP 60/2+70D Y/S(HB/402 DK NAVY)CO'), '402');
  assert.equal(extractColorCode('SD JACQ RIB 200 F/S+F/M(404 SKY CAPTAIN)'), '404');
});

test('uncoded fabric description gives null', () => {
  assert.equal(extractColorCode('YD TIP 60/2COMP DY Y/S (HB/WHITE)CO'), null);
});

test('PDF codes and report forms', () => {
  assert.equal(extractColorCode('059'), '059');
  assert.equal(extractColorCode(59), '059');
  assert.equal(extractColorCode(272.0), '272');
  assert.equal(extractColorCode('100 - WHITE'), '100');
  assert.equal(extractColorCode('17 NORDIC BLUE'), '017');
  assert.equal(extractColorCode(''), null);
  assert.equal(extractColorCode(null), null);
  assert.equal(extractColorCode('Sub Total'), null);
});

test('SAP label with the artwork reference in brackets right after the code (SO-3538)', () => {
  assert.equal(extractColorCode('069(AR 330-170)'), '069');
  assert.equal(extractColorCode('393(AR 324-910)'), '393');
  assert.equal(extractColorCode('937 (AR 105-750)'), '937');
});
