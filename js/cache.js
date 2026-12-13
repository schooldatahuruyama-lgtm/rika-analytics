import { CONFIG } from './config.js';

export function createCache({ indexedDB, config = CONFIG }) {
  const { dbName, version } = config.cache;
  const storeName = 'chunks';
  // 未公開のため旧版からの移行は不要。版 1 でまとめて作る。
  const stores = [storeName, 'classes', 'meta'];
  let opening;

  function open() {
    return new Promise(resolve => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of stores) {
          const store = db.createObjectStore(name);
          if (name === 'meta') store.put(0, 'generation');
        }
      };
      request.onerror = request.onblocked = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async function transact(mode, work, names = storeName) {
    const db = indexedDB && await (opening ??= open());
    if (!db) throw new Error('local');
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      tx.onabort = () => reject(tx.error ?? new Error('local'));
      const request = work(tx);
      tx.oncomplete = () => resolve(request?.result);
    });
  }

  // 取り置きが使えない場合もクラウドの読み取りを続ける
  async function run(...args) {
    try {
      return await transact(...args);
    } catch {
      return undefined;
    }
  }

  async function getChunks(uid) {
    return await run('readonly', tx => tx.objectStore(storeName).get(uid)) ?? {};
  }

  function generation() {
    return run('readonly', tx => tx.objectStore('meta').get('generation'), 'meta');
  }

  // 消去と競合しないよう、世代の確認と保存を同じ書きこみで行う
  function save(started, work) {
    return run('readwrite', tx => {
      const current = tx.objectStore('meta').get('generation');
      const removed = [];
      current.onsuccess = () => {
        if (started !== undefined && started !== current.result) return;
        work(tx.objectStore(storeName), tx.objectStore('classes'), removed);
      };
      return { result: removed };
    }, stores);
  }

  function putChunks(uid, chunks, started) {
    return save(started, (store, classes) => {
      const all = classes.getAll();
      all.onsuccess = () => {
        if (!all.result.some(uids => uids.includes(uid))) return;
        const request = store.get(uid);
        request.onsuccess = () => store.put({ ...request.result, ...chunks }, uid);
      };
    });
  }

  async function rememberClass(classId, uids, started, partial = false) {
    return await save(started, (chunks, classes, removed) => {
      const previous = classes.get(classId);
      previous.onsuccess = () => {
        const old = previous.result ?? [];
        classes.put([...new Set(partial ? [...old, ...uids] : uids)], classId);
        if (partial) return;
        const all = classes.getAll();
        all.onsuccess = () => {
          const keep = new Set(all.result.flat());
          for (const uid of old) {
            if (keep.has(uid)) continue;
            chunks.delete(uid);
            removed.push(uid);
          }
        };
      };
    }) ?? [];
  }

  function dropExcept(uids) {
    const keep = new Set(uids);
    return run('readwrite', tx => {
      const store = tx.objectStore(storeName);
      const request = store.openKeyCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (!keep.has(cursor.key)) store.delete(cursor.key);
        cursor.continue();
      };
    });
  }

  function clear() {
    return transact('readwrite', tx => {
      const meta = tx.objectStore('meta');
      const current = meta.get('generation');
      current.onsuccess = () => meta.put(current.result + 1, 'generation');
      tx.objectStore(storeName).clear();
      tx.objectStore('classes').clear();
    }, stores);
  }

  return { generation, getChunks, putChunks, rememberClass, dropExcept, clear };
}
