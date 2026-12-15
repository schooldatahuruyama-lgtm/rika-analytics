import { createAiClient } from './ai-client.js';
import { validKey } from './map-edit-logic.js';
import { unitById } from './map-data.js';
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

function failureKind(kinds) {
  return ['signed-out', 'expired', 'denied', 'offline'].find(kind => kinds.includes(kind)) ?? 'server';
}

async function required(requests) {
  const results = await Promise.allSettled(requests);
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) throw new SourceError(failureKind(failed.map(r => r.reason?.kind)));
  return results.map(r => r.value);
}

// 練習モードでは write の行き先だけを変える
export function mapActions(write, now) {
  function put(group, id, value) {
    if (!validKey(id)) throw new SourceError('server');
    return write(group, id, value);
  }

  return {
    saveLink: asSource(async ({ id, from, to, kind }) => {
      if (typeof id !== 'string' || !/^c-[a-z0-9]{1,60}$/.test(id)) throw new SourceError('server');
      await put('links', id, { from, to, kind, by: 'teacher', updatedAt: now() });
      return id;
    }),
    removeLink: asSource((id, isBuiltin) => isBuiltin ? put('removed', id, true) : put('links', id, null)),
    restoreLink: asSource(id => put('removed', id, null)),
    setUnitOf: asSource((unitId, rikaUnitId) => {
      if (rikaUnitId !== null && rikaUnitId !== '' && !unitById(rikaUnitId)) throw new SourceError('server');
      return put('unitOf', unitId, rikaUnitId || null);
    })
  };
}

const chatKey = id => typeof id === 'string' && /^q-[a-z0-9]{1,40}$/.test(id);
const modelName = model => typeof model === 'string' && /^.{0,100}$/s.test(model);
const shortText = (text, max) => typeof text === 'string' && text.length <= max;

function aiPath(scope, id, unitId) {
  if (!['class', 'student'].includes(scope) || !validKey(id) || !validKey(unitId)) throw new SourceError('server');
  return 'analytics/ai/' + scope + '/' + id + '/' + unitId;
}

function chatPath(classId, unitId) {
  if (!validKey(classId) || !validKey(unitId)) throw new SourceError('server');
  return 'analytics/ai/chat/' + classId + '/' + unitId;
}

