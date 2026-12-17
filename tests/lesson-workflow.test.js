import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';
import { buildClassData, buildStudentData, buildAskData } from '../js/ai-logic.js';
import { aiActions, aiScopeKey } from '../js/repo.js';
import { createStore } from '../js/store.js';
import { unitLessons, resolveLesson } from '../js/lesson-logic.js';
import { setupDom, waitFor } from './helpers/dom.js';
import { historyPanel, historySnapshot } from '../js/views/lesson-history.js';
import * as home from '../js/views/home.js';
import * as ai from '../js/views/ai.js';

const now = Date.parse('2026-12-15T12:00:00+09:00');
const index = { classes: { c: { year: 2026, name: '1年1組' }, d: { year: 2026, name: '1年2組' } },
  units: { u: { name: '光の世界' } }, classUnit: { c: 'light', d: 'light' } };
function data() {
  return { members: { a: 1, b: 2, c: 3 }, uids: {}, logs: {},
    lessons: { next: { date: '2026-12-15', title: '屈折', unitId: 'u' },
      first: { date: '2026-12-01', title: '反射', unitId: 'u' },
      middle: { date: '2026-12-08', title: '像', unitId: 'u' } },
    records: { first: { a: { level: 1, learned: '前の記述' } },
      middle: { a: { level: 2, question: '前の疑問' }, b: { level: 3 } },
      next: { a: { level: 4, learned: '今回わかった' }, b: { level: 1, question: '今回の疑問' } } } };
}
function memory() {
  const rows = new Map(), reads = [];
  const net = {
    async get(path, options) {
      reads.push([path, options]);
      if (options?.shallow) return Object.fromEntries([...rows.keys()].filter(k => k.startsWith(path + '/'))
        .map(k => [k.slice(path.length + 1).split('/')[0], true]));
      const children = [...rows].filter(([k]) => k.startsWith(path + '/')).map(([k, v]) => [k.slice(path.length + 1), v]);
      return rows.get(path) ?? (children.length ? Object.fromEntries(children) : null);
    },
    async put(path, value) { rows.set(path, value); }, async remove(path) { rows.delete(path); }
  };
  return { ...aiActions(net), rows, reads, net, uid: () => 'teacher' };
}
const memo = text => ({ createdAt: now, model: '架空の見本', result: {
  v: 2, plan: '', people: 2, truncated: false, summary: [text], lesson: [], improvements: [], students: [], roster: {}
} });
function stateOf(lessonId = 'next') {
  const state = { classId: 'c', unitId: 'light', lessonId, index, classData: data() };
  state.analysis = analyze({ ...state, now });
  return state;
}
function storeSetup() {
  const classData = data();
  const source = { uid: () => 'teacher', async loadIndex() { return index; }, async loadClass() { return classData; } };
  const store = createStore({ source, analyze, now: () => now, setInterval() { return 1; }, clearInterval() {} });
  return { source, store, classData };
}

test('授業の対応・同日の順序・最新/全体/削除された授業を判定する', () => {
  const cd = data();
  cd.lessons.another = { date: '2026-12-15', unitId: 'u' };
  cd.lessons.unmapped = { date: '2026-12-16', unitId: 'unknown' };
  const rows = unitLessons(cd, index, 'light');
  assert.deepEqual(rows.map(l => l.id), ['first', 'middle', 'another', 'next']);
  assert.equal(resolveLesson(rows), 'next');
  assert.equal(resolveLesson(rows, null), null);
  assert.equal(resolveLesson(rows, 'first'), 'first');
  assert.equal(resolveLesson(rows, 'deleted'), 'next');
  assert.equal(resolveLesson([], 'deleted'), null);
});

