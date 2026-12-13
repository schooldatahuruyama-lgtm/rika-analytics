import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from '../js/cache.js';
import { createRepo } from '../js/repo.js';
import { CONFIG } from '../js/config.js';

test('IndexedDB が無い・開けないときは取り置かない', async () => {
  for (const indexedDB of [null, { open() { throw new Error(); } }]) {
    const cache = createCache({ indexedDB, config: CONFIG });
    await cache.putChunks('x', { old: 'A' });
    assert.deepEqual(await cache.getChunks('x'), {});
    await cache.pruneClasses([]);
    await assert.rejects(cache.clear());
  }
});

function setup(abort = false) {
  const stores = new Map();
  const store = rows => ({
    get(uid) {
      const request = { result: rows.get(uid) };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    getAll() {
      const request = { result: [...rows.values()] };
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
  });
  const db = {
    objectStoreNames: { contains: name => stores.has(name) },
    createObjectStore(name) {
      assert.ok(!stores.has(name));
      stores.set(name, new Map());
      return store(stores.get(name));
    },
    transaction(names) {
      const tx = { objectStore(name) {
        assert.ok([names].flat().includes(name));
        return store(stores.get(name));
      } };
      setImmediate(() => abort ? tx.onabort() : tx.oncomplete());
      return tx;
    }
  };
  const indexedDB = {
    open(name, version) {
      const request = { result: db };
      queueMicrotask(() => { if (!stores.size) request.onupgradeneeded(); request.onsuccess(); });
      return request;
    }
  };
  return { cache: createCache({ indexedDB }), stores, indexedDB };
}

test('取り置きは uid ごとに読み足し、名簿に残る uid だけ残せる', async () => {
  const { cache } = setup();
  await cache.rememberClass('c', ['a', 'b']);
  await cache.putChunks('a', { first: 'A' });
  await cache.putChunks('b', { first: 'B' });
  await cache.putChunks('a', { second: 'C' });
  await cache.rememberClass('c', ['a']);
  assert.deepEqual(await cache.getChunks('a'), { first: 'A', second: 'C' });
  assert.deepEqual(await cache.getChunks('b'), {});
  await cache.clear();
  assert.deepEqual(await cache.getChunks('a'), {});
});

test('同じ uid がほかの組にもあれば、最後の組から消えたときにだけ消す', async () => {
  const { cache, stores } = setup();
  await cache.rememberClass('a', ['x', 'y']);
  await cache.rememberClass('b', ['y', 'z']);
  for (const uid of ['x', 'y', 'z']) await cache.putChunks(uid, { old: uid });
  assert.deepEqual(await cache.rememberClass('a', ['new']), ['x']);
  assert.deepEqual(await cache.getChunks('x'), {});
  assert.deepEqual(await cache.getChunks('y'), { old: 'y' });
  assert.deepEqual(await cache.rememberClass('b', ['z']), ['y']);
  assert.deepEqual(await cache.getChunks('y'), {});
  assert.deepEqual(await cache.getChunks('z'), { old: 'z' });
  await cache.clear();
  assert.equal(stores.get('classes').size, 0);
});

test('消去前の保存と遅れて届いた旧世代の保存は残らない', async () => {
  const { cache } = setup();
  await cache.rememberClass('a', ['x']);
  const before = await cache.generation();
  await Promise.all([cache.putChunks('x', { old: 'A' }, before), cache.clear()]);
  await cache.rememberClass('a', ['x']);
  await cache.putChunks('x', { next: 'B' });
  await cache.putChunks('x', { late: 'C' }, before);
  assert.deepEqual(await cache.getChunks('x'), { next: 'B' });
});

test('別タブの消去後に同じ uid が登録されても古い名簿と記録は戻らない', async () => {
  const { cache, indexedDB, stores } = setup();
  const other = createCache({ indexedDB });
  const before = await cache.generation();
  assert.equal(stores.get('meta').get('generation'), before);
  await other.clear();
  assert.equal(await cache.generation(), before + 1);
  await other.rememberClass('b', ['x']);
  await cache.rememberClass('a', ['x'], undefined, false, before);
  await cache.putChunks('x', { late: 'A' }, before);
  assert.deepEqual(await other.getChunks('x'), {});
  assert.equal(stores.get('classes').has('a'), false);
});

test('uid が x から y に変わった後に x の応答が届いても保存しない', async () => {
  const { cache, stores } = setup();
  const started = Promise.withResolvers(), late = Promise.withResolvers();
  let uid = 'x';
  const net = { async get(path) {
    if (path === 'members/c') return { s: 1 };
    if (path === 'students/s') return { uid };
    if (path === 'rika/log/x/a') { started.resolve(); return late.promise; }
    if (path === 'rika/log/y/a') return 'Y';
    return { a: true };
  } };
  const repo = createRepo({ cache, net, now: Date.now });
  const first = repo.loadClass('c');
  await started.promise;
  uid = 'y';
  await repo.loadClass('c');
  late.resolve('X');
  await first;
  assert.deepEqual(stores.get('classes').get('c'), ['y']);
  assert.deepEqual(await cache.getChunks('x'), {});
  assert.deepEqual(await cache.getChunks('y'), { a: 'Y' });
});

test('一部しか読めない名簿は追加だけ行う', async () => {
  const { cache } = setup();
  await cache.rememberClass('a', ['x']);
  await cache.rememberClass('a', ['y'], await cache.beginLoad('a'), true, await cache.generation());
  for (const uid of ['x', 'y']) {
    await cache.putChunks(uid, { old: uid });
    assert.deepEqual(await cache.getChunks(uid), { old: uid });
  }
});

test('トランザクション中止は消去だけが失敗を伝える', async () => {
  const { cache } = setup(true);
  await cache.putChunks('x', { old: 'A' });
  assert.deepEqual(await cache.getChunks('x'), {});
  assert.deepEqual(await cache.rememberClass('a', ['x']), []);
  await assert.rejects(cache.clear());
});

for (const separate of [false, true]) {
  test((separate ? '別タブ' : '同じタブ') + 'で古い生徒情報が遅れても新しい名簿と記録を残す', async () => {
    const { cache, stores, indexedDB } = setup();
    const started = Promise.withResolvers(), late = Promise.withResolvers();
    const net = { async get(path) {
      if (path === 'members/c') return { s: 1 };
      if (path === 'students/s') { started.resolve(); return late.promise; }
      if (path === 'rika/log/x/a') return 'X';
      if (path === 'rika/log/y/a') return 'Y';
      return { a: true };
    } };
    const first = createRepo({ cache, net, now: Date.now }).loadClass('c');
    await started.promise;
    const other = separate ? createCache({ indexedDB }) : cache;
    const fresh = { get: path => path === 'students/s' ? { uid: 'y' } : net.get(path) };
    await createRepo({ cache: other, net: fresh, now: Date.now }).loadClass('c');
    late.resolve({ uid: 'x' });
    await first;
    assert.deepEqual(stores.get('classes').get('c'), ['y']);
    assert.deepEqual(await cache.getChunks('x'), {});
    assert.deepEqual(await cache.getChunks('y'), { a: 'Y' });
  });
}

test('同じ uid が残っても前の開始番号の書きこみはしない', async () => {
  const { cache } = setup();
  const generation = await cache.generation();
  const seq = await cache.beginLoad('c');
  const next = await cache.beginLoad('c');
  assert.equal(next, seq + 1);
  await cache.rememberClass('c', ['y'], next);
  await cache.rememberClass('c', ['x'], seq);
  await cache.putChunks('y', { a: 'Y' }, generation, { classId: 'c', seq: next });
  await cache.putChunks('y', { a: 'X' }, generation, { classId: 'c', seq });
  assert.deepEqual(await cache.getChunks('y'), { a: 'Y' });
});

test('開始番号を渡した名簿も消去後には戻さない', async () => {
  const { cache, stores, indexedDB } = setup();
  const seq = await cache.beginLoad('c');
  await createCache({ indexedDB }).clear();
  await cache.rememberClass('c', ['x'], seq);
  assert.equal(stores.get('classes').has('c'), false);
});

test('一覧から消えた組の名簿と、残る組にいない生徒の取り置きを消す', async () => {
  const { cache, stores } = setup();
  await cache.rememberClass('a', ['x', 'y']);
  await cache.rememberClass('b', ['y']);
  for (const uid of ['x', 'y']) await cache.putChunks(uid, { old: uid });
  const net = { get: path => path === 'classes' ? { b: { year: 2026 } } : true };
  const repo = createRepo({ cache, net, auth: { uid: () => 'teacher' } });
  await repo.loadIndex();
  assert.equal(stores.get('classes').has('a'), false);
  assert.deepEqual(stores.get('classes').get('b'), ['y']);
  assert.deepEqual(await cache.getChunks('x'), {});
  assert.deepEqual(await cache.getChunks('y'), { old: 'y' });
});
