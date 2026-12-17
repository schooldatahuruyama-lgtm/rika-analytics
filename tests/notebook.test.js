import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSource } from '../js/demo/demo-source.js';
import { analyze } from '../js/analysis.js';
import { createNotebook } from '../js/notebook.js';
import { lessonSummary, supportGroups } from '../js/lesson-logic.js';
import { parseRoute, routeHash } from '../js/router.js';
import { buildPrompt, notebookSnapshot, reviewCard } from '../js/views/notebook.js';
import * as home from '../js/views/home.js';
import * as students from '../js/views/students.js';
import { setupDom } from './helpers/dom.js';

const now = Date.parse('2026-12-17T11:00:00+09:00');
const scope = { year: 2026, classId: 'class1', unitId: 'light', lessonId: 'lesson5' };
function memory() {
  const rows = new Map();
  return { rows, getItem: key => rows.get(key), setItem: (key, value) => rows.set(key, value),
    removeItem: key => rows.delete(key) };
}
async function context() {
  const source = createDemoSource({ now: () => now, demoDelayMs: 0 });
  const state = { ...scope, index: await source.loadIndex(), classData: await source.loadClass(scope.classId) };
  state.analysis = analyze({ ...state, now });
  const storage = memory();
  return { source, state, store: { state }, storage, notebook: createNotebook(source, () => storage),
    route: { name: 'home', params: {} } };
}
const find = (root, key) => root.querySelectorAll('[data-focus-key]').find(n => n.dataset.focusKey === 'note:' + key);

test('問いと記録は先生・年度・クラス・単元・授業ごとに区別し、古い画面からは更新できない', () => {
  const storage = memory();
  let uid = 'teacher1';
  const open = () => createNotebook({ uid: () => uid }, () => storage);
  const record = open().forLesson(scope);
  record.update({ draft: '書きかけ', saved: '問い', outcome: '一部実施', review: '図を描いた', next: 'もう一度扱う' });
  const notebook = open();
  const loaded = notebook.forLesson(scope);
  assert.deepEqual(loaded.entry, record.entry);
  for (const other of [{ year: 2025 }, { classId: 'class2' }, { unitId: 'water' }, { lessonId: 'lesson4' }]) {
    assert.equal(notebook.forLesson({ ...scope, ...other }).entry.draft, '');
  }
  assert.equal(notebook.forLesson(scope, null), null);
  uid = null;
  assert.equal(notebook.forLesson(scope), null);
  assert.equal(loaded.update({ draft: '書き換え' }), false);
  uid = 'teacher2';
  const second = notebook.forLesson(scope);
  assert.equal(second.entry.saved, '');
  second.update({ saved: '別の問い' });
  notebook.clear();
  assert.equal(second.update({ draft: '古い画面' }), false);
  assert.equal(storage.rows.size, 0);
  assert.equal(open().forLesson(scope).entry.saved, '');
});

test('端末保存が禁止・容量不足でも、同じページ内では入力を保つ', () => {
  for (const getStorage of [() => { throw new Error(); }, () => ({ ...memory(), setItem() { throw new Error(); } })]) {
    const notebook = createNotebook({ demo: true }, getStorage);
    const record = notebook.forLesson(scope);
    assert.ok(record.update({ draft: '実験の前に', outcome: '不明', next: 123 }));
    assert.equal(record.persistent, false);
    assert.equal(notebook.forLesson(scope).entry.draft, '実験の前に');
    assert.equal(record.entry.outcome, '');
    assert.equal(record.entry.next, '');
  }
});

test('未記入の自己評価は平均の分母から外し、記述のない生徒と区別する', () => {
  const students = ['a', 'b', 'c'].map(sid => ({ sid }));
  const selfEval = { a: { lessons: [{ level: 2, question: '  ' }] },
    b: { lessons: [{ level: null, question: 'どのように進む？' }] }, c: { lessons: [] } };
  const summary = lessonSummary({ students, selfEval });
  assert.deepEqual(summary.submitted, new Set(['a', 'b']));
  assert.deepEqual(summary.questions.map(q => q.sid), ['b']);
  assert.equal(summary.rated, 1);
  assert.equal(summary.average, '2.0');
  assert.equal(lessonSummary({ students: [], selfEval }).average, '—');
});

test('声かけ候補の内訳から、重複なしで該当生徒だけを開ける', async () => {
  const root = setupDom(), ctx = await context();
  const { support } = ctx.state.analysis;
  home.render(root, ctx);
  const links = root.querySelectorAll('.support-legend a');
  const counts = { self: 3, both: 3, answers: 7 };
  const seen = new Set();
  assert.equal(links.length, supportGroups.length);
  for (const link of links) {
    const route = parseRoute(link.hash);
    const { filter } = route.params;
    assert.equal(route.name, 'students');
    assert.equal(routeHash(route.name, route.params), link.hash);
    students.render(root, { ...ctx, route });
    const cards = root.querySelectorAll('.student-card');
    assert.equal(cards.length, counts[filter]);
    for (const card of cards) {
      const { sid } = parseRoute(card.querySelector('a').hash).params;
      assert.equal(support.find(s => s.sid === sid).group, filter);
      assert.ok(!seen.has(sid));
      seen.add(sid);
    }
  }
  assert.equal(seen.size, support.length);
  assert.equal(parseRoute('#/students/unknown').name, 'home');
});