test('最新授業を開き、選択は更新で保ち、単元・クラス切替で初期化する', async () => {
  const { store, classData } = storeSetup();
  await store.start();
  assert.equal(store.state.lessonId, 'next');
  store.selectLesson('first');
  await store.refresh();
  assert.equal(store.state.analysis.lesson.id, 'first');
  store.selectLesson(null);
  await store.refresh();
  assert.equal(store.state.lessonId, null);
  store.selectUnit('sound');
  assert.equal(store.state.lessonId, null);
  store.selectUnit('light');
  assert.equal(store.state.lessonId, 'next');
  store.selectLesson('first');
  await store.selectClass('d');
  assert.equal(store.state.lessonId, 'next');
  delete classData.lessons.next;
  await store.refresh();
  assert.equal(store.state.lessonId, 'middle');
});

test('更新中の最後の授業選択を受け付け、別クラスへは持ち越さない', async () => {
  const { store } = storeSetup();
  await store.start();
  const loading = store.refresh();
  store.selectLesson('first');
  store.selectLesson('middle');
  await loading;
  assert.equal(store.state.lessonId, 'middle');
  const changing = store.selectClass('d');
  store.selectLesson('first');
  await changing;
  assert.equal(store.state.lessonId, 'next');
});

test('通信失敗時も手で選んだ授業を前のデータで表示でき、ログアウトで消す', async () => {
  const { store, source } = storeSetup();
  await store.start();
  source.loadClass = async () => { throw { kind: 'offline' }; };
  const loading = store.refresh();
  store.selectLesson('first');
  await loading;
  assert.equal(store.state.lessonId, 'first');
  assert.ok(store.state.notices.length);
  source.uid = () => null;
  source.loadIndex = async () => { throw { kind: 'signed-out' }; };
  await store.refresh();
  assert.equal(store.state.lessonId, null);
  assert.deepEqual(store.state.lessons, []);
  assert.equal(store.state.analysis, null);
});

test('非利用の生徒も低い自己評価で候補にし、未来の記述・未提出を混ぜない', () => {
  const a = stateOf('middle').analysis;
  assert.deepEqual(a.selfEval.a.lessons.map(l => l.lessonId), ['middle']);
  assert.deepEqual(a.support.map(s => s.sid), ['a']);
  assert.match(a.support[0].reasons.join(), /2 回続けて/);
  const b = stateOf('next').analysis;
  assert.deepEqual(b.support.map(s => s.sid), ['b']);
  assert.match(b.support[0].reasons.join(), /この授業の自己評価が 1/);
  assert.equal(b.unitScores.b.score, null);
  assert.ok(b.unmeasuredMany.some(s => s.sid === 'c'));
  assert.deepEqual(stateOf(null).analysis.support.map(s => s.sid), []);
  const cd = data();
  delete cd.records.next;
  assert.deepEqual(analyze({ classData: cd, index, unitId: 'light', lessonId: 'next', now }).support, []);
});

test('手動で対応づけた単元でも振り返りを支援条件に使う', () => {
  const cd = data();
  const mapped = { ...index, cloudMap: { unitOf: { u: 'plants' } } };
  const a = analyze({ classData: cd, index: mapped, unitId: 'plants', lessonId: 'next', now });
  assert.equal(a.lesson.id, 'next');
  assert.deepEqual(a.support.map(s => s.sid), ['b']);
});

test('クラス・個人・質問のAI送信は選択授業だけで、元の根拠番号を保つ', () => {
  const state = stateOf('middle');
  const request = buildClassData(state);
  assert.deepEqual(request.data.lessons.map(l => l.index), [1]);
  assert.deepEqual(new Set(request.data.reflections.map(r => r.lesson)), new Set([1]));
  assert.equal(request.data.truncated, false);
  assert.doesNotMatch(JSON.stringify(request.data), /今回の疑問|前の記述|1年1組/);
  const student = buildStudentData({ ...state, sid: 'a' });
  assert.deepEqual(student.data.reflections.map(r => r.lesson), [1]);
  const ask = buildAskData({ classRequest: request, question: '次の補足は？', history: [], numberOf: () => 1 });
  assert.deepEqual(ask.data.context.lessons, request.data.lessons);
  assert.equal(buildClassData(stateOf('missing')), null);
  const empty = stateOf('missing');
  empty.analysis.overview.measured = 1;
  empty.analysis.unitScores.a.score = 80;
  assert.equal(buildClassData(empty), null);
  assert.equal(buildStudentData({ ...empty, sid: 'a' }), null);
});

