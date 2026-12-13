import { parseChunk, mergeEntries } from './log-logic.js';

export class SourceError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

const table = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const mapValues = (obj, fn) => Object.fromEntries(Object.entries(table(obj)).map(([k, v]) => [k, fn(v)]));
const pick = fields => value => Object.fromEntries(Object.entries(table(value)).filter(([k]) => fields.includes(k)));

export function readChunks(texts) {
  const chunks = texts.map(parseChunk);
  return {
    entries: mergeEntries(chunks.map(c => c.entries)),
    bad: chunks.reduce((n, c) => n + c.bad, 0)
  };
}

function asSource(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw new SourceError(e.kind ?? 'server');
    }
  };
}

// 練習モードでは write の行き先だけを変える
export function mapActions(write, now) {
  return {
    saveLink: asSource(async ({ from, to, kind }) => {
      const id = crypto.randomUUID();
      await write('links', id, { from, to, kind, by: 'teacher', updatedAt: now() });
      return id;
    }),
    removeLink: asSource((id, isBuiltin) => isBuiltin ? write('removed', id, true) : write('links', id, null)),
    setUnitOf: asSource((unitId, rikaUnitId) => write('unitOf', unitId, rikaUnitId))
  };
}

export function createRepo({ net, cache, auth, now }) {
  async function loadIndex() {
    const uid = auth.uid();
    if (!uid) throw new SourceError('signed-out');
    if (await net.get('teacherList/' + uid) !== true) throw new SourceError('not-teacher');

    const [classes, units, classUnit] = await Promise.all([
      net.get('classes'), net.get('units'), net.get('rika/classUnit')
    ]);
    let map = {}, mapWritable = true;
    try {
      map = table(await net.get('analytics/map'));
    } catch (e) {
      if (e.kind !== 'denied') throw e;
      mapWritable = false;
    }
    return {
      classes: mapValues(classes, pick(['year', 'name'])),
      units: mapValues(units, pick(['year', 'name', 'order'])),
      classUnit: table(classUnit),
      cloudMap: { links: table(map.links), removed: table(map.removed), unitOf: table(map.unitOf) },
      mapWritable
    };
  }

  async function readLog(uid, number) {
    const path = 'rika/log/' + uid;
    const cached = await cache.getChunks(uid);
    const added = Object.create(null);
    try {
      const names = Object.keys(table(await net.get(path, { shallow: true })));
      for (const name of names) {
        if (Object.hasOwn(cached, name)) continue;
        const text = await net.get(path + '/' + name);
        if (text !== null) added[name] = text;
      }
      const chunks = { ...cached, ...added };
      return { log: readChunks(names.filter(k => Object.hasOwn(chunks, k)).map(k => chunks[k])) };
    } catch (e) {
      if (e.kind === 'offline') {
        return {
          log: readChunks(Object.values({ ...cached, ...added })),
          problem: '通信できないため、前に読みこんだ記録を出しています'
        };
      }
      if (e.kind !== 'denied' && e.kind !== 'server') throw e;
      return { problem: `${number}番の理科クエストの記録を読みこめませんでした` };
    } finally {
      if (Object.keys(added).length) await cache.putChunks(uid, added);
    }
  }

  async function loadClass(classId) {
    const [roster, lessons, records] = await Promise.all([
      net.get('members/' + classId), net.get('lessons/' + classId), net.get('records/' + classId)
    ]);
    const members = table(roster);
    const students = await Promise.all(Object.keys(members).map(async sid => {
      const { uid } = table(await net.get('students/' + sid));
      return [sid, typeof uid === 'string' && uid ? uid : null];
    }));
    const results = await Promise.all(students.map(async ([sid, uid]) =>
      uid ? readLog(uid, members[sid]) : {}));
    const logs = [], problems = new Set();
    for (const [i, { log, problem }] of results.entries()) {
      if (log) logs.push([students[i][0], log]);
      if (problem) problems.add(problem);
    }
    const record = pick(['memo', 'learned', 'question', 'level', 'updatedAt']);
    return {
      classId, loadedAt: now(), members, uids: Object.fromEntries(students),
      lessons: mapValues(lessons, pick(['date', 'title', 'unitId'])),
      records: mapValues(records, rows => mapValues(rows, record)),
      logs: Object.fromEntries(logs), problems: [...problems]
    };
  }

  function write(group, id, value) {
    const path = 'analytics/map/' + group + '/' + id;
    return value === null ? net.remove(path) : net.put(path, value);
  }

  return {
    demo: false, loadIndex: asSource(loadIndex), loadClass: asSource(loadClass),
    ...mapActions(write, now), clearLocal: asSource(() => cache.clear())
  };
}
