// 画面用の結果を 1 つ作る。DOM・通信・Date.now() は使わない（now は引数）。
import { CONFIG } from './config.js';
import { unitById, conceptsOfUnit, conceptByKey, keyOfConceptId } from './map-data.js';
import { PROBLEMS } from './problem-data.js';
import { LINKS } from './map-links.js';
import { mergeLinks, traceBack, rikaUnitOfLesson } from './map-logic.js';
import { toOpps } from './log-logic.js';
import { problemDifficulty, scoreConcept, scoreUnit, stageCounts } from './score-logic.js';
import { unitLessons } from './lesson-logic.js';

const DAY = 86400000;
const label = n => `${n}番`;
const isUnmeasured = r => r.stage === 'unmeasured';
const isUnderstood = r => ['understood', 'retained', 'applied'].includes(r.stage);
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

const own = (obj, key) => obj != null && Object.hasOwn(obj, key) ? obj[key] : undefined;
// __proto__ も生徒の ID として扱えるよう、先に名簿の鍵を作る
const studentTable = students => Object.fromEntries(students.map(s => [s.sid, undefined]));

// 出席番号の順の生徒
function listStudents(classData) {
  return Object.entries(classData.members ?? {})
    .map(([sid, number]) => ({ sid, number, label: label(number), usesRika: own(classData.uids, sid) != null }))
    .sort((a, b) => a.number - b.number);
}

// 生徒ごとに、出題を項目の鍵でまとめる（1 回だけ）。bad は読めなかった記録の数
function groupOpps(classData, students, config) {
  const bySid = Object.create(null);
  const grouped = Object.create(null);
  const bad = Object.create(null);
  for (const st of students) {
    const g = (grouped[st.sid] = Object.create(null));
    bySid[st.sid] = [];
    bad[st.sid] = 0;
    if (!st.usesRika) continue; // 理科クエストを使っていない生徒は、記録があっても使わない
    const log = own(classData.logs, st.sid);
    const r = toOpps(log?.entries ?? [], keyOfConceptId, config);
    bySid[st.sid] = r.opps;
    bad[st.sid] = (log?.bad ?? 0) + r.bad;
    for (const o of r.opps) (g[o.conceptKey] ||= []).push(o);
  }
  return { bySid, grouped, bad };
}

// 1 人の、指定した項目の結果（opps の無い項目は未測定）
function scoreStudent(grouped, keys, difficulty, now, config) {
  const out = {};
  for (const k of keys) out[k] = scoreConcept(grouped[k] ?? [], difficulty, now, config);
  return out;
}

// 単元の点（項目の結果から）
const unitScoreOf = (cells, config) => scoreUnit(Object.values(cells), config);

function buildOverview(students, grouped, keys, unitScores, now) {
  let n = 0, ok = 0, fn = 0, fok = 0;
  for (const st of students) {
    for (const k of keys) {
      for (const o of grouped[st.sid][k] ?? []) {
        if (o.at > now) continue;
        n++; if (o.value > 0) ok++;
        if (!o.retry) { fn++; if (o.value > 0) fok++; }
      }
    }
  }
  const pct = (a, b) => (b ? Math.round(a / b * 100) : null);
  const measured = students.filter(s => unitScores[s.sid].score !== null).length;
  return { rate: pct(ok, n), firstTryRate: pct(fok, fn), measured, total: students.length };
}

function buildWeak(concepts, cells, students, config) {
  const out = [];
  for (const c of concepts) {
    const rs = students.map(s => cells[s.sid][c.key]).filter(r => !isUnmeasured(r));
    if (rs.length < config.insight.weakMinMeasured) continue;
    const understoodRate = Math.round(rs.filter(isUnderstood).length / rs.length * 100);
    out.push({ key: c.key, title: c.title, understoodRate });
  }
  return out.sort((a, b) => a.understoodRate - b.understoodRate);
}

