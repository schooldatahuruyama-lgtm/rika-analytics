import { CONFIG } from './config.js';
import { parseChunk, mergeEntries, toOpps } from './log-logic.js';

export class SourceError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

const table = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const mapValues = (obj, fn) => Object.fromEntries(Object.entries(table(obj)).map(([k, v]) => [k, fn(v)]));
const pick = fields => value => Object.fromEntries(Object.entries(table(value)).filter(([k]) => fields.includes(k)));

function parseText(text) {
  return typeof text === 'string' ? parseChunk(text) : { entries: [], bad: 1 };
}

export function readChunks(texts) {
  return mergeChunks(texts.map(parseText));
}

function mergeChunks(chunks) {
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
      classes: Object.fromEntries(Object.entries(table(classes))
        .filter(([, c]) => Number.isFinite(table(c).year))
        .map(([id, { year, name }]) => [id, { year, name: typeof name === 'string' ? name : '（名前なし）' }])),
      units: mapValues(units, pick(['year', 'name', 'order'])),
      classUnit: table(classUnit),
      cloudMap: { links: table(map.links), removed: table(map.removed), unitOf: table(map.unitOf) },
      mapWritable
    };
  }

  async function readLog(uid, number, generation) {
    const path = 'rika/log/' + uid;
    const cached = await cache.getChunks(uid);
    const added = Object.create(null);
    const failure = `${number}番の理科クエストの記録を読みこめませんでした`;
    let names, offline = false, bad = 0;
    try {
      names = Object.keys(table(await net.get(path, { shallow: true })));
      for (const name of names) {
        if (Object.hasOwn(cached, name)) continue;
        const text = await net.get(path + '/' + name);
        if (typeof text === 'string') added[name] = text;
        else bad++;
      }
    } catch (e) {
      if (e.kind === 'denied' || e.kind === 'server') return { problem: failure };
      if (e.kind !== 'offline') throw e;
      offline = true;
      names ??= Object.keys(cached);
    } finally {
      if (generation != null && Object.keys(added).length) {
        await cache.putChunks(uid, added, generation);
      }
    }
    const chunks = [];
    let reused = false;
    for (const name of names) {
      if (Object.hasOwn(cached, name)) {
        const chunk = parseText(cached[name]);
        if (offline && !reused && toOpps(chunk.entries, id => id, CONFIG).opps.length) reused = true;
        chunks.push(chunk);
      } else if (Object.hasOwn(added, name)) {
        chunks.push(parseChunk(added[name]));
      }
    }
    const log = mergeChunks(chunks);
    log.bad += bad;
    if (!offline) return { log };
    return { log, problem: reused ? '通信できないため、前に読みこんだ記録を出しています' : failure };
  }

  async function loadClass(classId) {
    const generation = await cache.generation();
    const [roster, lessons, records] = await Promise.all([
      net.get('members/' + classId), net.get('lessons/' + classId), net.get('records/' + classId)
    ]);
    const members = table(roster);
    const students = await Promise.all(Object.keys(members).map(async sid => {
      try {
        const { uid } = table(await net.get('students/' + sid));
        return { sid, uid: typeof uid === 'string' && uid ? uid : null };
      } catch (e) {
        if (!['offline', 'denied', 'server'].includes(e.kind)) throw e;
        return { sid, error: e.kind };
      }
    }));
    const failed = students.filter(s => s.error);
    if (failed.length && failed.length === students.length) throw new SourceError(failed[0].error);
    const uidErrors = Object.fromEntries(failed.map(s => [s.sid, s.error]));
    const uids = Object.fromEntries(students.filter(s => !s.error).map(s => [s.sid, s.uid]));
    if (generation != null) {
      await cache.rememberClass(classId, Object.values(uids).filter(Boolean), generation, failed.length > 0);
    }
    const results = await Promise.all(students.map(async ({ sid, uid, error }) => {
      if (error) return { problem: `${members[sid]}番の生徒の情報を読みこめませんでした` };
      return uid ? readLog(uid, members[sid], generation) : {};
    }));
    const logs = [], problems = new Set();
    for (const [i, { log, problem }] of results.entries()) {
      if (log) logs.push([students[i].sid, log]);
      if (problem) problems.add(problem);
    }
    const record = pick(['memo', 'learned', 'question', 'level', 'updatedAt']);
    return {
      classId, loadedAt: now(), members, uids, uidErrors,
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
    ...mapActions(write, now),
    async clearLocal() {
      try {
        await cache.clear();
      } catch {
        throw new SourceError('local');
      }
    }
  };
}
