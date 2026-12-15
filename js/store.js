import { CONFIG } from './config.js';
import { UNITS, unitById, keyOfConceptId } from './map-data.js';
import { toOpps } from './log-logic.js';
import { unitLessons, resolveLesson } from './lesson-logic.js';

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
    unitId: null, lessonId: null, lessons: [], classData: null, analysis: null, loadedAt: null, refreshing: false, notices: []
  };
}

export function createStore({ source, analyze, config = CONFIG, now, setInterval, clearInterval }) {
  const state = emptyState();
  const listeners = new Set();
  let timer, active, pending, pendingUnit, pendingLesson, uid, localNotice;
  const clearFailure = 'この端末に取り置いた記録を消せませんでした。ブラウザの設定から、このサイトのデータを消してください。';
  const skipped = { indexOk: false, classOk: false };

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
    pendingLesson = undefined;
    if (active) {
      pendingUnit = unitId;
      return;
    }
    update(analyzed(state.index, state.classData, unitId));
  }

  function analyzed(index, classData, unitId, wanted, time = now()) {
    const lessons = unitLessons(classData, index, unitId);
    const lessonId = resolveLesson(lessons, wanted);
    return { unitId, lessonId, lessons, analysis: analyze({ index, classData, unitId, lessonId, now: time, config }) };
  }

  function selectLesson(lessonId) {
    if (!state.classData || (lessonId !== null && !state.lessons.some(l => l.id === lessonId))) return;
    if (active) {
      pendingLesson = { classId: state.classId, unitId: state.unitId, lessonId };
      return;
    }
    update(analyzed(state.index, state.classData, state.unitId, lessonId));
  }

  async function eraseLocal() {
    try {
      await source.clearLocal?.();
    } catch {
      return clearFailure;
    }
  }

  async function clearLocal() {
    const reading = active;
    // 一覧の通信中なら、この後に始まる組の読みこみでも保存しない
    if (reading) reading.saveLocal = false;
    const notice = source.demo ? '練習モードでは、端末に記録を取り置いていません。'
      : await eraseLocal() ?? 'この端末に取り置いた記録を消しました。';
    if (reading) reading.notice = notice;
    const notices = state.notices.filter(text => text !== localNotice);
    localNotice = notice;
    update({ notices: [...notices, notice] });
  }

  async function load(yearWanted, classWanted, refreshIndex, index = state.index, reading = { saveLocal: true }) {
    if (active) {
      if (!refreshIndex) pending = { yearWanted, classWanted };
      return skipped;
    }
    active = reading;
    const ready = state.status === 'ready';
    let changes, next, readingIndex = refreshIndex, classOk = false;
    try {
      update(ready ? { refreshing: true } : { status: 'loading', error: null });
      if (refreshIndex && reading.changed) {
        reading.notice = await eraseLocal();
        if (active !== reading) return skipped;
      }
      if (refreshIndex) {
        index = await source.loadIndex();
        reading.generation = index.generation;
      }
      if (active !== reading) return skipped;
      readingIndex = false;
      const years = [...new Set(Object.values(index.classes).map(c => Number(c.year)))].sort((a, b) => b - a);
      const year = years.includes(yearWanted) ? yearWanted : years[0];
      const classes = classesOfYear(index, year);
      if (!classes.length) throw new Error('no-classes');
      const classId = classes.find(([id]) => id === classWanted)?.[0] ?? classes[0][0];
      const classData = await source.loadClass(classId, {
        saveLocal: reading.saveLocal, generation: reading.generation
      });
      if (active !== reading) return skipped;
      if (!pending) {
        const unitId = pendingUnit ?? (classId === state.classId ? state.unitId : initialUnit(index, classId, classData, config));
        const time = now();
        const same = classId === state.classId && unitId === state.unitId;
        const wanted = pendingLesson?.classId === classId && pendingLesson?.unitId === unitId
          ? pendingLesson.lessonId : same ? state.lessonId : undefined;
        classOk = true;
        changes = {
          status: 'ready', index, years, year, classId, classData, ...analyzed(index, classData, unitId, wanted, time),
          loadedAt: classData.loadedAt ?? time, notices: [], error: null
        };
      }
    } catch (e) {
      if (active !== reading) return skipped;
      const kind = readingIndex && e.kind === 'denied' ? 'not-teacher' : e.kind;
      if (['signed-out', 'expired', 'not-teacher'].includes(kind)) {
        index = null;
        const status = kind === 'not-teacher' ? 'not-teacher' : 'signed-out';
        update({ ...emptyState(), status });
        if (!reading.changed) reading.notice = await eraseLocal();
      } else if (e.kind === 'denied') {
        update({ ...emptyState(), status: 'error', error: 'このクラスの記録を読む許可がありません。' });
      } else if (e.message === 'no-classes') {
        pending = null;
        changes = { ...emptyState(), status: 'error', error: 'クラスがありません' };
      } else if (ready) {
        changes = { notices: ['読みこめなかったため、前の結果を出しています。'] };
        if (!pending && (pendingUnit || pendingLesson) && ['offline', 'server'].includes(kind)) {
          try {
            Object.assign(changes, analyzed(state.index, state.classData, pendingUnit ?? state.unitId, pendingLesson?.lessonId));
          } catch {
            // 再分析もできなければ、前の単元と分析をそのまま出す
          }
        }
      } else {
        changes = { status: 'error', error: 'データを読みこめませんでした。通信や授業ログのログインを確かめてください。' };
      }
    } finally {
      // アカウントが変わった後は、古い通信の結果も保留中の選択も使わない
      if (active === reading) {
        active = null;
        if (pending && index) {
          next = pending;
          pending = null;
        } else {
          pending = pendingUnit = null;
          pendingLesson = undefined;
          if (reading.notice) {
            changes = { ...changes, notices: [...(changes?.notices ?? []), reading.notice] };
          }
          if (changes || state.refreshing) update({ ...changes, refreshing: false });
        }
      }
    }
    if (next) {
      const result = await load(next.yearWanted, next.classWanted, false, index, reading);
      classOk = result.classOk;
    }
    return { indexOk: !readingIndex, classOk };
  }

  function refresh() {
    const current = source.uid?.();
    const changed = uid !== undefined && current !== uid;
    uid = current;
    if (changed) {
      active = pending = pendingUnit = null;
      pendingLesson = undefined;
      update(emptyState());
    }
    return load(state.year, state.classId, true, state.index, { changed, saveLocal: true });
  }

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
    state, subscribe, start, stop, refresh, clearLocal, selectUnit, selectLesson,
    selectYear: year => load(Number(year), null, false),
    selectClass: id => load(state.year, id, false)
  };
}