// 項目ごとの問題の正答率（低い順）
function buildProblems(concepts, students, grouped, difficulty) {
  const out = {};
  for (const c of concepts) {
    const ids = new Set();
    for (const st of students) for (const o of grouped[st.sid][c.key] ?? []) ids.add(o.problemId);
    out[c.key] = [...ids].filter(id => Object.hasOwn(difficulty, id))
      .map(id => ({ problemId: id, text: own(PROBLEMS, id)?.t ?? '', n: difficulty[id].n, rate: Math.round(difficulty[id].rate * 100), hard: difficulty[id].hard }))
      .sort((a, b) => a.rate - b.rate);
  }
  return out;
}

// 別の単元でも、採点済みの結果から選んだ項目だけを集計する
export function conceptSummary(analysis, key) {
  const { students, all, _work: { grouped, difficulty } } = analysis;
  const results = students.map(s => own(all[s.sid], key) ?? { stage: 'unmeasured' });
  const distribution = stageCounts(results);
  const byStage = Object.fromEntries(Object.keys(distribution).map(id => [id, []]));
  students.forEach(({ sid, label }, i) => byStage[results[i].stage].push({ sid, label }));
  const problems = analysis.problems[key] ?? buildProblems([{ key }], students, grouped, difficulty)[key];
  return { distribution, problems, byStage };
}

// 自己評価（その単元に結ばれた授業の level）
function buildSelfEval(classData, unit, students, unitScores, config, lessons) {
  if (!unit) return {};
  const { min, max } = config.selfEval;
  const validLevel = v => typeof v === 'number' && v >= min && v <= max;
  const gapPoints = config.insight.gapPoints;
  const out = studentTable(students);
  for (const st of students) {
    const items = [];
    for (const l of lessons) {
      const lessonId = l.id;
      const r = own(own(classData.records, lessonId), st.sid);
      if (!r) continue;
      items.push({ lessonId, date: l.date, title: l.title, level: validLevel(r.level) ? r.level : undefined,
        ...Object.fromEntries(['learned', 'question', 'memo'].map(key => [key, typeof r[key] === 'string' ? r[key] : undefined])) });
    }
    const levels = items.map(i => i.level).filter(validLevel);
    const avg = levels.length ? Math.round((mean(levels) - min) / (max - min) * 100) : null;
    const score = unitScores[st.sid].score;
    let gap = null;
    if (avg !== null && score !== null) {
      if (avg - score >= gapPoints) gap = 'over';
      else if (score - avg >= gapPoints) gap = 'under';
    }
    out[st.sid] = { avg, count: levels.length, gap, lessons: items };
  }
  return out;
}

// 手助けが要りそうな理由（無ければ空）
function supportReasons({ st, rs, unitScores, selfEval, history, lessonId, grouped, keys, beforeDifficulty, beforeAt, config }) {
  const ins = config.insight;
  const reasons = [];
  const none = rs.filter(r => r.stage === 'none').length;
  if (none >= ins.supportNoneConcepts) reasons.push(`未理解の項目が ${none} つあります`);
  const before = unitScoreOf(scoreStudent(grouped[st.sid], keys, beforeDifficulty, beforeAt, config), config).score;
  const cur = unitScores[st.sid].score;
  if (before !== null && cur !== null && before - cur >= ins.dropPoints) {
    reasons.push(`この ${Math.round(ins.dropDays / 7)} 週間で点が ${before - cur} 下がりました`);
  }
  const answerCount = reasons.length;
  const current = selfEval[st.sid]?.lessons.at(-1)?.level;
  const recent = (history[st.sid]?.lessons ?? []).filter(l => l.level !== undefined).slice(-ins.lowSelfEvalRun);
  const low = current !== undefined && current <= ins.lowSelfEvalLevel;
  if ((!lessonId || low) && recent.length === ins.lowSelfEvalRun && recent.every(l => l.level <= ins.lowSelfEvalLevel)) {
    reasons.push(`自己評価が ${ins.lowSelfEvalRun} 回続けて低くなっています`);
  } else if (lessonId && low) {
    reasons.push(`この授業の自己評価が ${current} です（${ins.lowSelfEvalLevel} 以下）`);
  }
  const hasSelf = reasons.length > answerCount;
  return { reasons, group: hasSelf ? (answerCount ? 'both' : 'self') : 'answers' };
}

