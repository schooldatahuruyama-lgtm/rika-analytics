import { CONFIG } from './config.js';

export function createCache({ indexedDB, config = CONFIG }) {
  const { dbName, version } = config.cache;
  const storeName = 'chunks';
  let opening;

  function open() {
    return new Promise(resolve => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = request.onblocked = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  // 取り置きが使えない場合もクラウドの読み取りを続ける
  async function run(mode, work) {
    if (!indexedDB) return;
    try {
      const db = await (opening ??= open());
      if (!db) return;
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        tx.onabort = () => reject(tx.error);
        const request = work(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request?.result);
      });
    } catch {
      return undefined;
    }
  }

  async function getChunks(uid) {
    return await run('readonly', store => store.get(uid)) ?? {};
  }

  // 同じトランザクションで読み足して、並行した更新を消さない
  function putChunks(uid, chunks) {
    return run('readwrite', store => {
      const request = store.get(uid);
      request.onsuccess = () => store.put({ ...request.result, ...chunks }, uid);
    });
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

  return { getChunks, putChunks, dropExcept, clear: () => run('readwrite', store => store.clear()) };
}
