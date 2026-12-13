import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache } from '../js/cache.js';
import { CONFIG } from '../js/config.js';

test('IndexedDB が無い・開けないときは取り置かない', async () => {
  for (const indexedDB of [null, { open() { throw new Error(); } }]) {
    const cache = createCache({ indexedDB, config: CONFIG });
    await cache.putChunks('x', { old: 'A' });
    assert.deepEqual(await cache.getChunks('x'), {});
    await cache.dropExcept([]);
    await assert.rejects(cache.clear());
  }
});

function setup(abort = false) {
  const stores = new Map([['chunks', new Map()]]);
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
      queueMicrotask(() => { if (version > 1) request.onupgradeneeded(); request.onsuccess(); });
      return request;
    }
  };
  return { cache: createCache({ indexedDB }), stores };
}

test('取り置きは uid ごとに読み足し、指定した uid だけ残せる', async () => {
  const { cache } = setup();
  await cache.putChunks('a', { first: 'A' });
  await cache.putChunks('b', { first: 'B' });
  await cache.putChunks('a', { second: 'C' });
  await cache.dropExcept(['a']);
  assert.deepEqual(await cache.getChunks('a'), { first: 'A', second: 'C' });
  assert.deepEqual(await cache.getChunks('b'), {});
  await cache.clear();
  assert.deepEqual(await cache.getChunks('a'), {});
});

test('同じ uid がほかの組にもあれば、最後の組から消えたときにだけ消す', async () => {
  const { cache, stores } = setup();
  for (const uid of ['x', 'y', 'z']) await cache.putChunks(uid, { old: uid });
  await cache.rememberClass('a', ['x', 'y']);
  await cache.rememberClass('b', ['y', 'z']);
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
  const before = cache.generation;
  const saving = cache.putChunks('x', { old: 'A' });
  const clearing = cache.clear();
  const fresh = cache.putChunks('x', { next: 'B' });
  await Promise.all([saving, clearing, fresh]);
  await cache.putChunks('x', { late: 'C' }, before);
  assert.deepEqual(await cache.getChunks('x'), { next: 'B' });
});

test('トランザクション中止は消去だけが失敗を伝える', async () => {
  const { cache } = setup(true);
  await cache.putChunks('x', { old: 'A' });
  assert.deepEqual(await cache.getChunks('x'), {});
  assert.deepEqual(await cache.rememberClass('a', ['x']), []);
  await assert.rejects(cache.clear());
});