// 既存規則の100文字以内のキーを使う。単元全体の保存先は変更しない。
export async function aiScopeKey(unitId, lessonId) {
  if (!validKey(unitId) || (lessonId != null && !validKey(lessonId))) throw new SourceError('server');
  if (lessonId == null) return unitId;
  const input = new TextEncoder().encode(JSON.stringify([unitId, lessonId]));
  const digest = await crypto.subtle.digest('SHA-256', input);
  return 'lesson-' + [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}

function readResult(text) {
  if (!shortText(text, CONFIG.ai.resultMaxChars)) return null;
  try {
    const result = JSON.parse(text);
    return table(result) === result ? result : null;
  } catch {
    return null;
  }
}

function resultText(result) {
  const text = JSON.stringify(result);
  if (table(result) !== result || !shortText(text, CONFIG.ai.resultMaxChars)) throw new SourceError('server');
  return text;
}

function validChat({ id, at, question, answer }) {
  return chatKey(id) && Number.isFinite(at) && shortText(question, CONFIG.ai.questionMax)
    && Array.isArray(answer?.answer) && answer.answer.every(row =>
      ['fact', 'guess'].includes(row?.kind) && typeof row.text === 'string'
      && Array.isArray(row.evidence) && row.evidence.every(key => typeof key === 'string'));
}

// 練習モードでは同じ形のデータをメモリだけに置く。
export function aiActions(net) {
  function validMemo(scope, result) {
    const { ai } = CONFIG;
    if (scope !== 'class' || result?.v !== ai.memoVersion) return true;
    const { out } = ai;
    const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
    const list = (rows, max, valid) => Array.isArray(rows) && rows.length <= max && rows.every(valid);
    const text = value => shortText(value, out.textMax);
    const words = (row, fields) => fields.every(key => text(row?.[key]));
    const evidence = row => list(row.evidence, out.evidenceMax, key => typeof key === 'string');
    const step = row => words(row, ['teacher', 'students']) && count(row.minutes, out.minutesMax);
    const lesson = row => words(row, ['title', 'why', 'prep', 'ask', 'check']) && evidence(row)
      && list(row.steps, out.steps, step) && row.steps.length > 0;
    const improvement = row => words(row, ['target', 'change', 'reason']) && evidence(row);

    // 対応表を保存する前の版2には、行の生徒IDもない。
    const { roster } = result;
    if (roster !== undefined && (table(roster) !== roster || !list(Object.entries(roster), ai.reflectionsMaxStudents,
      ([number, sid]) => /^\d{1,3}$/.test(number) && validKey(sid)))) return false;
    const student = row => words(row, ['student', 'seen', 'action']) && evidence(row)
      && ['lost', 'misconception', 'support'].includes(row.kind) && /^\d{1,3}番$/.test(row.student)
      && (roster === undefined ? row.sid === undefined : validKey(row.sid) && roster[row.student.slice(0, -1)] === row.sid);
    return count(result.people, ai.reflectionsMaxStudents) && shortText(result.plan, ai.planMax)
      && list(result.summary, out.summary, text) && list(result.lesson, out.lesson, lesson)
      && list(result.improvements, out.improvements, improvement) && list(result.students, out.students, student);
  }

  async function loadChat(classId, unitId, lessonId) {
    const rows = table(await net.get(chatPath(classId, await aiScopeKey(unitId, lessonId))));
    const entries = [];
    for (const [id, row] of Object.entries(rows)) {
      const { at, question, answer } = table(row);
      const entry = { id, at, question, answer: readResult(answer) };
      if (validChat(entry)) entries.push(entry);
    }
    return entries.sort((a, b) => b.at - a.at);
  }

  return {
    loadAi: asSource(async (scope, id, unitId, onInvalid, lessonId) => {
      const row = table(await net.get(aiPath(scope, id, await aiScopeKey(unitId, lessonId))));
      const result = readResult(row.result);
      if (!validMemo(scope, result)) {
        onInvalid?.();
        return null;
      }
      if (!result || !modelName(row.model) || !Number.isInteger(row.createdAt)
        || row.createdAt < 0 || row.createdAt > CONFIG.ai.maxDateMs) return null;
      return { createdAt: row.createdAt, model: row.model, result };
    }),
    saveAi: asSource(async (scope, id, unitId, { createdAt, model, result }, lessonId) => {
      const path = aiPath(scope, id, await aiScopeKey(unitId, lessonId));
      if (!Number.isFinite(createdAt) || !modelName(model) || !validMemo(scope, result)) throw new SourceError('server');
      return net.put(path, { createdAt, model, result: resultText(result) });
    }),
    loadChat: asSource(loadChat),
    savedLessonIds: asSource(async (classId, unitId, lessons) => {
      if (!validKey(classId)) throw new SourceError('server');
      const keys = table(await net.get('analytics/ai/class/' + classId, { shallow: true }));
      const ids = await Promise.all(lessons.map(async l => Object.hasOwn(keys, await aiScopeKey(unitId, l.id)) ? l.id : null));
      return ids.filter(id => id !== null);
    }),
    saveChat: asSource(async (classId, unitId, entry, lessonId) => {
      const path = chatPath(classId, await aiScopeKey(unitId, lessonId));
      if (!validChat(entry)) throw new SourceError('server');
      const { id, at, question, answer } = entry;
      await net.put(path + '/' + id, { at, question, answer: resultText(answer) });
      try {
        const rows = await loadChat(classId, unitId, lessonId);
        await Promise.allSettled(rows.slice(CONFIG.ai.chatKeep).map(row => net.remove(path + '/' + row.id)));
      } catch {
        // 質問は保存ずみ。古い質問は次の保存のときにも整理する。
      }
    })
  };
}

export function createRepo({ net, cache, auth, now, fetch }) {
  async function loadIndex() {
    const uid = auth.uid();
    if (!uid) throw new SourceError('signed-out');
    const generation = await cache.generation() ?? null;
    if (await net.get('teacherList/' + uid) !== true) throw new SourceError('not-teacher');

    const [classes, units, classUnit] = await required([
      net.get('classes'), net.get('units'), net.get('rika/classUnit')
    ]);
    let map = {}, mapWritable = true;
    try {
      map = table(await net.get('analytics/map'));
    } catch (e) {
      if (e.kind !== 'denied') throw e;
      mapWritable = false;
    }
    const index = {
      classes: Object.fromEntries(Object.entries(table(classes))
        .filter(([, c]) => Number.isFinite(table(c).year))
        .map(([id, { year, name }]) => [id, { year, name: typeof name === 'string' ? name : '（名前なし）' }])),
      units: mapValues(units, pick(['year', 'name', 'order'])),
      classUnit: table(classUnit),
      cloudMap: { links: table(map.links), removed: table(map.removed), unitOf: table(map.unitOf) },
      mapWritable
    };
    Object.defineProperty(index, 'generation', { value: generation });
    // table は配列や null を空にする。表示できない組も鍵があれば残す。
    if (generation != null && Object.keys(index.classes).length) {
      try {
        await cache.pruneClasses(Object.keys(classes), generation);
      } catch {
        // 取り置きを整理できなくても一覧は使える
      }
    }
    return index;
  }

  async function readLog(uid, number, generation, load) {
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
      if (load && Object.keys(added).length) {
        await cache.putChunks(uid, added, generation, load);
      }
    }
    const chunks = [];
    const cachedEntries = new Set();
    for (const name of names) {
      if (Object.hasOwn(cached, name)) {
        const chunk = parseText(cached[name]);
        if (offline) for (const entry of chunk.entries) cachedEntries.add(entry);
        chunks.push(chunk);
      } else if (Object.hasOwn(added, name)) {
        chunks.push(parseChunk(added[name]));
      }
    }
    const log = mergeChunks(chunks);
    log.bad += bad;
    if (!offline) return { log };
    const kept = log.entries.filter(entry => cachedEntries.has(entry));
    const reused = toOpps(kept, id => id, CONFIG).opps.length > 0;
    return reused ? { log, reused } : { log, problem: failure };
  }

  async function loadClass(classId, { saveLocal = true, generation: started } = {}) {
    const [generation, seq] = await Promise.all([
      started === undefined ? cache.generation() : started, cache.beginLoad(classId, started)
    ]);
    const load = saveLocal && generation != null && seq != null ? { classId, seq } : null;
    const [roster, lessons, records] = await required([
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
    if (failed.length && failed.length === students.length) throw new SourceError(failureKind(failed.map(s => s.error)));
    const uidErrors = Object.fromEntries(failed.map(s => [s.sid, s.error]));
    const uids = Object.fromEntries(students.filter(s => !s.error).map(s => [s.sid, s.uid]));
    if (load) {
      await cache.rememberClass(classId, Object.values(uids).filter(Boolean), seq, failed.length > 0, generation);
    }
    const results = await Promise.all(students.map(async ({ sid, uid, error }) => {
      if (error) return { problem: `${members[sid]}番の生徒の情報を読みこめませんでした` };
      return uid ? readLog(uid, members[sid], generation, load) : {};
    }));
    const logs = [], problems = new Set(), reusedNumbers = [];
    let notice;
    for (const [i, { log, problem, reused }] of results.entries()) {
      if (log) logs.push([students[i].sid, log]);
      if (problem) problems.add(problem);
      if (reused) reusedNumbers.push(members[students[i].sid]);
    }
    if (reusedNumbers.length) {
      const numbers = reusedNumbers.sort((a, b) => a - b).map(n => n + '番').join('・');
      notice = numbers + ': 通信できないため、前に読みこんだ記録を出しています（いつの記録かは分かりません）';
    }
    const record = pick(['memo', 'learned', 'question', 'level', 'updatedAt']);
    return {
      classId, loadedAt: now(), members, uids, uidErrors,
      lessons: mapValues(lessons, pick(['date', 'title', 'unitId'])),
      records: mapValues(records, rows => mapValues(rows, record)),
      logs: Object.fromEntries(logs), problems: notice ? [notice, ...problems] : [...problems]
    };
  }

  function write(group, id, value) {
    const path = 'analytics/map/' + group + '/' + id;
    return value === null ? net.remove(path) : net.put(path, value);
  }

  return {
    demo: false, uid: () => auth.uid(), loadIndex: asSource(loadIndex), loadClass: asSource(loadClass),
    ...mapActions(write, now),
    ai: createAiClient({ fetch, auth }), ...aiActions(net),
    async clearLocal() {
      try {
        await cache.clear();
      } catch {
        throw new SourceError('local');
      }
    }
  };
}
