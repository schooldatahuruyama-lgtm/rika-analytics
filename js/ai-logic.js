// AI に渡す欄だけを取り出す。呼び名の表は送るデータの外に置く。
import { CONFIG } from './config.js';
import { conceptSummary, studentDetail } from './analysis.js';
import { conceptByKey, unitById } from './map-data.js';
import { PROBLEMS } from './problem-data.js';
import { linksOf, rikaUnitOfLesson } from './map-logic.js';
import { formatDate, groupTrace } from './view-logic.js';
import { routeHash } from './router.js';

const own = (obj, key) => obj != null && Object.hasOwn(obj, key) ? obj[key] : undefined;
function cut(text, max) {
  const part = text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
  // 呼び名や不正な呼び名の先頭だけが、別の生徒を指さないようにする。
  if (/^[A-Za-z0-9Ａ-Ｚａ-ｚ０-９]$/.test(text.charAt(max))) {
    return part.replace(/生徒[A-Za-z0-9Ａ-Ｚａ-ｚ０-９]*$/, '');
  }
  return part.endsWith('生') && text.startsWith('徒', max) ? part.slice(0, -1) : part;
}

const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;

// 元の文と位置をそろえるため、2コード単位のダッシュは空白で埋める。
const plainText = text => text.replace(/[！-～]/g, c => c.normalize('NFKC'))
  .replace(/[\p{Dash}ーｰ]/gu, c => '-'.padEnd(c.length));
const classNames = index => Object.values(index?.classes ?? {}).map(c => c?.name);

export function maskText(text, { names = [] } = {}) {
  return hideText(text, names);
}

