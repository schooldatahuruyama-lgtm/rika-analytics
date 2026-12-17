import { CONFIG } from '../config.js';
import { DEMO } from './demo-data.js';
import { demoResult } from './demo-ai.js';
import { aiActions, mapActions, readChunks, SourceError } from '../repo.js';

const dayInJapan = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

function memory() {
  const root = Object.create(null);
  function parent(path) {
    const keys = path.split('/');
    const key = keys.pop();
    let node = root;
    for (const name of keys) node = node[name] ??= Object.create(null);
    return { node, key };
  }

  return {
    get(path, { shallow } = {}) {
      const { node, key } = parent(path);
      const value = node[key];
      return shallow && value ? Object.fromEntries(Object.keys(value).map(id => [id, true])) : value;
    },
    put(path, value) {
      const { node, key } = parent(path);
      node[key] = value;
    },
    remove(path) {
      const { node, key } = parent(path);
      delete node[key];
    }
  };
}

export function createDemoSource({ now, demoDelayMs = CONFIG.ai.demoDelayMs }) {
  const index = structuredClone(DEMO.index);

  function write(group, id, value) {
    const table = index.cloudMap[group];
    if (value === null) delete table[id];
    else Object.defineProperty(table, id, { value, writable: true, enumerable: true, configurable: true });
  }

  async function loadClass(classId) {
    if (!Object.hasOwn(DEMO.classes, classId)) throw new SourceError('server');
    const data = structuredClone(DEMO.classes[classId]);
    data.loadedAt = now();
    data.uidErrors = {};
    const offset = Date.parse(dayInJapan.format(data.loadedAt)) - Date.parse(DEMO.baseDate);
    const shift = date => new Date(Date.parse(date) + offset).toISOString();
    for (const lesson of Object.values(data.lessons)) lesson.date = shift(lesson.date).split('T')[0];
    for (const rows of Object.values(data.records)) {
      for (const record of Object.values(rows)) {
        if (record.updatedAt != null) record.updatedAt += offset;
      }
    }
    for (const [sid, texts] of Object.entries(data.logs)) {
      const log = readChunks(texts);
      for (const entry of log.entries) entry.at = shift(entry.at);
      data.logs[sid] = log;
    }
    return data;
  }

  return {
    activityExample(title) {
      if (title === '全反射') return '全反射が起きるときの光の道筋を図に描き、隣の人に説明してもらう。';
      if (title === '水と光') return '空気から水へ光が進むとき、法線を引いて入射角と屈折角を比べてもらう。';
    },
    demo: true, uid: () => null, loadClass, async loadIndex() { return structuredClone(index); },
    ...mapActions(write, now),
    ai: {
      configured: true,
      async request(kind, data) {
        if (demoDelayMs) await new Promise(resolve => setTimeout(resolve, demoDelayMs));
        return { result: demoResult(kind, data), model: '練習用の見本' };
      }
    },
    ...aiActions(memory()),
    async clearLocal() { index.cloudMap = structuredClone(DEMO.index.cloudMap); }
  };
}
