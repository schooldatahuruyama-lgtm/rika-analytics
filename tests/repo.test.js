import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepo, SourceError } from '../js/repo.js';
import { createCache } from '../js/cache.js';
import { CONFIG } from '../js/config.js';
import { NetError } from '../js/net.js';

const text = '{"h":[{"eid":"one"}],"x":[]}';
function setup(extra = {}, uid = 'teacher') {
  const data = {
    'teacherList/teacher': true, classes: { c: { name: '組', year: 2026, createdAt: 0 } },
    'members/c': { a: 1, b: 2, c: 3 }, 'students/a': { uid: 'x' }, 'students/b': { uid: 'y' },
    'lessons/c': { l: { title: '光', materials: {} } },
    'records/c': { l: { a: { level: 3, ink: '絵' } } },
    'rika/log/x': { old: true, next: true }, 'rika/log/x/next': text,
    'rika/log/y': { first: true }, 'rika/log/y/first': text, ...extra
  };
  const calls = [], writes = [];
  const net = {
    async get(path, options) {
      calls.push([path, options]);
      if (data[path] instanceof Error) throw data[path];
      return data[path] ?? null;
    },
    async put(...args) { writes.push(args); },
    async remove(path) { writes.push([path]); }
  };
  const chunks = { x: { old: text } };
  const cache = {
    async getChunks(id) { return { ...chunks[id] }; },
    async putChunks(id, values) { chunks[id] = { ...chunks[id], ...values }; },
    async clear() { delete chunks.x; }
  };
  const repo = createRepo({ net, cache, auth: { uid: () => uid }, now: () => 123 });
  return { repo, calls, writes, data, chunks };
}

test('ログインと先生の確認より先に一覧を読まない', async () => {
  const { repo, calls } = setup({ 'teacherList/teacher': false });
  await assert.rejects(repo.loadIndex(), e => e instanceof SourceError && e.kind === 'not-teacher');
  assert.equal(calls.length, 1);
  await assert.rejects(setup({}, null).repo.loadIndex(), { kind: 'signed-out' });
});

test('マップだけ拒まれても一覧を読める', async () => {
  const index = await setup({ 'analytics/map': new NetError('denied') }).repo.loadIndex();
  assert.equal(index.mapWritable, false);
  assert.deepEqual(index.cloudMap, { links: {}, removed: {}, unitOf: {} });
  assert.deepEqual(index.classes.c, { name: '組', year: 2026 });
});

test('uid ごとに足りない分だけ読み、重複と不要な欄を除く', async () => {
  const { repo, calls, data } = setup();
  const c = await repo.loadClass('c');
  assert.equal(c.uids.c, null);
  assert.ok(!Object.hasOwn(c.logs, 'c'));
  assert.deepEqual(c.logs.a, { entries: [{ eid: 'one' }], bad: 0 });
  assert.deepEqual(c.records.l.a, { level: 3 });
  assert.deepEqual(c.lessons.l, { title: '光' });
  await repo.loadClass('c');
  assert.deepEqual(calls.filter(([p]) => p.startsWith('rika/log/x')), [
    ['rika/log/x', { shallow: true }], ['rika/log/x/next', undefined], ['rika/log/x', { shallow: true }]
  ]);
  data['students/a'] = { uid: 'z' };
  assert.deepEqual((await repo.loadClass('c')).logs.a.entries, []);
});

test('1 人の記録が拒まれても残りを読む', async () => {
  const c = await setup({ 'rika/log/x': new NetError('denied') }).repo.loadClass('c');
  assert.equal(c.logs.b.entries.length, 1);
  assert.deepEqual(c.problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('記録の通信切れは取り置き、名簿や授業の通信切れは SourceError', async () => {
  for (const path of ['rika/log/x', 'rika/log/x/next']) {
    const c = await setup({ [path]: new NetError('offline') }).repo.loadClass('c');
    assert.equal(c.logs.a.entries.length, 1);
    assert.deepEqual(c.problems, ['通信できないため、前に読みこんだ記録を出しています']);
  }
  for (const path of ['members/c', 'lessons/c', 'records/c']) {
    await assert.rejects(setup({ [path]: new NetError('offline') }).repo.loadClass('c'),
      e => e instanceof SourceError && e.kind === 'offline');
  }
});

test('先生のつながり・組みこみ・対応の書きこみ先と端末の消去', async () => {
  const { repo, writes, chunks } = setup();
  const link = { from: 'a', to: 'b', kind: 'related' };
  const id = await repo.saveLink(link);
  await repo.removeLink(id, false);
  await repo.removeLink('base', true);
  await repo.setUnitOf('u', 'light');
  await repo.setUnitOf('u', null);
  assert.deepEqual(writes, [
    ['analytics/map/links/' + id, { ...link, by: 'teacher', updatedAt: 123 }],
    ['analytics/map/links/' + id], ['analytics/map/removed/base', true],
    ['analytics/map/unitOf/u', 'light'], ['analytics/map/unitOf/u']
  ]);
  await repo.clearLocal();
  assert.deepEqual(chunks, {});
});

test('IndexedDB が無い・開けないときは取り置かない', async () => {
  for (const indexedDB of [null, { open() { throw new Error(); } }]) {
    const cache = createCache({ indexedDB, config: CONFIG });
    await cache.putChunks('x', { old: text });
    assert.deepEqual(await cache.getChunks('x'), {});
    await cache.dropExcept([]);
    await cache.clear();
  }
});

test('取り置きは uid ごとに読み足し、指定した uid だけ残せる', async () => {
  const rows = new Map();
  const store = {
    get(uid) {
      const request = { result: rows.get(uid) };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    put(value, uid) { rows.set(uid, value); },
    delete(uid) { rows.delete(uid); },
    clear() { rows.clear(); },
    openKeyCursor() {
      const keys = rows.keys();
      const request = {};
      function next() {
        const item = keys.next();
        request.result = item.done ? null : { key: item.value, continue: next };
        request.onsuccess();
      }
      queueMicrotask(next);
      return request;
    }
  };
  const db = {
    transaction() {
      const tx = { objectStore: () => store };
      setImmediate(() => tx.oncomplete());
      return tx;
    }
  };
  const indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  const cache = createCache({ indexedDB, config: CONFIG });
  await cache.putChunks('a', { first: 'A' });
  await cache.putChunks('b', { first: 'B' });
  await cache.putChunks('a', { second: 'C' });
  await cache.dropExcept(['a']);
  assert.deepEqual(await cache.getChunks('a'), { first: 'A', second: 'C' });
  assert.deepEqual(await cache.getChunks('b'), {});
  await cache.clear();
  assert.deepEqual(await cache.getChunks('a'), {});
});