test('発問のAI相談は対象の疑問と集計に限り、学んだこと・メモ・履歴・識別情報を含めない', async () => {
  const { state } = await context();
  const a = state.analysis, sid = a.students[0].sid;
  const row = a.selfEval[sid].lessons[0];
  row.memo = '先生の非公開メモ';
  const { data } = buildPrompt(state, sid, '1年1組 3番 光は曲がる？');
  assert.deepEqual(data.history, []);
  assert.equal(data.context.reflections.length, 1);
  const [only] = data.context.reflections;
  assert.equal(only.question, row.question);
  assert.equal(only.learned, '');
  assert.equal(only.memo, '');
  assert.match(data.question, /光は曲がる/);
  assert.doesNotMatch(JSON.stringify(data), /1年1組|3番|先生の非公開メモ|s99-001|スクリーンに上下/);
  assert.equal(buildPrompt(state, 'unknown', ''), null);
  assert.equal(buildPrompt({ ...state, analysis: { ...a, lesson: null } }, sid, ''), null);
  row.question = '   ';
  assert.equal(buildPrompt(state, sid, ''), null);
});

test('授業の下書きと保存済みの問いは別に保ち、AI相談を取り消すと送信しない', async () => {
  const root = setupDom(), ctx = await context();
  let calls = 0;
  ctx.source.ai.request = async () => { calls++; };
  ctx.confirmSend = async () => false;
  home.render(root, ctx);
  root.querySelector('.compose').events.click();
  const draft = find(root, 'draft');
  assert.equal(find(root, 'save').disabled, true);
  draft.value = '像ができる位置は？';
  draft.events.input();
  find(root, 'save').events.click();
  draft.value = '焦点はどこ？';
  draft.events.input();
  await find(root, 'ask').events.click();
  assert.equal(calls, 0);
  home.render(root, { ...ctx, restore: notebookSnapshot(root) });
  assert.equal(find(root, 'draft').value, '焦点はどこ？');
  assert.equal(root.querySelector('.saved-text').textContent, '像ができる位置は？');
  assert.doesNotMatch([...ctx.storage.rows.values()].join(), /s99-|物を近づける/);
  ctx.confirmSend = async () => { root.replaceChildren(); return true; };
  home.render(root, ctx);
  root.querySelector('.compose').events.click();
  await find(root, 'ask').events.click();
  assert.equal(calls, 0);
});

test('前回の手立ては直前の授業の保存済みの問いを優先し、授業順が変わったら記録を転用しない', async () => {
  const root = setupDom(), ctx = await context();
  ctx.notebook.forLesson(scope, 'lesson4').update({ saved: '何が反射する？', draft: '編集中の問い' });
  root.append(reviewCard(ctx));
  assert.match(root.textContent, /何が反射する/);
  assert.doesNotMatch(root.textContent, /編集中/);
  find(root, 'outcome0').events.click();
  find(root, 'next1').events.click();
  const field = find(root, 'review');
  field.value = '作図した';
  field.events.input();
  const { entry } = ctx.notebook.forLesson(scope);
  assert.equal(entry.previousId, 'lesson4');
  assert.equal(entry.outcome, '実施した');
  assert.equal(entry.next, '次に進む');
  ctx.state.analysis.lessons = ctx.state.analysis.lessons.filter(l => l.id !== 'lesson4');
  root.replaceChildren(reviewCard(ctx));
  assert.match(root.textContent, /前回の授業が変更/);
  assert.match(root.textContent, /作図した/);
  assert.equal(find(root, 'review'), undefined);
});

test('自動更新をまたいだAIの返答は新しい入力欄に反映し、原文へのリンクは端末に保存しない', async () => {
  const root = setupDom(), ctx = await context();
  let agree;
  ctx.confirmSend = () => new Promise(resolve => { agree = resolve; });
  home.render(root, ctx);
  root.querySelector('.compose').events.click();
  const pending = find(root, 'ask').events.click();
  const previousPrompt = root.querySelector('.prompt-results');
  home.render(root, { ...ctx, restore: notebookSnapshot(root), previousPrompt });
  assert.equal(find(root, 'ask').disabled, true);
  agree(true);
  await pending;
  assert.equal(root.querySelectorAll('.example').length, 2);
  find(root, 'use:0').events.click();
  assert.match(find(root, 'draft').value, /焦点/);
  find(root, 'save').events.click();
  assert.equal(root.querySelector('.compose').textContent, '保存済み');
  assert.equal(find(root, 'source').hash, routeHash('student', ctx.state.analysis.students[0]));
  assert.doesNotMatch([...ctx.storage.rows.values()].join(), /s99-|物を近づける/);
  ctx.notebook = createNotebook(ctx.source, () => ctx.storage);
  home.render(root, ctx);
  assert.match(root.querySelector('.saved-text').textContent, /焦点/);
  assert.equal(find(root, 'source'), undefined);
});

test('成長の画面から、声かけ候補との重複を除かず単元の点が未測定の生徒を見られる', async () => {
  const root = setupDom(), ctx = await context();
  const a = ctx.state.analysis;
  const route = parseRoute('#/students/unscored');
  const missing = a.students.filter(s => a.unitScores[s.sid].score == null);
  assert.ok(missing.length > 0 && missing.length < a.students.length);
  students.render(root, { ...ctx, route });
  assert.deepEqual(root.querySelectorAll('.student-card a').map(link => parseRoute(link.hash).params.sid),
    missing.map(s => s.sid));
});