function hideText(text, names, labels, stored = false) {
  if (typeof text !== 'string' || !text) return '';
  // 照合用の文字だけ半角にし、伏せない部分は元の表記を残す。
  const plain = plainText(text);
  const pattern = /(?<![\w.+%-])[\w.+%-]+@[\w-]+(?:\.[\w-]+)+|s\d{2}\s*-\s*\d{3}|\d(?:[\s-]*\d){9,}|(?:\d{1,3}|[a-z])\s*年\s*(?:\d{1,3}|[a-z])\s*組|[a-z]\s*組|\d{1,3}\s*組\s*\d{1,3}\s*番(?!目(?!線))|(?<!\d)(\d{1,3})\s*番(?!目(?!線))/gi;
  const spans = [];
  for (const match of plain.matchAll(pattern)) {
    const [value, number] = match;
    let replacement = '（番号）';
    if (number) replacement = '（番）';
    else if (value.includes('@')) replacement = '（メール）';
    else if (value.includes('組')) replacement = '（組）';
    else if (/^s/i.test(value)) replacement = '（ID）';
    spans.push({ start: match.index, end: match.index + value.length, replacement, number });
  }
  for (const match of plain.matchAll(/出席番号[\sはが:=]*(\d{1,3})(?!\d)/g)) {
    const end = match.index + match[0].length;
    spans.push({ start: end - match[1].length, end, replacement: '（番）' });
  }
  // 保存時に付けた番号は「目」の前でも残さない。全角の数字は照合用に半角になっている。
  if (stored) {
    for (const match of plain.matchAll(/(\d(?:\s*\d)*)\s*番/g)) {
      // 問題番号などがつながった古い履歴は、末尾から出席番号を推測しない。
      const digits = match[1];
      const end = match.index + match[0].length;
      spans.push({ start: match.index, end,
        replacement: '（番）', number: /^\d{1,3}$/.test(digits) ? digits : null });
    }
  }
  // 表示名が「組」などを含んでも、重なった範囲をまとめて伏せる。
  for (const name of names) {
    if (typeof name !== 'string' || !/^../su.test(name)) continue;
    const key = plainText(name);
    for (let i = plain.indexOf(key); i !== -1; i = plain.indexOf(key, i + key.length)) {
      spans.push({ start: i, end: i + key.length, replacement: '（組）' });
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  let result = '', offset = 0;
  for (let i = 0; i < spans.length; i++) {
    const { start, end, number, replacement } = spans[i];
    result += text.slice(offset, start);
    offset = end;
    while (spans[i + 1]?.start < offset) {
      i++;
      offset = Math.max(offset, spans[i].end);
    }
    // 表示名との重なりで末尾が変わる場合も、呼び名と英数字の連結を避ける。
    if (number && labels && offset === end && !/[a-z0-9]/i.test(plain.charAt(end))) {
      result += labels.get(String(Number(number))) ?? (stored ? '（番）' : 'ある生徒');
    } else {
      result += replacement;
    }
  }
  return result + text.slice(offset);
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
const knownConcept = c => !!conceptByKey(c.key);
const knownProblem = (p, key) => typeof p.problemId === 'string' && own(PROBLEMS, p.problemId)?.c === key;

function material(ai, names) {
  let truncated = false;
  function text(value) {
    const masked = maskText(value, { names });
    if (masked.length > ai.materialMax) truncated = true;
    return cut(masked, ai.materialMax);
  }
  function items(rows) {
    if (rows.length > ai.conceptsMax) truncated = true;
    return rows.slice(0, ai.conceptsMax);
  }
  const unit = u => ({ title: text(u.title), grade: u.grade });
  const concept = c => ({ key: 'c:' + c.key, title: text(c.title) });
  const problem = (p, key) => ({ key: 'p:' + p.problemId, concept: 'c:' + key, text: text(p.text) });
  return { text, unit, concept, problem, items, get truncated() { return truncated; } };
}

const weekData = (w, i) => ({ key: 'w:' + i, end: formatDate(w.end).replaceAll('/', '-') });

function lessonsOf(analysis, classData, book, ai, index) {
  // 個人の依頼では、analyze で対応づけた単元を使う。
  const units = new Set(analysis.lessonUnits.filter(u => u.mapped === analysis.unitId).map(u => u.unitId));
  const all = Object.entries(classData.lessons ?? {})
    .filter(([, l]) => index ? rikaUnitOfLesson(l, index.units, index.cloudMap?.unitOf) === analysis.unitId : units.has(l.unitId))
    .map(([id, l]) => ({ id, date: day(l.date), title: l.title }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // 古い授業を外しても、根拠には元の日付順の番号を使う。
  const start = Math.max(0, all.length - ai.lessonsMax);
  return all.slice(start).map((l, i) => ({ ...l, index: start + i, title: book.text(l.title) }));
}

// 新しい授業から詰める。自己評価は分析と同じ範囲の値だけを使う。
function reflectionsOf(analysis, lessons, labels, ai, names, sid) {
  const byId = new Map(lessons.map(l => [l.id, l]));
  const rows = [];
  const ids = labels ? Object.values(labels.byLabel) : [sid];
  for (const id of ids) {
    const student = labels ? labels.bySid[id] : 'この生徒';
    for (const item of analysis.selfEval[id].lessons) {
      const lesson = byId.get(item.lessonId)?.index;
      if (lesson !== undefined) rows.push({ student, lesson, item });
    }
  }
  rows.sort((a, b) => b.lesson - a.lesson);
  const students = new Set(), reflections = [];
  let truncated = lessons[0]?.index > 0, remaining = ai.reflectionsMaxChars;
  for (const { student, lesson, item } of rows) {
    if (!students.has(student) && students.size >= ai.reflectionsMaxStudents) {
      truncated = true;
      continue;
    }
    if (!remaining) { truncated = true; break; }
    const { date, title } = byId.get(item.lessonId);
    const row = { key: 'r:' + student + ':' + lesson, lesson, level: item.level ?? null };
    if (labels) row.student = student;
    else Object.assign(row, { date, title });
    for (const field of ['learned', 'question', 'memo']) {
      const text = maskText(item[field], { names });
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
  const limit = ai.maxBodyBytes - ai.tokenMax - ai.envelopeBytes;
  const context = data.context ?? data;
  const rows = context.reflections;
  if (bytes(data) <= limit) return true;
  for (const field of ['students', 'improvements']) {
    if (!data.memo?.[field]?.length) continue;
    delete data.memo[field];
    data.memo.truncated = true;
    if (bytes(data) <= limit) return true;
  }
  if (!rows.length) return false;
  rows.pop();
  context.truncated = true;
  let size = bytes(data);
  while (size > limit && rows.length) {
    size -= bytes(rows.pop()) + (rows.length ? 1 : 0);
  }
  return size <= limit;
}

function finish(data, ai, measured) {
  if (!fitBody(data, ai) || (!measured && !data.reflections.length)) return null;
  const students = new Set(data.reflections.map(r => r.student ?? 'この生徒')).size;
  const chars = data.reflections.reduce((n, r) => n + r.learned.length + r.question.length + r.memo.length, 0);
  const info = { students, chars, truncated: !!data.truncated };
  return { data, info };
}

export function buildClassData({ analysis, classData, index, config = CONFIG, random, plan }) {
  const { ai } = config;
  const a = analysis;
  const names = classNames(index);
  const book = material(ai, names);
  const items = book.items(a.concepts.filter(knownConcept));
  if (!a.unit || !a.students.length) return null;
  const labels = studentLabels(a.students.map(s => s.sid), random);
  const lessons = lessonsOf(a, classData, book, ai, index);
  const rates = new Map(a.weak.map(w => [w.key, w.understoodRate]));
  const concepts = items.map(c => ({
    ...book.concept(c), counts: a.distribution[c.key], understoodRate: rates.get(c.key) ?? null
  }));
  const problems = items.flatMap(c => a.problems[c.key].filter(p => knownProblem(p, c.key)).map(p => ({
    ...book.problem(p, c.key), n: p.n, rate: p.rate
  }))).sort((x, y) => x.rate - y.rate).slice(0, ai.problemsMax);
  const keys = new Set(items.flatMap(c => linksOf(a.links, c.key).prereq));
  const prereqs = book.items([...keys].map(conceptByKey).filter(Boolean)).map(c => {
    return { ...book.concept(c), unitTitle: book.text(unitById(c.unitId)?.title), counts: conceptSummary(a, c.key).distribution };
  });
  const data = {
    unit: book.unit(a.unit), concepts, problems, prereqs,
    weeks: a.weeks.map((w, i) => ({ ...weekData(w, i), avg: w.avg })),
    lessons: lessons.map(({ date, title, index }) => ({ index, date, title })),
    ...reflectionsOf(a, lessons, labels, ai, names)
  };
  if (book.truncated) data.truncated = true;
  const masked = maskText(withoutMarks(plan), { names }).trim();
  if (masked) data.plan = cut(masked, ai.planMax);
  if (masked.length > ai.planMax) data.truncated = true;
  const request = finish(data, ai, a.overview.measured);
  if (!request) return null;
  labels.sent = new Set(data.reflections.map(r => r.student));
  return { ...request, labels, names };
}

export function buildStudentData({ analysis, classData, sid, index, config = CONFIG }) {
  const { ai } = config;
  const a = analysis;
  const names = classNames(index);
  const book = material(ai, names);
  const items = book.items(a.concepts.filter(knownConcept));
  if (!a.unit || !own(a.cells, sid)) return null;
  const concepts = items.map(c => {
    const { stage, score, evidence } = a.cells[sid][c.key];
    const { count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, retained } = evidence;
    return { ...book.concept(c), stage, score, count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, retained };
  });
  const wrong = new Map();
  for (const p of studentDetail(a, classData, sid, undefined, config).answers) {
    if (!p.correct && conceptByKey(p.conceptKey) && own(a.cells[sid], p.conceptKey) && knownProblem(p, p.conceptKey)) {
      wrong.set(p.problemId, book.problem(p, p.conceptKey));
    }
    if (wrong.size >= ai.wrongProblemsMax) break;
  }
  const trace = book.items(groupTrace(a.trace[sid], items).filter(knownConcept)).map(c => ({
    ...book.concept(c), unitTitle: book.text(c.unitTitle), stage: c.stage, targets: c.targets.map(book.text)
  }));
  const lessons = lessonsOf(a, classData, book, ai);
  const { avg, gap } = a.selfEval[sid];
  const data = {
    unit: book.unit(a.unit), concepts, wrongProblems: [...wrong.values()], trace,
    weeks: a.weeks.map((w, i) => ({ ...weekData(w, i), score: w.scores[sid] })),
    selfEval: { avg, gap }, ...reflectionsOf(a, lessons, null, ai, names, sid)
  };
  if (book.truncated) data.truncated = true;
  if (!data.truncated) delete data.truncated;
  return finish(data, ai, a.unitScores[sid].score !== null);
}

function answerText(answer, hide, max) {
  if (typeof answer === 'string') {
    if (answer.length > CONFIG.ai.resultMaxChars) return '';
    try { answer = JSON.parse(answer); } catch { return ''; }
  }
  const rows = own(answer, 'answer');
  if (!Array.isArray(rows)) return '';
  const { out, scanRowsFactor, resultMaxChars } = CONFIG.ai;
  let joined = '', result = '';
  const limit = Math.min(rows.length, out.answer * scanRowsFactor);
  for (let i = 0; i < limit; i++) {
    const text = own(own(rows, i), 'text');
    if (typeof text !== 'string' || !text) continue;
    if (joined.length + text.length > resultMaxChars) break;
    joined += (joined ? '\n' : '') + text;
    // 改行をまたいだ番号もまとめて伏せてから、必要な長さを確かめる。
    result = hide(joined);
    if (result.length >= max) break;
  }
  return cut(result, max);
}

const studentKinds = ['lost', 'misconception', 'support'];

// 版2の文だけに使う。入力の括弧は取り除き、保存済みの文では正しい形だけを読む。
const [openMark, closeMark] = '⟦⟧';
const markChars = new RegExp('[' + openMark + closeMark + ']', 'g');
const memoMark = new RegExp(openMark + '(\\d{1,3})' + closeMark + '|' + markChars.source, 'g');
const withoutMarks = value => typeof value === 'string' ? value.replace(markChars, '') : '';

export function replaceMemoMarks(value, resolve) {
  return value.replace(memoMark, (mark, number) => number ? (resolve ? resolve(number) : mark) : '');
}

// 名簿・根拠・生徒の欄には触れず、文だけを読み替える。
export function mapMemoText(result, convert) {
  const words = (row, fields) => ({ ...row, ...Object.fromEntries(fields.map(key => [key, convert(row[key])])) });
  return { ...result, plan: convert(result.plan), summary: result.summary.map(convert),
    lesson: result.lesson.map(row => ({
      ...words(row, ['title', 'why', 'prep', 'ask', 'check']),
      steps: row.steps.map(step => words(step, ['teacher', 'students']))
    })),
    improvements: result.improvements.map(row => words(row, ['target', 'change', 'reason'])),
    students: result.students.map(row => words(row, ['seen', 'action']))
  };
}

// 保存した結果から質問に使う文だけを選び、しるしを今回の呼び名に戻す。
function memoData(memo, names, sent, labels, ai) {
  const hide = value => typeof value === 'string'
    ? maskText(replaceMemoMarks(value, n => labels.get(n) ?? '（番）'), { names }) : '';
  const { out } = ai;
  const text = value => cut(hide(value), out.textMax);
  const rows = (row, field) => {
    const items = own(row, field);
    return Array.isArray(items) ? items.slice(0, out[field]) : [];
  };
  const words = (row, fields) => Object.fromEntries(fields.map(key => [key, text(own(row, key))]));
  const data = {
    summary: rows(memo, 'summary').map(text),
    lesson: rows(memo, 'lesson').map(row => ({
      ...words(row, ['title', 'why', 'prep', 'ask', 'check']),
      steps: rows(row, 'steps').map(step => words(step, ['teacher', 'students']))
    })),
    improvements: rows(memo, 'improvements').map(row => words(row, ['target', 'change', 'reason'])),
    students: rows(memo, 'students').flatMap(row => {
      const student = sent.get(own(row, 'sid'));
      if (!student || !studentKinds.includes(own(row, 'kind'))) return [];
      return [{ student, ...words(row, ['seen', 'action']), kind: row.kind }];
    })
  };
  const plan = cut(hide(own(memo, 'plan')), ai.planMax);
  if (plan) data.plan = plan;
  return data;
}

export function buildAskData({ classRequest, question, history = [], numberOf, index, memo }) {
  if (!classRequest) return null;
  const { ai } = CONFIG;
  const names = index ? classNames(index) : classRequest.names ?? [];
  const context = { ...classRequest.data, reflections: [...classRequest.data.reflections] };
  const recent = [...history].sort((a, b) => b.at - a.at).slice(0, ai.historyTurns);
  // 質問の分で振り返りが減ったら、残った生徒だけで呼び名を付け直す。
  while (true) {
    const sent = new Set(context.reflections.map(r => r.student));
    const labels = new Map(), memoLabels = new Map(), sentBySid = new Map();
    for (const [sid, label] of Object.entries(classRequest.labels.bySid)) {
      if (!sent.has(label)) continue;
      sentBySid.set(sid, label);
      const n = numberOf?.(sid);
      if (n == null) continue;
      labels.set(String(n), label);
      if (own(memo?.roster, n) === sid) memoLabels.set(String(n), label);
    }
    const hide = text => hideText(text, names, labels, true);
    const prompt = cut(hideText(question, names, labels).trim(), ai.questionMax);
    if (!prompt) return null;
    const turns = recent.map(turn => ({
      question: cut(hide(turn.question), ai.questionMax),
      answer: answerText(turn.answer, hide, ai.historyAnswerMax)
    }));
    const data = { context, question: prompt, history: turns };
    if (own(memo, 'v') === ai.memoVersion) data.memo = memoData(memo, names, sentBySid, memoLabels, ai);
    const count = context.reflections.length;
    if (!fitBody(data, ai)) return null;
    if (count === context.reflections.length) return { data, labels: { ...classRequest.labels, sent } };
  }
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
  class: ['summary', 'lesson', 'improvements', 'students'],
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
  const { out, scanRowsFactor, scanTextFactor } = config.ai;
  const keys = evidenceKeys(data);
  const sent = new Set(kind === 'class' ? data?.reflections?.map(r => own(r, 'student')) : []);
  const used = new Set();
  function text(value) {
    if (typeof value !== 'string') return '';
    const part = cut(value, out.textMax * scanTextFactor);
    return cut((kind === 'class' ? withoutMarks(part) : part).trim(), out.textMax);
  }
  const textOf = (row, field) => text(own(row, field));
  function collect(rows, max, read) {
    const items = [];
    if (!Array.isArray(rows)) return items;
    const limit = Math.min(rows.length, max * scanRowsFactor);
    for (let i = 0; i < limit && items.length < max; i++) {
      const item = read(own(rows, i));
      if (item) items.push(item);
    }
    return items;
  }
  function evidenceOf(row, student) {
    return collect(own(row, 'evidence'), out.evidenceMax, key =>
      keys.has(key) && (!student || key.startsWith('r:' + student + ':')) ? key : null);
  }
  function cleanStep(row) {
    const teacher = textOf(row, 'teacher'), minutes = own(row, 'minutes');
    if (!teacher || Array.isArray(row)) return null;
    return { minutes: Number.isInteger(minutes) && minutes >= 0 && minutes <= out.minutesMax ? minutes : 0,
      teacher, students: textOf(row, 'students') };
  }
  function cleanRow(field, row) {
    if (field === 'summary') return text(row);
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    if (field === 'lesson') {
      const title = textOf(row, 'title');
      const steps = collect(own(row, 'steps'), out.steps, cleanStep);
      if (!title || !steps.length) return null;
      return { title, why: textOf(row, 'why'), prep: textOf(row, 'prep'), steps,
        ask: textOf(row, 'ask'), check: textOf(row, 'check'), evidence: evidenceOf(row) };
    }
    if (field === 'improvements') {
      const target = textOf(row, 'target'), change = textOf(row, 'change');
      if (!target || !change) return null;
      return { target, change, reason: textOf(row, 'reason'), evidence: evidenceOf(row) };
    }
    if (field === 'students') {
      const student = own(row, 'student'), kind = own(row, 'kind');
      if (typeof student !== 'string' || !student || !sent.has(student) || used.has(student) || !studentKinds.includes(kind)) return null;
      const seen = textOf(row, 'seen'), action = textOf(row, 'action');
      if (!seen && !action) return null;
      used.add(student);
      return { student, kind, seen, action, evidence: evidenceOf(row, student) };
    }
    if (field === 'tasks') {
      const question = textOf(row, 'question'), answer = textOf(row, 'answer');
      if (!question || !answer) return null;
      const key = own(row, 'conceptKey');
      return { question, answer, conceptKey: keys.has(key) && key.startsWith('c:') ? key : '' };
    }
    const message = textOf(row, 'text');
    if (!message) return null;
    if (field === 'talk') return { text: message };
    const evidence = evidenceOf(row);
    return { kind: own(row, 'kind') === 'fact' && evidence.length ? 'fact' : 'guess', text: message, evidence };
  }

  const result = {};
  for (const field of fields[kind]) {
    const rows = own(raw, field);
    if (!Array.isArray(rows)) return null;
    result[field] = collect(rows, out[field], row => cleanRow(field, row));
  }
  if (kind === 'student') {
    const text = textOf(own(raw, 'feedback'), 'text');
    result.feedback = { text };
  }
  if (!result.feedback?.text && fields[kind].every(field => !result[field].length)) return null;
  return result;
}

export function toStored(result, labels, numberOf) {
  if (!labels) return result;
  const memo = Array.isArray(result?.students);
  const sent = new Set(labels.sent);
  function numberLabel(label) {
    if (!/^生徒[A-Z]{1,2}$/.test(label) || !sent.has(label)) return null;
    const sid = own(labels.byLabel, label);
    const n = sid == null ? null : numberOf?.(sid);
    return n != null && /^\d{1,3}$/.test(n) ? n + '番' : null;
  }
  function storedKey(key) {
    if (!key.startsWith('r:')) return key;
    const match = /^r:(生徒[A-Z]{1,2}):(\d+)$/.exec(key);
    const label = match && numberLabel(match[1]);
    return label ? 'r:' + label + ':' + match[2] : null;
  }
  function replace(value, field) {
    if (typeof value === 'string') {
      return value.replace(/生徒[A-Za-zＡ-Ｚａ-ｚ][A-Za-z0-9Ａ-Ｚａ-ｚ０-９]*/g, (label, offset) => {
        const number = numberLabel(label);
        if (!number) return 'ある生徒';
        if (memo && field !== 'student') return openMark + number.slice(0, -1) + closeMark;
        return /[0-9０-９]/.test(value.charAt(offset - 1)) ? ' ' + number : number;
      });
    }
    if (field === 'evidence') return value.map(storedKey).filter(Boolean);
    if (field === 'students' && Array.isArray(value)) {
      return value.filter(row => numberLabel(row.student)).map(row => ({
        ...replace(row), sid: labels.byLabel[row.student]
      }));
    }
    if (Array.isArray(value)) return value.map(item => replace(item));
    if (value && typeof value === 'object') {
      const row = Object.fromEntries(Object.entries(value).map(([key, v]) => [key, replace(v, key)]));
      if (row.kind === 'fact' && !row.evidence?.length) row.kind = 'guess';
      return row;
    }
    return value;
  }
  const stored = replace(result);
  if (memo) {
    stored.roster = {};
    for (const label of sent) {
      const number = numberLabel(label);
      if (number) stored.roster[number.slice(0, -1)] = labels.byLabel[label];
    }
  }
  // 文字列だけを渡すのは保存用の質問。変換で長くなった呼び名は丸ごと外す。
  if (typeof stored !== 'string' || stored.length <= CONFIG.ai.questionMax) return stored;
  const max = CONFIG.ai.questionMax;
  for (const match of stored.matchAll(/ある生徒|[0-9０-９]{1,3}\s*番/g)) {
    if (match.index < max && match.index + match[0].length > max) return cut(stored, match.index);
  }
  return cut(stored, max);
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
