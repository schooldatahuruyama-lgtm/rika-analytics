import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLinks, linksOf, nextOf, traceBack, rikaUnitOfLesson } from '../js/map-logic.js';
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

test('mergeLinks: 不正な種類は除き、related は向きが逆でも重なりとみなす', () => {
  const builtin = [{ id: 'b-1', from: A, to: B, kind: 'related' }];
  const cloud = { links: {
    k1: { from: A, to: B, kind: 'bogus' },
    k2: { from: A, to: B },
    k3: { from: B, to: A, kind: 'related' },
    k4: { from: B, to: A, kind: 'prereq' },
  } };
  assert.deepEqual(mergeLinks(builtin, cloud).map(l => l.id), ['b-1', 'k4']);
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
});

// 前提の輪を探す（カーンの方法: 入ってくる辺が 0 の項目から外していき、残れば輪）
function hasPrereqCycle(links) {
  const nodes = new Set();
  const indeg = new Map();
  const out = new Map();
  for (const l of links.filter(x => x.kind === 'prereq')) {
    for (const k of [l.from, l.to]) { nodes.add(k); if (!indeg.has(k)) indeg.set(k, 0); if (!out.has(k)) out.set(k, []); }
    out.get(l.from).push(l.to);
    indeg.set(l.to, indeg.get(l.to) + 1);
  }
  const queue = [...nodes].filter(k => indeg.get(k) === 0);
  let done = 0;
  while (queue.length) {
    const k = queue.shift();
    done++;
    for (const t of out.get(k)) {
      indeg.set(t, indeg.get(t) - 1);
      if (indeg.get(t) === 0) queue.push(t);
    }
  }
  return done < nodes.size;
}

test('輪の検出: 輪があれば見つけ、無ければ見つけない', () => {
  const cyc = [
    { from: A, to: B, kind: 'prereq' }, { from: B, to: C, kind: 'prereq' }, { from: C, to: A, kind: 'prereq' },
  ];
  assert.equal(hasPrereqCycle(cyc), true);
  assert.equal(hasPrereqCycle(cyc.slice(0, 2)), false);
  assert.equal(hasPrereqCycle([{ from: A, to: B, kind: 'related' }, { from: B, to: A, kind: 'related' }]), false);
});

test('LINKS: 前提に輪が無い', () => {
  assert.equal(hasPrereqCycle(LINKS), false);
});

test('LINKS: 前提の from は to より前（またはおなじ単元）で教える', () => {
  const idx = Object.fromEntries(UNITS.map((u, i) => [u.id, i]));
  for (const l of LINKS.filter(x => x.kind === 'prereq')) {
    const f = conceptByKey(l.from).unitId;
    const t = conceptByKey(l.to).unitId;
    assert.ok(idx[f] <= idx[t], `${l.from} → ${l.to}`);
  }
});

test('LINKS: 同じ 2 項目の組は 1 行だけ', () => {
  const seen = new Set();
  for (const l of LINKS) {
    const k = [l.from, l.to].sort().join('|');
    assert.ok(!seen.has(k), '重なり ' + k);
    seen.add(k);
  }
});

test('LINKS: 単元をまたぐ前提がある（本当に前提が無い単元は除く）', () => {
  const exempt = new Set([
    'basics', // 最初の単元で、前に学ぶ単元が無い
    'light', // 小学校の内容が土台で、同じ学年の先の単元は必要としない
    'sound', // 同上。波形などは単元の中で足りる
    'force', // 同上。力のはたらきから始まる
    'plants', // 観察の技能は内容の前提ではない（関連で結ぶ）
    'animals', // 同上。植物との分類は並びであって前提ではない
    'volcano', // 鉱物の観察の技能は前提ではない。マグマは小学校の内容から始まる
  ]);
  for (const u of UNITS.filter(x => x.hasContent && !exempt.has(x.id))) {
    const cross = LINKS.some(l => l.kind === 'prereq' && l.to.startsWith(u.id + '/') && !l.from.startsWith(u.id + '/'));
    assert.ok(cross, u.id);
  }
});