test('長い授業IDでも安全なキーになり、単元や授業の組を区別する', async () => {
  const key = await aiScopeKey('u'.repeat(100), '授'.repeat(100));
  assert.match(key, /^lesson-[0-9a-f]{64}$/);
  assert.equal(await aiScopeKey('light', null), 'light');
  assert.notEqual(await aiScopeKey('ab', 'c'), await aiScopeKey('a', 'bc'));
  for (const bad of ['a/b', 'a.b', 'a#b']) await assert.rejects(aiScopeKey('light', bad), { kind: 'server' });
});

test('授業別のメモ・個人結果・質問を分離し、既存の単元メモを残す', async () => {
  const source = memory();
  for (const scope of ['class', 'student']) {
    await source.saveAi(scope, 'c', 'light', memo('既存'));
    await source.saveAi(scope, 'c', 'light', memo('1回目'), 'first');
    await source.saveAi(scope, 'c', 'light', memo('2回目'), 'middle');
    await source.saveAi(scope, 'c', 'light', memo('1回目を更新'), 'first');
    const fresh = aiActions(source.net);
    for (const [lesson, text] of [[null, '既存'], ['first', '1回目を更新'], ['middle', '2回目']]) {
      assert.deepEqual((await fresh.loadAi(scope, 'c', 'light', undefined, lesson)).result.summary, [text]);
    }
    assert.equal(await fresh.loadAi(scope, 'other', 'light', undefined, 'first'), null);
    assert.equal(await fresh.loadAi(scope, 'c', 'sound', undefined, 'first'), null);
  }
  const entry = { id: 'q-a', at: now, question: '補足', answer: { answer: [] } };
  await source.saveChat('c', 'light', entry, 'first');
  assert.deepEqual(await source.loadChat('c', 'light', 'first'), [entry]);
  assert.deepEqual(await source.loadChat('c', 'light', 'middle'), []);
  assert.deepEqual(await source.loadChat('c', 'light'), []);
  source.reads.length = 0;
  assert.deepEqual(await source.savedLessonIds('c', 'light', unitLessons(data(), index, 'light')), ['first', 'middle']);
  assert.deepEqual(source.reads, [['analytics/ai/class/c', { shallow: true }]]);
});

test('前回比較は最も新しい保存済み授業から始まり、今回の原文を並べる', async () => {
  const root = setupDom(), state = stateOf(), source = memory();
  await source.saveAi('class', 'c', 'light', memo('最初の補足'), 'first');
  await source.saveAi('class', 'c', 'light', memo('前回の補足'), 'middle');
  const store = { state, selectLesson(id) { state.lessonId = id; } };
  root.append(historyPanel({ state, store, source }));
  await waitFor(() => root.textContent.includes('前回の補足'));
  assert.equal(root.querySelector('#history-lesson').value, 'middle');
  assert.match(root.textContent, /今回わかった.*今回の疑問/);
  assert.doesNotMatch(root.textContent, /前の記述|前の疑問/);
  const picker = root.querySelector('#history-lesson');
  picker.value = 'first';
  await picker.events.change();
  assert.match(root.textContent, /最初の補足/);
  assert.doesNotMatch(root.textContent, /前回の補足/);
  root.querySelectorAll('button').find(b => b.textContent === 'この授業を開く').events.click();
  assert.equal(state.lessonId, 'first');
});

