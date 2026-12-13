import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLinks, linksOf, traceBack, rikaUnitOfLesson } from '../js/map-logic.js';
import { LINKS, builtinLinkId } from '../js/map-links.js';
import { UNITS, CONCEPTS, conceptByKey } from '../js/map-data.js';

const A = 'light/straight';
const B = 'light/reflect-law';
const C = 'light/mirror-image';
const D = 'light/focus';

test('mergeLinks: 消した印・足した分', () => {
  const builtin = [
    { id: 'b-1', from: A, to: B, kind: 'prereq' },
    { id: 'b-2', from: B, to: C, kind: 'prereq' },
  ];
  const cloud = { removed: { 'b-1': true }, links: { x1: { from: A, to: D, kind: 'related', by: 'teacher' } } };
  const r = mergeLinks(builtin, cloud);
  assert.deepEqual(r.map(l => l.id), ['b-2', 'x1']);
  assert.deepEqual(r[1], { id: 'x1', from: A, to: D, kind: 'related' });
});

test('mergeLinks: マップに無い鍵・自分自身・重なりは除く', () => {
  const builtin = [{ id: 'b-1', from: A, to: B, kind: 'prereq' }];
  const cloud = { removed: {}, links: {
    n1: { from: A, to: 'light/nothing', kind: 'prereq' },
    n2: { from: 'zzz/q', to: B, kind: 'prereq' },
    n3: { from: A, to: A, kind: 'related' },
    n4: { from: A, to: B, kind: 'prereq' },
    n5: { from: A, to: B, kind: 'related' },
  } };
  const r = mergeLinks(builtin, cloud);
  assert.deepEqual(r.map(l => l.id), ['b-1', 'n5']);
});

test('mergeLinks: cloud が無くても動く', () => {
  const builtin = [{ id: 'b-1', from: A, to: B, kind: 'prereq' }];
  assert.equal(mergeLinks(builtin, undefined).length, 1);
  assert.equal(mergeLinks(builtin, {}).length, 1);
});

test('linksOf: 前提・関連（両向き）・発展', () => {
  const links = [
    { id: '1', from: A, to: B, kind: 'prereq' },
    { id: '2', from: B, to: C, kind: 'prereq' },
    { id: '3', from: D, to: B, kind: 'related' },
    { id: '4', from: B, to: D, kind: 'advanced' },
  ];
  const r = linksOf(links, B);
  assert.deepEqual(r.prereq, [A]);
  assert.deepEqual(r.related, [D]);
  assert.deepEqual(r.advanced, [D]);
  assert.deepEqual(linksOf(links, C).prereq, [B]);
  assert.deepEqual(linksOf(links, 'x/y'), { prereq: [], related: [], advanced: [] });
});

test('traceBack: 近い順・同じ項目は 1 回', () => {
  const links = [
    { id: '1', from: A, to: B, kind: 'prereq' },
    { id: '2', from: B, to: C, kind: 'prereq' },
    { id: '3', from: A, to: C, kind: 'prereq' },
    { id: '4', from: D, to: A, kind: 'prereq' },
  ];
  assert.deepEqual(traceBack(links, C, 3), [
    { key: B, depth: 1 }, { key: A, depth: 1 }, { key: D, depth: 2 },
  ]);
});

test('traceBack: 輪で止まり、深さで打ち切る', () => {
  const loop = [
    { id: '1', from: A, to: B, kind: 'prereq' },
    { id: '2', from: B, to: A, kind: 'prereq' },
  ];
  assert.deepEqual(traceBack(loop, A, 3), [{ key: B, depth: 1 }]);
  const chain = [
    { id: '1', from: 'a/1', to: 'a/2', kind: 'prereq' },
    { id: '2', from: 'a/2', to: 'a/3', kind: 'prereq' },
    { id: '3', from: 'a/3', to: 'a/4', kind: 'prereq' },
    { id: '4', from: 'a/4', to: 'a/5', kind: 'prereq' },
  ];
  assert.deepEqual(traceBack(chain, 'a/5', 3).map(x => x.depth), [1, 2, 3]);
  assert.deepEqual(traceBack(chain, 'a/5', 0), []);
});

test('traceBack: related・advanced はたどらない', () => {
  const links = [{ id: '1', from: A, to: B, kind: 'related' }];
  assert.deepEqual(traceBack(links, B, 3), []);
});

test('rikaUnitOfLesson: 3 通り', () => {
  const units = { u1: { name: '光の世界' }, u2: { name: ' 音の世界 ' }, u3: { name: '遠足' } };
  assert.equal(rikaUnitOfLesson({ unitId: 'u1' }, units, { u1: 'sound' }), 'sound');
  assert.equal(rikaUnitOfLesson({ unitId: 'u1' }, units, {}), 'light');
  assert.equal(rikaUnitOfLesson({ unitId: 'u2' }, units, {}), 'sound');
  assert.equal(rikaUnitOfLesson({ unitId: 'u3' }, units, {}), null);
  assert.equal(rikaUnitOfLesson({ unitId: 'none' }, units, {}), null);
  assert.equal(rikaUnitOfLesson({}, units, undefined), null);
});

test('LINKS: 形が正しく、項目が実在する', () => {
  const ids = new Set();
  const seen = new Set();
  for (const l of LINKS) {
    assert.match(l.id, /^b-[a-z0-9~-]+--[a-z0-9~-]+--(prereq|related|advanced)$/);
    assert.equal(l.id, builtinLinkId(l.from, l.to, l.kind));
    assert.ok(!ids.has(l.id));
    ids.add(l.id);
    assert.ok(conceptByKey(l.from), 'from ' + l.from);
    assert.ok(conceptByKey(l.to), 'to ' + l.to);
    assert.notEqual(l.from, l.to);
    assert.ok(['prereq', 'related', 'advanced'].includes(l.kind));
    const k = l.from + '>' + l.to + ':' + l.kind;
    assert.ok(!seen.has(k), '重なり ' + k);
    seen.add(k);
  }
  assert.ok(LINKS.length >= 150 && LINKS.length <= 300, String(LINKS.length));
});

test('LINKS: 教材のある単元に、単元をまたぐ前提がある（basics は除く）', () => {
  for (const u of UNITS.filter(x => x.hasContent && x.id !== 'basics')) {
    const cross = LINKS.some(l => l.kind === 'prereq' && l.to.startsWith(u.id + '/') && !l.from.startsWith(u.id + '/'));
    assert.ok(cross, u.id);
  }
});

test('LINKS: 前提に輪が無い', () => {
  const pre = new Map();
  for (const l of LINKS.filter(x => x.kind === 'prereq')) {
    if (!pre.has(l.to)) pre.set(l.to, []);
    pre.get(l.to).push(l.from);
  }
  for (const c of CONCEPTS) {
    const back = traceBack(LINKS, c.key, 100).map(x => x.key);
    assert.ok(!back.includes(c.key), c.key);
  }
});

test('builtinLinkId は中身から決まる', () => {
  assert.equal(builtinLinkId('light/straight', 'space/sp-moon', 'prereq'), 'b-light~straight--space~sp-moon--prereq');
});
