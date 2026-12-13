import { CONFIG } from './config.js';

export function createCache({ indexedDB, config = CONFIG }) {
  const { dbName, version } = config.cache;
  const storeName = 'chunks';
  const stores = [storeName, 'classes'];
  let opening;
  let generation = 0;

  function open() {
    return new Promise(resolve => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of stores) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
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

  async function transact(mode, work, names = storeName, started = generation) {
    const db = indexedDB && await (opening ??= open());
    if (!db) throw new Error('local');
    // 開くのを待つ間に消去された保存は捨てる。開始済みの書きこみは同じ store の消去より先に終わる
    if (started != null && started !== generation) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      tx.onabort = () => reject(tx.error ?? new Error('local'));
      const request = work(tx.objectStore(storeName), tx);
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
    return await run('readonly', store => store.get(uid)) ?? {};
  }

  // 同じトランザクションで読み足して、並行した更新を消さない
  function putChunks(uid, chunks, started = generation) {
    return run('readwrite', store => {
      const request = store.get(uid);
      request.onsuccess = () => store.put({ ...request.result, ...chunks }, uid);
    }, storeName, started);
  }

  async function rememberClass(classId, uids, started = generation) {
    return await run('readwrite', (chunks, tx) => {
      const classes = tx.objectStore('classes');
      const previous = classes.get(classId);
      classes.put([...new Set(uids)], classId);
      const all = classes.getAll();
      const removed = [];
      all.onsuccess = () => {
        const keep = new Set(all.result.flat());
        for (const uid of previous.result ?? []) {
          if (keep.has(uid)) continue;
          chunks.delete(uid);
          removed.push(uid);
        }
      };
      return { result: removed };
    }, stores, started) ?? [];
  }

  function dropExcept(uids) {
    const keep = new Set(uids);
    return run('readwrite', store => {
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
    generation++;
    return transact('readwrite', (chunks, tx) => {
      chunks.clear();
      tx.objectStore('classes').clear();
    }, stores, null);
  }

  return { get generation() { return generation; }, getChunks, putChunks, rememberClass, dropExcept, clear };
}
