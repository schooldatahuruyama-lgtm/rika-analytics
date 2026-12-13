import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChunk, mergeEntries, toOpps } from '../js/log-logic.js';
import { CONFIG } from '../js/config.js';

const key = id => `light/${id}`;
const ent = (o = {}) => ({
  eid: 'e1', at: '2026-12-01T03:00:00.000Z', problemId: 'p1',
  conceptId: 'reflect-law', correct: true, phase: 'main', ...o
});

test('parseChunk: 正しいかたまり', () => {
  const r = parseChunk('{"h":[{"eid":"a"},{"eid":"b"}],"x":[]}');
  assert.deepEqual(r, { entries: [{ eid: 'a' }, { eid: 'b' }], bad: 0 });
});

test('parseChunk: JSON でない・h が配列でない', () => {
  assert.deepEqual(parseChunk('x'), { entries: [], bad: 1 });
  assert.deepEqual(parseChunk('{"h":5}'), { entries: [], bad: 1 });
  assert.deepEqual(parseChunk('{}'), { entries: [], bad: 1 });
  assert.deepEqual(parseChunk('null'), { entries: [], bad: 1 });
  assert.deepEqual(parseChunk(undefined), { entries: [], bad: 1 });
});

test('parseChunk: object でない要素は捨てて数える', () => {
  const r = parseChunk('{"h":[{"eid":"a"},3,null,[1],"s"]}');
  assert.deepEqual(r.entries, [{ eid: 'a' }]);
  assert.equal(r.bad, 4);
});

test('mergeEntries: eid が同じものは 1 つ、eid なしは全部残す', () => {
  const r = mergeEntries([
    [{ eid: 'a', n: 1 }, { n: 2 }],
    [{ eid: 'a', n: 3 }, { eid: 'b' }, { n: 2 }]
  ]);
  assert.equal(r.length, 4);
  assert.equal(r.filter(e => e.eid === 'a').length, 1);
  assert.equal(r.filter(e => e.eid === undefined).length, 2);
});

test('toOpps: warmup・live は除き bad に数えない', () => {
  const r = toOpps([ent({ phase: 'warmup' }), ent({ phase: 'live' })], key, CONFIG);
  assert.deepEqual(r, { opps: [], bad: 0 });
});

test('toOpps: 壊れた記録は捨てて数える', () => {
  const r = toOpps([
    ent({ at: 'きのう' }),
    ent({ at: undefined }),
    ent({ conceptId: undefined }),
    ent({ problemId: 5 }),
    ent({ correct: 'yes' }),
    ent()
  ], key, CONFIG);
  assert.equal(r.opps.length, 1);
  assert.equal(r.bad, 5);
});

test('toOpps: 値と retry と項目の鍵', () => {
  const r = toOpps([
    ent({ correct: false }),
    ent({ phase: 'retry', correct: true }),
    ent({ phase: 'retry', correct: false }),
    ent({ phase: 'check', correct: true })
  ], key, CONFIG);
  assert.deepEqual(r.opps.map(o => [o.value, o.retry]),
    [[0, false], [0.5, true], [0, true], [1, false]]);
  assert.equal(r.opps[0].conceptKey, 'light/reflect-law');
  assert.equal(r.opps[0].at, Date.parse('2026-12-01T03:00:00.000Z'));
  assert.equal(r.opps[0].problemId, 'p1');
});

test('toOpps: 古い順に並べる', () => {
  const r = toOpps([
    ent({ at: '2026-12-03T00:00:00Z', problemId: 'c' }),
    ent({ at: '2026-12-01T00:00:00Z', problemId: 'a' }),
    ent({ at: '2026-12-02T00:00:00Z', problemId: 'b' })
  ], key, CONFIG);
  assert.deepEqual(r.opps.map(o => o.problemId), ['a', 'b', 'c']);
});
