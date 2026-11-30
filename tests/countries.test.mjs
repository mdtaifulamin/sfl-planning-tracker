import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countryFromAddress } from '../src/lib/countries.js';

test('known delivery addresses', () => {
  assert.equal(countryFromAddress('HUGO BOSS AG DC FPG Filderstadt'), 'Germany');
  assert.equal(countryFromAddress('HUGO BOSS FASHIONS, INC. DC SAVANNAH'), 'USA');
  assert.equal(countryFromAddress('HUGO BOSS HONG KONG LTD DC Hong Kong / PLANT A - Pool'), 'Hong Kong');
  assert.equal(countryFromAddress('HUGO BOSS CHINA RETAIL CO.LTD. DC Shanghai'), 'China');
});

test('unknown address gives null; custom map wins', () => {
  assert.equal(countryFromAddress('Some DC Milano'), null);
  assert.equal(countryFromAddress('Some DC Milano', { Milano: 'Italy' }), 'Italy');
  assert.equal(countryFromAddress('HUGO BOSS AG DC FPG Filderstadt', { Filderstadt: 'DE' }), 'DE');
});
