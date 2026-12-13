import { CONFIG } from './config.js';
import { UNITS, unitById, keyOfConceptId } from './map-data.js';
import { toOpps } from './log-logic.js';

export function gradeOfClassName(name) {
  const digit = String(name).normalize('NFKC').match(/\d/)?.[0];
  const grade = Number(digit);
  return UNITS.some(u => u.grade === grade) ? grade : null;
}

export function classesOfYear(index, year) {
  return Object.entries(index.classes)
    .filter(([, c]) => Number(c.year) === year)
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
}

function initialUnit(index, classId, classData, config) {
  const current = index.classUnit?.[classId];
  if (unitById(current)) return current;
  const counts = new Map();
  for (const log of Object.values(classData.logs ?? {})) {
    const { opps } = toOpps(log.entries ?? [], keyOfConceptId, config);
    for (const o of opps) {
      const [id] = o.conceptKey.split('/');
      if (unitById(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const grade = gradeOfClassName(index.classes[classId].name);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
    ?? UNITS.find(u => u.grade === grade)?.id ?? UNITS[0].id;
}

function emptyState() {
  return {
    status: 'loading', error: null, index: null, years: [], year: null, classId: null,
    unitId: null, classData: null, analysis: null, loadedAt: null, refreshing: false, notices: []
  };
}

export function createStore({ source, analyze, config = CONFIG, now, setInterval, clearInterval }) {
  const state = emptyState();
  const listeners = new Set();
  let timer, busy = false, pending, pendingUnit;

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function update(changes) {
    Object.assign(state, changes);
    for (const fn of listeners) {
      try {
        fn(state);
      } catch (e) {
        const type = [TypeError, RangeError, ReferenceError, SyntaxError, Error].find(t => e instanceof t);
        console.error(type?.name ?? typeof e);
      }
    }
  }

  function selectUnit(unitId) {
    if (!state.classData || !unitById(unitId)) return;
    if (busy) {
      pendingUnit = unitId;
      return;
    }
    const { index, classData } = state;
    update({ unitId, analysis: analyze({ index, classData, unitId, now: now(), config }) });
  }

  async function load(yearWanted, classWanted, refreshIndex, index = state.index) {
    if (busy) {
      if (!refreshIndex) pending = { yearWanted, classWanted };
      return;
    }
    busy = true;
    const ready = state.status === 'ready';
    let changes, next, readingIndex = refreshIndex;
    try {
      update(ready ? { refreshing: true } : { status: 'loading', error: null });
      if (refreshIndex) index = await source.loadIndex();
      readingIndex = false;
      const years = [...new Set(Object.values(index.classes).map(c => Number(c.year)))].sort((a, b) => b - a);
      const year = years.includes(yearWanted) ? yearWanted : years[0];
      const classes = classesOfYear(index, year);
      if (!classes.length) throw new Error('no-classes');
      const classId = classes.find(([id]) => id === classWanted)?.[0] ?? classes[0][0];
      const classData = await source.loadClass(classId);
      if (!pending) {
        const unitId = pendingUnit ?? (classId === state.classId ? state.unitId : initialUnit(index, classId, classData, config));
        const time = now();
        const analysis = analyze({ index, classData, unitId, now: time, config });
        changes = {
          status: 'ready', index, years, year, classId, unitId, classData, analysis,
          loadedAt: classData.loadedAt ?? time, notices: [], error: null
        };
      }
    } catch (e) {
      const kind = readingIndex && e.kind === 'denied' ? 'not-teacher' : e.kind;
      if (['signed-out', 'expired', 'not-teacher'].includes(kind)) {
        index = null;
        const status = kind === 'not-teacher' ? 'not-teacher' : 'signed-out';
        update({ ...emptyState(), status });
        try {
          await source.clearLocal?.();
        } catch {
          update({ notices: ['この端末に取り置いた記録を消せませんでした。ブラウザの設定から、このサイトのデータを消してください。'] });
        }
      } else if (e.kind === 'denied') {
        update({ ...emptyState(), status: 'error', error: 'このクラスの記録を読む許可がありません。' });
      } else if (e.message === 'no-classes') {
        pending = null;
        changes = { ...emptyState(), status: 'error', error: 'クラスがありません' };
      } else if (ready) {
        changes = { notices: ['読みこめなかったため、前の結果を出しています。'] };
        if (!pending && pendingUnit && ['offline', 'server'].includes(kind)) {
          try {
            changes.analysis = analyze({ index: state.index, classData: state.classData, unitId: pendingUnit, now: now(), config });
            changes.unitId = pendingUnit;
          } catch {
            // 再分析もできなければ、前の単元と分析をそのまま出す
          }
        }
      } else {
        changes = { status: 'error', error: 'データを読みこめませんでした。通信や授業ログのログインを確かめてください。' };
      }
    } finally {
      busy = false;
      if (pending && index) {
        next = pending;
        pending = null;
      } else {
        pending = pendingUnit = null;
        if (changes || state.refreshing) update({ ...changes, refreshing: false });
      }
    }
    if (next) return load(next.yearWanted, next.classWanted, false, index);
  }

  const refresh = () => load(state.year, state.classId, true);
  async function start() {
    if (timer != null) return;
    timer = setInterval(refresh, config.refreshMs);
    await refresh();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  return {
    state, subscribe, start, stop, refresh, selectUnit,
    selectYear: year => load(Number(year), null, false),
    selectClass: id => load(state.year, id, false)
  };
}
