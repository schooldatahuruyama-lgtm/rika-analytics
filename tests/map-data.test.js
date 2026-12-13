import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, CONCEPTS, unitById, conceptByKey, conceptsOfUnit, keyOfConceptId } from '../js/map-data.js';
import { PROBLEMS } from '../js/problem-data.js';

test('単元は 20 件', () => {
  assert.equal(UNITS.length, 20);
  assert.equal(unitById('light').grade, 1);
  assert.equal(unitById('nothing'), undefined);
});

test('項目の鍵は重ならず、単元の項目に引ける', () => {
  const keys = CONCEPTS.map(c => c.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(typeof conceptByKey('light/reflect-law').title, 'string');
  assert.ok(conceptsOfUnit('light').length > 0);
  assert.ok(conceptsOfUnit('light').every(c => c.unitId === 'light'));
  assert.deepEqual(conceptsOfUnit('nothing'), []);
});

test('keyOfConceptId', () => {
  assert.equal(keyOfConceptId('reflect-law'), 'light/reflect-law');
  assert.equal(keyOfConceptId('zzz'), 'unknown/zzz');
});

test('問題は項目に結びつく', () => {
  assert.equal(PROBLEMS['reflect-1-p1'].c, 'light/reflect-law');
  for (const p of Object.values(PROBLEMS)) {
    assert.ok(conceptByKey(p.c), p.c);
    assert.ok(p.t.length <= 40);
  }
});