test('継承した鍵や存在しない対応先を使わない', () => {
  for (const id of ['constructor', '__proto__']) {
    assert.equal(rikaUnitOfLesson({ unitId: id }, {}, {}), null);
    assert.equal(rikaUnitOfLesson({ unitId: id }, {}, { [id]: 'missing' }), null);
    assert.equal(rikaUnitOfLesson({ unitId: id }, {}, { [id]: 'light' }), 'light');
    const link = { id, from: A, to: B, kind: 'prereq' };
    assert.deepEqual(mergeLinks([link], {}), [link]);
  }
});

test('手順書の規則が組みこみの鍵をすべて受け付け、先生の鍵と区別する', () => {
  const doc = readFileSync(new URL('../docs/setup/rules.md', import.meta.url), 'utf8');
  const { links, removed, unitOf } = JSON.parse(doc.split('```json')[1].split('```')[0]).analytics.map;
  const pattern = group => new RegExp(group.$id['.validate'].match(/\$id\.matches\(\/(.*?)\/\)/)[1]);
  for (const field of ['from', 'to']) {
    const rule = links.$id[field]['.validate'];
    const regex = new RegExp(rule.match(/matches\(\/(.*?)\/\)/)[1]);
    for (const { key } of CONCEPTS) assert.match(key, regex);
    for (const key of ['abc', ' ', 'a/b/c', 'a/' + 'x'.repeat(61)]) assert.doesNotMatch(key, regex);
  }
  assert.ok(unitOf.$unitId['.validate'].includes('$unitId.length <= 100'));
  const builtin = pattern(removed);
  const custom = pattern(links);
  for (const { id } of LINKS) {
    assert.match(id, builtin);
    assert.doesNotMatch(id, custom);
  }
  assert.doesNotMatch('c-test', builtin);
  assert.match('c-test', custom);
  assert.doesNotMatch('c-X', custom);
});

test('linksOf と traceBack は継承した名前も項目の鍵として比較する', () => {
  const links = [{ from: '__proto__', to: 'constructor', kind: 'prereq' }];
  assert.deepEqual(linksOf(links, 'constructor').prereq, ['__proto__']);
  assert.deepEqual(traceBack(links, 'constructor', 3), [{ key: '__proto__', depth: 1 }]);
});

test('AI の規則は先生だけに許し、案・判断・質問の形を確かめる', () => {
  const doc = readFileSync(new URL('../docs/setup/rules.md', import.meta.url), 'utf8');
  const { analytics } = JSON.parse(doc.split('```json')[1].split('```')[0]);
  for (const permission of ['.read', '.write']) {
    assert.equal(analytics[permission], "auth != null && root.child('teacherList').child(auth.uid).val() === true");
  }
  const { ai } = analytics;
  for (const unit of [ai.class.$classId.$unitId, ai.student.$sid.$unitId]) {
    assert.match(unit.createdAt['.validate'], /isNumber/);
    assert.match(unit.model['.validate'], /length <= 100/);
    assert.match(unit.result['.validate'], /length <= 60000/);
    const review = unit.review.$key;
    assert.ok(review['.validate'].includes('/^[a-z]{1,20}-[0-9]{1,2}$/'));
    assert.match(review.state['.validate'], /adopted.*rejected/);
    assert.match(review.note['.validate'], /length <= 200/);
    assert.equal(review.$other['.validate'], false);
    assert.equal(unit.$other['.validate'], false);
  }
  const chat = ai.chat.$classId.$unitId.$id;
  assert.ok(chat['.validate'].includes('/^q-[a-z0-9]{1,40}$/'));
  assert.match(chat.at['.validate'], /isNumber/);
  assert.match(chat.question['.validate'], /length <= 500/);
  assert.match(chat.answer['.validate'], /length <= 60000/);
  assert.equal(chat.$other['.validate'], false);
});

test('nextOf は自分を前提にする項目だけを重なりなく返す', () => {
  const link = { from: A, to: B, kind: 'prereq' };
  assert.deepEqual(nextOf([link, link, { from: C, to: A, kind: 'prereq' },
    { from: A, to: C, kind: 'related' }, { from: A, to: D, kind: 'advanced' }], A), [B]);
});