test('比較対象の通信が逆順に戻っても最後の選択だけを表示する', async () => {
  const root = setupDom(), state = stateOf(), source = memory();
  source.savedLessonIds = async () => ['first', 'middle'];
  const pending = new Map();
  source.loadAi = (kind, id, unit, invalid, lesson) => new Promise(resolve => pending.set(lesson, resolve));
  root.append(historyPanel({ state, source, store: { state } }));
  await waitFor(() => pending.has('middle'));
  const picker = root.querySelector('#history-lesson');
  picker.value = 'first';
  const loading = picker.events.change();
  pending.get('first')(memo('最後に選択'));
  await loading;
  pending.get('middle')(memo('遅い結果'));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(root.textContent, /最後に選択/);
  assert.doesNotMatch(root.textContent, /遅い結果/);
});

test('前回メモの読取に失敗したら再試行できる', async () => {
  const root = setupDom(), state = stateOf(), source = memory();
  source.savedLessonIds = async () => { throw new Error('offline'); };
  root.append(historyPanel({ state, source, store: { state } }));
  await waitFor(() => root.textContent.includes('読めませんでした'));
  source.savedLessonIds = async () => [];
  await root.querySelector('button').events.click();
  assert.match(root.textContent, /保存済みメモはまだありません/);
});

test('比較を読み直した後も開いていた記述を復元する', async () => {
  const root = setupDom(), state = stateOf(), source = memory();
  for (let i = 4; i < 10; i++) {
    state.classData.members['s' + i] = i;
    state.classData.records.next['s' + i] = { learned: '架空の記述' };
  }
  state.analysis = analyze({ ...state, now });
  await source.saveAi('class', 'c', 'light', memo('以前'), 'first');
  const ctx = { state, source, store: { state } };
  root.append(historyPanel(ctx));
  await waitFor(() => root.querySelector('details'));
  root.querySelector('details').open = true;
  const restore = historySnapshot(root);
  root.replaceChildren(historyPanel({ ...ctx, restore }));
  await waitFor(() => root.querySelector('details'));
  assert.equal(root.querySelector('details').open, true);
});

test('不正な記述の型が含まれてもホームの表示が止まらない', () => {
  const root = setupDom(), state = stateOf();
  state.classData.records.next.b.question = { invalid: true };
  state.analysis = analyze({ ...state, now });
  home.render(root, { state });
  assert.match(root.textContent, /疑問の記入 0 人/);
  assert.doesNotMatch(root.textContent, /object Object/);
});

test('ホームでは疑問から原文と声かけ理由別の一覧に進み、未提出を区別する', () => {
  const root = setupDom(), state = stateOf();
  home.render(root, { state, source: {}, store: { state } });
  const text = root.textContent;
  assert.match(text, /生徒の疑問.*今回の疑問.*声かけ候補.*自己評価のみ1人.*次の授業の準備メモ/s);
  assert.equal(root.querySelector('.support-legend a').getAttribute('href'), '#/students/self');
  assert.match(text, /記録なし（1 人）.*未理解という判定ではありません/);
  assert.equal(root.querySelector('.question-record a').getAttribute('href'), '#/student/b');
  assert.doesNotMatch(root.querySelector('.lesson-focus').textContent, /前の疑問/);
});

test('AIの画面で授業を変えると結果・予定・質問履歴も切り替わる', async () => {
  const root = setupDom(), state = stateOf('first'), source = memory(), store = { state };
  source.ai = { configured: true };
  await source.saveAi('class', 'c', 'light', { ...memo('前の授業だけのメモ'), result: { ...memo('').result, plan: '前の授業の予定' } }, 'first');
  await source.saveChat('c', 'light', { id: 'q-a', at: now, question: '前の質問', answer: { answer: [] } }, 'first');
  const draw = () => ai.render(root, { state, store, source, route: { name: 'ai' } });
  draw();
  await waitFor(() => root.textContent.includes('前の質問'));
  assert.equal(root.querySelector('textarea').value, '前の授業の予定');
  Object.assign(state, stateOf('middle'));
  draw();
  await waitFor(() => !root.querySelector('.ai-box button').disabled);
  assert.equal(root.querySelector('textarea').value, '');
  assert.doesNotMatch(root.querySelector('.dashboard-ai').textContent, /前の質問|前の授業の予定/);
});
