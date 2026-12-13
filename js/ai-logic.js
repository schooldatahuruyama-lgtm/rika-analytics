// AI に渡す欄だけを取り出す。呼び名の表は送るデータの外に置く。
import { CONFIG } from './config.js';
import { conceptSummary, studentDetail } from './analysis.js';
import { conceptByKey, unitById } from './map-data.js';
import { PROBLEMS } from './problem-data.js';
import { linksOf, rikaUnitOfLesson } from './map-logic.js';
import { formatDate, groupTrace } from './view-logic.js';
import { routeHash } from './router.js';

const own = (obj, key) => obj != null && Object.hasOwn(obj, key) ? obj[key] : undefined;
const cut = (text, max) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;

export function maskText(text) {
  if (typeof text !== 'string' || !text) return '';
  // 照合用の文字だけ半角にし、伏せない部分は元の表記を残す。
  const plain = text.replace(/[！-～]/g, c => c.normalize('NFKC'));
  const pattern = /(?<![\w.+%-])[\w.+%-]+@[\w-]+(?:\.[\w-]+)+|s\d{2}[-‐‑−ー]\d{3}|\d(?:[\s‐‑−ー-]*\d){9,}/gi;
  let result = '', start = 0;
  for (const match of plain.matchAll(pattern)) {
    const value = match[0];
    result += text.slice(start, match.index);
    result += value.includes('@') ? '（メール）' : /^s/i.test(value) ? '（ID）' : '（番号）';
    start = match.index + value.length;
  }
  return result + text.slice(start);
}

function labelOf(n) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let name = '';
  while (n > 0) {
    n--;
    name = letters[n % letters.length] + name;
    n = Math.floor(n / letters.length);
  }
  return '生徒' + name;
}

export function studentLabels(sids, random = Math.random) {
  const ids = [...sids];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const pairs = ids.map((sid, i) => [sid, labelOf(i + 1)]);
  return { bySid: Object.fromEntries(pairs), byLabel: Object.fromEntries(pairs.map(([sid, label]) => [label, sid])) };
}

const day = date => /^\d{4}-\d\d-\d\d/.exec(date)?.[0] ?? '';
function material(ai) {
  const text = value => cut(maskText(value), ai.textMax);
  const unit = u => ({ title: text(u.title), grade: u.grade });
  const concept = c => ({ key: 'c:' + c.key, title: text(c.title) });
  const problem = (p, key) => ({ key: 'p:' + p.problemId, concept: 'c:' + key, text: text(p.text) });
  return { text, unit, concept, problem };
}

const weekData = (w, i) => ({ key: 'w:' + i, end: formatDate(w.end).replaceAll('/', '-') });