// 手助けが要りそうな生徒と、未測定が多い生徒（support に入る生徒は unmeasuredMany に入れない）
function buildInsights({ students, concepts, cells, unitScores, selfEval, history, lessonId, grouped, keys, beforeDifficulty, beforeAt, config }) {
  const ins = config.insight;
  const support = [];
  const unmeasuredMany = [];
  for (const st of students) {
    const rs = Object.values(cells[st.sid]);
    const unm = rs.filter(isUnmeasured).length;
    const { reasons, group } = supportReasons({ st, rs, unitScores, selfEval, history, lessonId, grouped, keys, beforeDifficulty, beforeAt, config });
    if (reasons.length) support.push({ sid: st.sid, label: st.label, reasons, group });
    else if (concepts.length && (!st.usesRika || unm / rs.length >= ins.manyUnmeasuredRatio)) {
      unmeasuredMany.push({ sid: st.sid, label: st.label, measured: rs.length - unm, total: rs.length });
    }
  }
  return { support, unmeasuredMany };
}

// 未理解・部分理解の項目の前提をさかのぼる
function buildTrace(students, concepts, cells, all, links, maxDepth) {
  const out = studentTable(students);
  for (const st of students) {
    const t = (out[st.sid] = {});
    for (const c of concepts) {
      if (!['none', 'partial'].includes(cells[st.sid][c.key].stage)) continue;
      t[c.key] = traceBack(links, c.key, maxDepth)
        .map(x => ({ key: x.key, depth: x.depth, stage: own(all[st.sid], x.key)?.stage ?? 'unmeasured' }))
        .filter(x => ['none', 'partial', 'unmeasured'].includes(x.stage))
        .map(x => {
          const c2 = conceptByKey(x.key);
          return { key: x.key, title: c2.title, unitTitle: unitById(c2.unitId)?.title ?? '', depth: x.depth, stage: x.stage };
        });
    }
  }
  return out;
}

