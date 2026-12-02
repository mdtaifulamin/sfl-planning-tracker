import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fabricPart, withPart } from '../src/lib/fabricPart.js';

test('the letters after the bracketed colour name the garment part', () => {
  assert.equal(fabricPart('SD LY SOL 60/2+70D LY Y/S (001 BLACK)CO'), 'Collar');
  assert.equal(fabricPart('SD LY SOL 60/2+70D LY Y/S (296 AFTERGLOW)CU'), 'Cuff');
  assert.equal(fabricPart('SD LY SOL 60/2+70D Y/S (402 DK NAVY)BO'), 'Bottom');
  assert.equal(fabricPart('YD LY TIP 60/2+70D Y/S (HB/001 BLACK)PL'), 'Placket');
  assert.equal(fabricPart('YD LY TIP 60/2 Y/S+MER (HB/631 LT T)NE'), 'Neck');
});

test('case and spaces do not matter; no part letters or a letter pair that is not a part gives nothing', () => {
  assert.equal(fabricPart('x (001 BLACK) co '), 'Collar');
  assert.equal(fabricPart('x (001 BLACK) Cu'), 'Cuff');
  assert.equal(fabricPart('SD L/PIQUE 180 TD (001 BLACK)'), '');
  assert.equal(fabricPart('SD PIQUE (001 BLACK)XX'), '');
  assert.equal(fabricPart('CO FABRIC 180 (001 BLACK) KG'), '');   // CO inside the name, not after the bracket
  assert.equal(fabricPart(''), '');
  assert.equal(fabricPart(null), '');
});

test('withPart keeps the original text and adds the part name', () => {
  assert.equal(withPart('A (001 BLACK)CO'), 'A (001 BLACK)CO – Collar');
  assert.equal(withPart('A (001 BLACK)'), 'A (001 BLACK)');
});