function lessonsOf(analysis, classData, text, index) {
  // 個人の依頼では、analyze で対応づけた単元を使う。
  const units = new Set(analysis.lessonUnits.filter(u => u.mapped === analysis.unitId).map(u => u.unitId));
  return Object.entries(classData.lessons ?? {})
    .filter(([, l]) => index ? rikaUnitOfLesson(l, index.units, index.cloudMap?.unitOf) === analysis.unitId : units.has(l.unitId))
    .map(([id, l]) => ({ id, date: day(l.date), title: text(l.title) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// 新しい授業から詰める。自己評価は分析と同じ範囲の値だけを使う。
function reflectionsOf(analysis, lessons, labels, ai, sid) {
  const numbers = new Map(lessons.map((l, i) => [l.id, i]));
  const rows = [];
  const ids = labels ? Object.values(labels.byLabel) : [sid];
  for (const id of ids) {
    const student = labels ? labels.bySid[id] : 'この生徒';
    for (const item of analysis.selfEval[id].lessons) {
      const lesson = numbers.get(item.lessonId);
      if (lesson !== undefined) rows.push({ student, lesson, item });
    }
  }
  rows.sort((a, b) => b.lesson - a.lesson);
  const students = new Set(), reflections = [];
  let truncated = false, remaining = ai.reflectionsMaxChars;
  for (const { student, lesson, item } of rows) {
    if (!students.has(student) && students.size >= ai.reflectionsMaxStudents) {
      truncated = true;
      continue;
    }
    if (!remaining) { truncated = true; break; }
    const { date, title } = lessons[lesson];
    const row = { key: 'r:' + student + ':' + lesson, lesson, level: item.level ?? null };
    if (labels) row.student = student;
    else Object.assign(row, { date, title });
    for (const field of ['learned', 'question', 'memo']) {
      const text = maskText(item[field]);
      row[field] = cut(text, Math.min(ai.textMax, remaining));
      remaining -= row[field].length;
      if (row[field] !== text) truncated = true;
    }
    students.add(student);
    reflections.push(row);
  }
  return { reflections, truncated };
}

// 配列の末尾が一番古い。質問では履歴も含めた大きさで確かめる。
function fitBody(data, ai) {
  const context = data.context ?? data;
  const rows = context.reflections;
  if (bytes(data) <= ai.maxBodyBytes) return true;
  if (!rows.length) return false;
  rows.pop();
  context.truncated = true;
  let size = bytes(data);
  while (size > ai.maxBodyBytes && rows.length) {
    size -= bytes(rows.pop()) + (rows.length ? 1 : 0);
  }
  return size <= ai.maxBodyBytes;
}

function finish(data, ai, measured) {
  if (!fitBody(data, ai) || (!measured && !data.reflections.length)) return null;
  const students = new Set(data.reflections.map(r => r.student ?? 'この生徒')).size;
  const chars = data.reflections.reduce((n, r) => n + r.learned.length + r.question.length + r.memo.length, 0);
  const info = { students, chars, truncated: !!data.truncated };
  return { data, info };
}

export function buildClassData({ analysis, classData, index, config = CONFIG, random }) {
  const { ai } = config;
  const a = analysis;
  const book = material(ai);
  if (!a.unit || !a.students.length) return null;
  const labels = studentLabels(a.students.map(s => s.sid), random);
  const lessons = lessonsOf(a, classData, book.text, index);
  const rates = new Map(a.weak.map(w => [w.key, w.understoodRate]));
  const concepts = a.concepts.map(c => ({
    ...book.concept(c), counts: a.distribution[c.key], understoodRate: rates.get(c.key) ?? null
  }));
  const problems = a.concepts.flatMap(c => a.problems[c.key].map(p => ({
    ...book.problem(p, c.key), n: p.n, rate: p.rate
  }))).sort((x, y) => x.rate - y.rate).slice(0, ai.problemsMax);
  const keys = new Set(a.concepts.flatMap(c => linksOf(a.links, c.key).prereq));
  const prereqs = [...keys].map(key => {
    const c = conceptByKey(key);
    return { ...book.concept(c), unitTitle: book.text(unitById(c.unitId)?.title), counts: conceptSummary(a, key).distribution };
  });
  const data = {
    unit: book.unit(a.unit), concepts, problems, prereqs,
    weeks: a.weeks.map((w, i) => ({ ...weekData(w, i), avg: w.avg })),
    lessons: lessons.map(({ date, title }, index) => ({ index, date, title })),
    ...reflectionsOf(a, lessons, labels, ai)
  };
  const request = finish(data, ai, a.overview.measured);
  return request && { ...request, labels };
}

export function buildStudentData({ analysis, classData, sid, config = CONFIG }) {
  const { ai } = config;
  const a = analysis;
  const book = material(ai);
  if (!a.unit || !own(a.cells, sid)) return null;
  const concepts = a.concepts.map(c => {
    const { stage, score, evidence } = a.cells[sid][c.key];
    const { count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, retained } = evidence;
    return { ...book.concept(c), stage, score, count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, retained };
  });
  const wrong = new Map();
  for (const p of studentDetail(a, classData, sid, undefined, config).answers) {
    if (!p.correct && own(a.cells[sid], p.conceptKey)) wrong.set(p.problemId, book.problem(p, p.conceptKey));
    if (wrong.size >= ai.wrongProblemsMax) break;
  }
  const trace = groupTrace(a.trace[sid], a.concepts).map(c => ({
    ...book.concept(c), unitTitle: book.text(c.unitTitle), stage: c.stage, targets: c.targets.map(book.text)
  }));
  const { avg, gap } = a.selfEval[sid];
  const data = {
    unit: book.unit(a.unit), concepts, wrongProblems: [...wrong.values()], trace,
    weeks: a.weeks.map((w, i) => ({ ...weekData(w, i), score: w.scores[sid] })),
    selfEval: { avg, gap }, ...reflectionsOf(a, lessonsOf(a, classData, book.text), null, ai, sid)
  };
  if (!data.truncated) delete data.truncated;
  return finish(data, ai, a.unitScores[sid].score !== null);
}

function answerText(answer) {
  if (typeof answer === 'string') {
    try { answer = JSON.parse(answer); } catch { return ''; }
  }
  const rows = own(answer, 'answer');
  if (!Array.isArray(rows)) return '';
  return rows.map(row => own(row, 'text')).filter(t => typeof t === 'string').join('\n');
}

export function buildAskData({ classRequest, question, history = [], numberOf }) {
  if (!classRequest) return null;
  const { ai } = CONFIG;
  const labels = new Map();
  for (const [sid, label] of Object.entries(classRequest.labels.bySid)) {
    const n = numberOf?.(sid);
    if (n != null) labels.set(String(n), label);
  }
  const hide = text => maskText(text).replace(/([0-9０-９]+)番/g,
    (_, n) => labels.get(n.normalize('NFKC')) ?? 'ある生徒');
  const prompt = cut(hide(question).trim(), ai.questionMax);
  if (!prompt) return null;
  const context = { ...classRequest.data, reflections: [...classRequest.data.reflections] };
  const turns = [...history].sort((a, b) => b.at - a.at).slice(0, ai.historyTurns).map(turn => ({
    question: cut(hide(turn.question), ai.questionMax),
    answer: cut(hide(answerText(turn.answer)), ai.textMax * 2)
  }));
  const data = { context, question: prompt, history: turns };
  return fitBody(data, ai) ? { data } : null;
}

export function evidenceKeys(data) {
  const keys = new Set();
  for (const rows of Object.values(data?.context ?? data ?? {})) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const key = own(row, 'key');
      if (typeof key === 'string' && /^[cprw]:/.test(key)) keys.add(key);
    }
  }
  return keys;
}

const fields = {
  class: ['findings', 'nextLesson', 'reviewQuestions', 'improvements'],
  student: ['findings', 'talk', 'tasks'],
  ask: ['answer']
};

export function cleanResult(kind, raw, data, config = CONFIG) {
  try {
    return readResult(kind, raw, data, config);
  } catch {
    return null;
  }
}

function readResult(kind, raw, data, config) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof kind !== 'string' || !Object.hasOwn(fields, kind)) return null;
  const { out } = config.ai;
  const keys = evidenceKeys(data);
  const textOf = (row, field) => {
    const value = own(row, field);
    return typeof value === 'string' ? cut(value.trim(), out.textMax) : '';
  };
  function cleanRow(field, row) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    if (field === 'reviewQuestions' || field === 'tasks') {
      const question = textOf(row, 'question'), answer = textOf(row, 'answer');
      if (!question || !answer) return null;
      const key = own(row, 'conceptKey');
      return { question, answer, conceptKey: keys.has(key) && key.startsWith('c:') ? key : '' };
    }
    const text = textOf(row, 'text');
    if (!text) return null;
    if (field === 'talk') return { text };
    const refs = own(row, 'evidence');
    const evidence = [];
    if (Array.isArray(refs)) {
      for (let i = 0; i < refs.length && evidence.length < out.evidenceMax; i++) {
        const key = own(refs, i);
        if (keys.has(key)) evidence.push(key);
      }
    }
    if (field === 'findings' || field === 'answer') {
      const kind = own(row, 'kind') === 'fact' && evidence.length ? 'fact' : 'guess';
      return { kind, text, evidence };
    }
    return { text, evidence };
  }

  const result = {};
  for (const field of fields[kind]) {
    const rows = own(raw, field);
    if (!Array.isArray(rows)) return null;
    result[field] = [];
    for (let i = 0; i < rows.length && result[field].length < out[field]; i++) {
      const item = cleanRow(field, own(rows, i));
      if (item) result[field].push(item);
    }
  }
  if (kind === 'student') {
    const text = textOf(own(raw, 'feedback'), 'text');
    if (!text) return null;
    result.feedback = { text };
  }
  return result;
}

export function toStored(result, labels, numberOf) {
  if (!labels) return result;
  function replace(value) {
    if (typeof value === 'string') {
      return value.replace(/生徒[A-Z]+/g, label => {
        const sid = own(labels.byLabel, label);
        const n = sid == null ? null : numberOf(sid);
        return n == null ? 'ある生徒' : n + '番';
      });
    }
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, replace(v)]));
    }
    return value;
  }
  return replace(result);
}

export function evidenceLink(key) {
  const [prefix, id, lesson] = key.split(':');
  if (prefix === 'r') return { type: 'reflection', label: id + 'の振り返り（授業' + (Number(lesson) + 1) + '）' };
  if (prefix === 'w') return { type: 'week', label: '第' + (Number(id) + 1) + '週' };
  const problem = prefix === 'p' ? own(PROBLEMS, id) : null;
  const c = conceptByKey(problem?.c ?? id);
  const link = prefix === 'p' ? { type: 'problem', label: '問題「' + (problem?.t || id) + '」' }
    : { type: 'concept', label: c?.title ?? id };
  if (c) link.route = routeHash('concept', c);
  return link;
}