// その時刻の日曜 23:59:59.999（端末の時間帯）
function weekEnd(ts) {
  const d = new Date(ts);
  d.setDate(d.getDate() + (7 - d.getDay()) % 7);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

// 週ごとの移り変わり。過去の週はその時点までの解答で難易度を決める
function buildWeeks({ students, concepts, bySid, grouped, keys, difficulty, now, config }) {
  let first = Infinity;
  for (const st of students) for (const k of keys) for (const o of grouped[st.sid][k] ?? []) first = Math.min(first, o.at);
  if (!concepts.length || first > now) return [];
  const ends = [];
  const last = weekEnd(now);
  for (let e = weekEnd(first); e <= last; ) {
    ends.push(e);
    const d = new Date(e); d.setDate(d.getDate() + 7); e = d.getTime();
  }
  return ends.slice(-config.weeks.max).map(end => {
    const t = Math.min(end, now);
    const results = [];
    const scores = studentTable(students);
    const weeklyDifficulty = t === now ? difficulty : problemDifficulty(bySid, config, t);
    for (const st of students) {
      const cells = scoreStudent(grouped[st.sid], keys, weeklyDifficulty, t, config);
      results.push(...Object.values(cells));
      scores[st.sid] = unitScoreOf(cells, config).score;
    }
    const measured = Object.values(scores).filter(s => s !== null);
    return { end, avg: measured.length ? Math.round(mean(measured)) : null, counts: stageCounts(results), scores };
  });
}

// 割合・点はすべて 0〜100 の整数（%）。rate・firstTryRate・understoodRate・problems[].rate・avg も同じ。
// 日時は ms。unit が null（知らない単元）のときは項目・集計・selfEval が空になる。
export function analyze({ classData, index: indexIn, unitId, lessonId = null, now, config = CONFIG }) {
  const index = indexIn ?? {};
  const unitRaw = unitById(unitId);
  const unit = unitRaw ? { id: unitRaw.id, title: unitRaw.title, grade: unitRaw.grade, field: unitRaw.field, hasContent: unitRaw.hasContent } : null;
  const concepts = conceptsOfUnit(unitId).map(c => ({ key: c.key, title: c.title }));
  const keys = concepts.map(c => c.key);
  const students = listStudents(classData);
  const { bySid, grouped, bad } = groupOpps(classData, students, config);
  const difficulty = problemDifficulty(bySid, config, now);
  const beforeAt = now - config.insight.dropDays * DAY;
  const beforeDifficulty = problemDifficulty(bySid, config, beforeAt);
  const links = mergeLinks(LINKS, index.cloudMap);

  const cells = studentTable(students), all = studentTable(students), unitScores = studentTable(students);
  const unknown = new Set();
  for (const st of students) {
    cells[st.sid] = scoreStudent(grouped[st.sid], keys, difficulty, now, config);
    all[st.sid] = scoreStudent(grouped[st.sid], Object.keys(grouped[st.sid]), difficulty, now, config);
    unitScores[st.sid] = unitScoreOf(cells[st.sid], config);
    for (const k of Object.keys(grouped[st.sid])) if (k.startsWith('unknown/')) unknown.add(k);
  }

  const availableLessons = unitLessons(classData, index, unitId);
  const selected = availableLessons.find(l => l.id === lessonId);
  const selfEval = buildSelfEval(classData, unit, students, unitScores, config,
    lessonId === null ? availableLessons : availableLessons.filter(l => l.id === lessonId));
  const history = lessonId === null ? selfEval : buildSelfEval(classData, unit, students, unitScores, config,
    selected ? availableLessons.slice(0, availableLessons.indexOf(selected) + 1) : []);
  const distribution = {};
  for (const c of concepts) distribution[c.key] = stageCounts(students.map(s => cells[s.sid][c.key]));

  const lessons = new Map();
  for (const l of Object.values(classData.lessons ?? {})) {
    const { unitId } = l;
    if (unitId == null || lessons.has(unitId)) continue;
    const name = own(index.units, unitId)?.name ?? String(unitId);
    const mapped = rikaUnitOfLesson(l, index.units, index.cloudMap?.unitOf);
    lessons.set(unitId, { unitId, name, mapped });
  }
  const lessonUnits = [...lessons.values()];

  return {
    unitId, unit, lessonId, lesson: selected ?? null, lessons: availableLessons, concepts, students, cells, all, unitScores,
    _work: { grouped, difficulty },
    overview: buildOverview(students, grouped, keys, unitScores, now),
    distribution,
    weak: buildWeak(concepts, cells, students, config),
    problems: buildProblems(concepts, students, grouped, difficulty),
    selfEval,
    ...buildInsights({ students, concepts, cells, unitScores, selfEval, history, lessonId, grouped, keys, beforeDifficulty, beforeAt, config }),
    trace: buildTrace(students, concepts, cells, all, links, config.trace.maxDepth),
    links,
    weeks: buildWeeks({ students, concepts, bySid, grouped, keys, difficulty, now, config }),
    lessonUnits,
    unmappedLessonUnits: lessonUnits.filter(u => !u.mapped).map(({ unitId, name }) => ({ unitId, name })),
    unknownConcepts: [...unknown].sort(),
    badLogs: students.filter(s => bad[s.sid] > 0).map(s => ({ sid: s.sid, label: s.label, count: bad[s.sid] }))
  };
}

// 1 人の解答の一覧（新しい順、最大 300 件）
export function studentDetail(analysis, classData, sid, keyOf = keyOfConceptId, config = CONFIG) {
  if (!Object.hasOwn(classData.members ?? {}, sid) || own(classData.uids, sid) == null) return { answers: [] };
  const { opps } = toOpps(own(classData.logs, sid)?.entries ?? [], keyOf, config);
  const answers = opps.slice().reverse().slice(0, config.detail.maxAnswers).map(o => ({
    at: o.at,
    conceptKey: o.conceptKey,
    conceptTitle: conceptByKey(o.conceptKey)?.title ?? o.conceptKey,
    problemId: o.problemId,
    text: own(PROBLEMS, o.problemId)?.t ?? '',
    phase: o.phase,
    correct: o.value > 0
  }));
  return { answers };
}
