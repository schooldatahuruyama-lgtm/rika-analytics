import { DEMO } from './demo-data.js';
import { mapActions, readChunks, SourceError } from '../repo.js';

const dayInJapan = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

export function createDemoSource({ now }) {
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
    demo: true, uid: () => null, loadClass, async loadIndex() { return structuredClone(index); },
    ...mapActions(write, now),
    async clearLocal() { index.cloudMap = structuredClone(DEMO.index.cloudMap); }
  };
}
