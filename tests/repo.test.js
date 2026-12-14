import test from 'node:test';
import { CONFIG } from '../js/config.js';
import assert from 'node:assert/strict';
import { createRepo, SourceError } from '../js/repo.js';
import { NetError } from '../js/net.js';
import { createStore } from '../js/store.js';
import { newLinkId } from '../js/map-edit-logic.js';

const chunk = eid => JSON.stringify({ h: [{ eid }], x: [] });
const valid = JSON.stringify({ h: [{ at: '2026-12-01T00:00:00Z', problemId: 'p', conceptId: 'c', correct: true }] });
const text = chunk('one');
function setup(extra = {}, uid = 'teacher') {
  const data = {
    'teacherList/teacher': true, classes: { c: { name: '組', year: 2026, createdAt: 0 } },
    'members/c': { a: 1, b: 2, c: 3 }, 'students/a': { uid: 'x' }, 'students/b': { uid: 'y' },
    'lessons/c': { l: { title: '光', materials: {} } },
    'records/c': { l: { a: { level: 3, ink: '絵' } } },
    'rika/log/x': { old: true, next: true }, 'rika/log/x/next': chunk('two'),
    'rika/log/y': { first: true }, 'rika/log/y/first': chunk('three'), ...extra
  };
  const calls = [], writes = [];
  const net = {
    async get(path, options) {
      calls.push([path, options]);
      if (data[path] instanceof Error) throw data[path];
      return data[path] ?? null;
    },
    async put(...args) { writes.push(args); },
    async remove(path) { writes.push([path]); }
  };
  const chunks = { x: { old: text } };
  const remembered = [];
  let generation = 0;
  const cache = {
    async generation() { return generation; },
    async beginLoad() { return 1; },
    async rememberClass(id, ids, seq, partial, started) { if (started === generation) remembered.push(partial ? [id, ids, partial] : [id, ids]); return []; },
    async getChunks(id) { return { ...chunks[id] }; },
    async putChunks(id, values, started) { if (started === generation) chunks[id] = { ...chunks[id], ...values }; },
    async clear() { generation++; for (const id of Object.keys(chunks)) delete chunks[id]; }
  };
  const repo = createRepo({ net, cache, auth: { uid: () => uid }, now: () => 123 });
  return { repo, calls, writes, data, chunks, cache, remembered };
}

test('ログインと先生の確認より先に一覧を読まない', async () => {
  const { repo, calls } = setup({ 'teacherList/teacher': false });
  await assert.rejects(repo.loadIndex(), e => e instanceof SourceError && e.kind === 'not-teacher');
  assert.equal(calls.length, 1);
  await assert.rejects(setup({}, null).repo.loadIndex(), { kind: 'signed-out' });
});

test('マップだけ拒まれても一覧を読める', async () => {
  const index = await setup({ 'analytics/map': new NetError('denied') }).repo.loadIndex();
  assert.equal(index.mapWritable, false);
  assert.deepEqual(index.cloudMap, { links: {}, removed: {}, unitOf: {} });
  assert.deepEqual(index.classes.c, { name: '組', year: 2026 });
});

test('uid ごとに足りない分だけ読み、不要な欄を除く', async () => {
  const { repo, calls, data } = setup();
  const c = await repo.loadClass('c');
  assert.equal(c.uids.c, null);
  assert.ok(!Object.hasOwn(c.logs, 'c'));
  assert.deepEqual(c.logs.a, { entries: [{ eid: 'one' }, { eid: 'two' }], bad: 0 });
  assert.deepEqual(c.logs.b.entries, [{ eid: 'three' }]);
  assert.deepEqual(c.records.l.a, { level: 3 });
  assert.deepEqual(c.lessons.l, { title: '光' });
  await repo.loadClass('c');
  assert.deepEqual(calls.filter(([p]) => p.startsWith('rika/log/x')), [
    ['rika/log/x', { shallow: true }], ['rika/log/x/next', undefined], ['rika/log/x', { shallow: true }]
  ]);
  data['students/a'] = { uid: 'z' };
  assert.deepEqual((await repo.loadClass('c')).logs.a.entries, []);
});

test('1 人の記録が拒まれても残りを読む', async () => {
  const c = await setup({ 'rika/log/x': new NetError('denied') }).repo.loadClass('c');
  assert.equal(c.logs.b.entries.length, 1);
  assert.deepEqual(c.problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('記録の通信切れは取り置き、名簿や授業の通信切れは SourceError', async () => {
  for (const path of ['rika/log/x', 'rika/log/x/next']) {
    const { repo, chunks } = setup({ [path]: new NetError('offline') });
    chunks.x.old = valid;
    const c = await repo.loadClass('c');
    assert.equal(c.logs.a.entries.length, 1);
    assert.deepEqual(c.problems, ['1番: 通信できないため、前に読みこんだ記録を出しています（いつの記録かは分かりません）']);
  }
  for (const path of ['members/c', 'lessons/c', 'records/c']) {
    await assert.rejects(setup({ [path]: new NetError('offline') }).repo.loadClass('c'),
      e => e instanceof SourceError && e.kind === 'offline');
  }
});

test('先生のつながり・組みこみ・対応の書きこみ先と端末の消去', async () => {
  const { repo, writes, chunks } = setup();
  const link = { from: 'a', to: 'b', kind: 'related' };
  const id = newLinkId(123, 0.1);
  assert.equal(await repo.saveLink({ id, ...link }), id);
  await repo.removeLink(id, false);
  await repo.removeLink('base', true);
  await repo.setUnitOf('u', 'light');
  await repo.setUnitOf('u', null);
  assert.deepEqual(writes, [
    ['analytics/map/links/' + id, { ...link, by: 'teacher', updatedAt: 123 }],
    ['analytics/map/links/' + id], ['analytics/map/removed/base', true],
    ['analytics/map/unitOf/u', 'light'], ['analytics/map/unitOf/u']
  ]);
  await repo.clearLocal();
  assert.deepEqual(chunks, {});
});

test('別のかたまりでも同じ eid は 1 回だけ数える', async () => {
  const { repo } = setup({ 'rika/log/x/next': text });
  assert.deepEqual((await repo.loadClass('c')).logs.a.entries, [{ eid: 'one' }]);
});

test('名簿や記録の読みこみ中に消去したら書き戻さない', async () => {
  for (const path of ['members/c', 'rika/log/x/next']) {
    const { repo, data, chunks, calls, remembered } = setup();
    const value = data[path];
    const pending = Promise.withResolvers();
    data[path] = pending.promise;
    const loading = repo.loadClass('c');
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(calls.some(([p]) => p === path));
    await repo.clearLocal();
    pending.resolve(value);
    await loading;
    assert.deepEqual(chunks, {});
    if (path === 'members/c') assert.deepEqual(remembered, []);
  }
});

test('消去できなければ local を伝える', async () => {
  const { repo, cache } = setup();
  cache.clear = async () => { throw new Error(); };
  await assert.rejects(repo.clearLocal(), e => e instanceof SourceError && e.kind === 'local');
});

test('一覧を読んだあとの通信切れでは、一覧外の記録を使わない', async () => {
  const { repo } = setup({
    'rika/log/x': { fresh: true, next: true }, 'rika/log/x/fresh': chunk('fresh'),
    'rika/log/x/next': new NetError('offline')
  });
  const c = await repo.loadClass('c');
  assert.deepEqual(c.logs.a.entries, [{ eid: 'fresh' }]);
  assert.deepEqual(c.problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('通信切れの案内は取り置きを使えた場合だけ 1 回出す', async () => {
  const { repo, chunks, data } = setup({ 'rika/log/x': new NetError('offline'), 'rika/log/y': new NetError('offline') });
  chunks.x.old = valid;
  const notice = '1番: 通信できないため、前に読みこんだ記録を出しています（いつの記録かは分かりません）';
  assert.deepEqual((await repo.loadClass('c')).problems, [notice, '2番の理科クエストの記録を読みこめませんでした']);
  chunks.y = { first: valid };
  data['members/c'] = { a: 10, b: 2, c: 3 };
  assert.deepEqual((await repo.loadClass('c')).problems, ['2番・10番: 通信できないため、前に読みこんだ記録を出しています（いつの記録かは分かりません）']);
});

test('uid 変更後に通信が切れても前の記録を使わない', async () => {
  const { repo, data, remembered } = setup();
  await repo.loadClass('c');
  data['students/a'] = { uid: 'z' };
  data['rika/log/z'] = new NetError('offline');
  const c = await repo.loadClass('c');
  assert.deepEqual(c.logs.a.entries, []);
  assert.deepEqual(c.problems, ['1番の理科クエストの記録を読みこめませんでした']);
  assert.deepEqual(remembered, [['c', ['x', 'y']], ['c', ['z', 'y']]]);
});

test('生徒情報の失敗は uid なしと分け、組の一覧を上書きしない', async () => {
  for (const kind of ['denied', 'offline', 'server']) {
    const { repo, remembered } = setup({ 'students/a': new NetError(kind) });
    const c = await repo.loadClass('c');
    assert.deepEqual(c.uids, { b: 'y', c: null });
    assert.deepEqual(c.uidErrors, { a: kind });
    assert.deepEqual(c.problems, ['1番の生徒の情報を読みこめませんでした']);
    assert.equal(c.logs.b.entries.length, 1);
    assert.deepEqual(remembered, [['c', ['y'], true]]);
  }
});

test('全員の生徒情報が読めないときだけ失敗し、空の組は覚える', async () => {
  const { repo, data, remembered } = setup({ 'members/c': { a: 1 }, 'students/a': new NetError('denied') });
  await assert.rejects(repo.loadClass('c'), e => e instanceof SourceError && e.kind === 'denied');
  data['members/c'] = null;
  assert.deepEqual((await repo.loadClass('c')).uidErrors, {});
  assert.deepEqual(remembered, [['c', []]]);
});

test('文字でないかたまりは取り置かず、壊れた文字列は再取得しない', async () => {
  const { repo, calls, chunks } = setup({
    'rika/log/x': { broken: true, array: true, empty: true, number: true },
    'rika/log/x/broken': '{', 'rika/log/x/array': [text], 'rika/log/x/number': 42
  });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual((await repo.loadClass('c')).logs.a, { entries: [], bad: 4 });
  }
  assert.deepEqual(chunks.x, { old: text, broken: '{' });
  assert.equal(calls.filter(([p]) => p === 'rika/log/x/broken').length, 1);
});

test('継承する名前のかたまりも読み、取り置く', async () => {
  const { repo, calls } = setup({
    'rika/log/x': { constructor: true, ['__proto__']: true },
    'rika/log/x/constructor': chunk('a'), 'rika/log/x/__proto__': chunk('b')
  });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual((await repo.loadClass('c')).logs.a.entries, [{ eid: 'a' }, { eid: 'b' }]);
  }
  assert.equal(calls.filter(([p]) => p.startsWith('rika/log/x/')).length, 2);
});

test('取り置きが壊れていて出せる解答がなければ番号で知らせる', async () => {
  const { repo, chunks } = setup({ 'rika/log/x': new NetError('offline') });
  chunks.x = { broken: '{' };
  const c = await repo.loadClass('c');
  assert.deepEqual(c.logs.a, { entries: [], bad: 1 });
  assert.deepEqual(c.problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('有効な出題にならない取り置きは番号で知らせる', async () => {
  const { repo, chunks } = setup({ 'rika/log/x': new NetError('offline') });
  chunks.x = { old: '{"h":[{}]}' };
  assert.deepEqual((await repo.loadClass('c')).problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('年度が数の組だけ残し、文字以外の名前を補う', async () => {
  const { repo } = setup({ classes: { a: null, b: 1, c: { year: '2026' }, d: { year: 2026, name: 2 } } });
  assert.deepEqual((await repo.loadIndex()).classes, { d: { year: 2026, name: '（名前なし）' } });
});

test('授業の通信失敗と記録の拒否が重なったら分析を消す', async () => {
  const { repo, data } = setup();
  const store = createStore({ source: repo, analyze: () => ({}), now: Date.now });
  await store.refresh();
  assert.ok(store.state.analysis);
  data['lessons/c'] = new NetError('server');
  data['records/c'] = new NetError('denied');
  await store.refresh();
  assert.equal(store.state.analysis, null);
  assert.equal(store.state.classData, null);
  await assert.rejects(repo.loadClass('c'), { kind: 'denied' });
});

test('一覧と全員の生徒情報の失敗は認証、拒否、通信切れの順で選ぶ', async () => {
  const { repo, data } = setup({
    classes: new NetError('offline'), units: new NetError('denied'),
    'students/a': new NetError('server'), 'students/b': new NetError('offline'),
    'students/c': new NetError('denied')
  });
  await assert.rejects(repo.loadIndex(), { kind: 'denied' });
  data['rika/classUnit'] = new NetError('expired');
  await assert.rejects(repo.loadIndex(), { kind: 'expired' });
  await assert.rejects(repo.loadClass('c'), { kind: 'denied' });
  data['students/c'] = new NetError('server');
  await assert.rejects(repo.loadClass('c'), { kind: 'offline' });
});

test('重複を除くと有効な取り置きが無い場合は番号で知らせる', async () => {
  const { repo, chunks } = setup({ 'rika/log/x': new NetError('offline') });
  chunks.x = { first: chunk('one'), second: JSON.stringify({ h: [{ ...JSON.parse(valid).h[0], eid: 'one' }] }) };
  assert.deepEqual((await repo.loadClass('c')).problems, ['1番の理科クエストの記録を読みこめませんでした']);
});

test('形式が違うつながりの鍵は保存しない', async () => {
  const { repo, writes } = setup();
  for (const id of [undefined, 'c-', 'c-X', 'c-a/b', 'c-' + 'a'.repeat(61), ['c-a']]) {
    await assert.rejects(repo.saveLink({ id }), { kind: 'server' });
  }
  assert.deepEqual(writes, []);
});

test('保存先に使えない鍵・対応先には書かない', async () => {
  const { repo, writes } = setup();
  for (const id of ['', 'a/b', 'a.', 42, 'a'.repeat(101)]) {
    await assert.rejects(repo.setUnitOf(id, null), { kind: 'server' });
    await assert.rejects(repo.removeLink(id, true), { kind: 'server' });
    await assert.rejects(repo.removeLink(id, false), { kind: 'server' });
    await assert.rejects(repo.restoreLink(id), { kind: 'server' });
  }
  await assert.rejects(repo.setUnitOf('u', 'unknown'), { kind: 'server' });
  assert.deepEqual(writes, []);
});

test('取り置きの整理に失敗しても一覧を返す', async () => {
  const { repo, cache } = setup();
  let ids;
  cache.pruneClasses = async values => { ids = values; throw new Error(); };
  assert.ok((await repo.loadIndex()).classes.c);
  assert.deepEqual(ids, ['c']);
});

test('一覧の読みこみ中に取り置きを消しても、続く組の読みこみで書き戻さない', async () => {
  const { repo, data, chunks, remembered } = setup();
  const store = createStore({ source: repo, analyze: () => ({}), now: Date.now });
  await store.refresh();
  const classes = data.classes;
  const pending = Promise.withResolvers();
  data.classes = pending.promise;
  const loading = store.refresh();
  await new Promise(resolve => setImmediate(resolve));
  await store.clearLocal();
  remembered.length = 0;
  pending.resolve(classes);
  await loading;
  assert.equal(store.state.status, 'ready');
  assert.deepEqual(chunks, {});
  assert.deepEqual(remembered, []);
  assert.ok(store.state.notices.includes('この端末に取り置いた記録を消しました。'));
});

test('先生の確認前の世代と生の鍵を整理に渡し、世代は一覧に列挙しない', async () => {
  const pending = Promise.withResolvers();
  const { repo, cache, calls } = setup({
    'teacherList/teacher': pending.promise, classes: { a: { year: 2026 }, b: null }
  });
  const before = await cache.generation();
  let args;
  cache.pruneClasses = (...values) => { args = values; };
  const loading = repo.loadIndex();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0][0], 'teacherList/teacher');
  await cache.clear();
  pending.resolve(true);
  const index = await loading;
  assert.deepEqual(args, [['a', 'b'], before]);
  assert.equal(index.generation, before);
  assert.ok(!Object.keys(index).includes('generation'));
});

const draft = { createdAt: 12, model: '見本', result: { findings: [] } };
const answer = { answer: [{ kind: 'guess', text: '図にしてみましょう', evidence: [] }] };

test('AI の案を一度で置きかえ、判断の保存機能は持たない', async () => {
  const { repo, writes } = setup();
  const path = 'analytics/ai/class/c/light';
  await repo.saveAi('class', 'c', 'light', { ...draft, review: { old: true } });
  assert.deepEqual(writes, [[path, { ...draft, result: JSON.stringify(draft.result) }]]);
  assert.equal(repo.saveReview, undefined);
});

test('生徒の案は以前の印を無視して読み、壊れた JSON は null', async () => {
  const path = 'analytics/ai/student/a/light';
  const { repo, data, writes } = setup();
  assert.equal(await repo.loadAi('student', 'a', 'light'), null);
  const review = { 'tasks-0': { state: 'rejected', note: '次回' } };
  data[path] = { ...draft, result: JSON.stringify(draft.result), review: {
    ...review, bad: { state: 'adopted' }, 'tasks-1': { state: 'bad' }, 'tasks-2': null
  } };
  const before = structuredClone(data[path]);
  assert.deepEqual(await repo.loadAi('student', 'a', 'light'), draft);
  assert.deepEqual(data[path], before);
  assert.deepEqual(writes, []);
  data[path].result = '{';
  assert.equal(await repo.loadAi('student', 'a', 'light'), null);
});

test('不正な鍵・長すぎる案は読み書きしない', async () => {
  const { repo, calls, writes } = setup();
  for (const id of ['a.', '/', '#', '$', '[', ']', '', 42]) {
    await assert.rejects(repo.loadAi('class', id, 'u'), { kind: 'server' });
    await assert.rejects(repo.saveAi('student', 'a', id, draft), { kind: 'server' });
    await assert.rejects(repo.loadChat('c', id), { kind: 'server' });
  }
  await assert.rejects(repo.loadAi('chat', 'c', 'u'), { kind: 'server' });
  await assert.rejects(repo.saveChat('c', 'u', { id: 'q-X', at: 1, question: '問', answer }), { kind: 'server' });
  const result = { text: 'a'.repeat(CONFIG.ai.resultMaxChars) };
  await assert.rejects(repo.saveAi('class', 'c', 'u', { ...draft, result }), { kind: 'server' });
  assert.deepEqual([calls, writes], [[], []]);
});

test('質問は新しい順で、読めない答えを飛ばし、21 件目で最古の 1 件だけを消す', async () => {
  const path = 'analytics/ai/chat/c/u';
  const row = { question: '復習は？', answer: JSON.stringify(answer) };
  const rows = Object.fromEntries(Array.from({ length: 21 }, (_, at) => ['q-' + at, { at, ...row }]));
  rows['q-bad'] = { ...row, at: 99, answer: '{' };
  rows['q-empty'] = { ...row, at: 99, answer: '{}' };
  const { repo, writes } = setup({ [path]: rows });
  const entry = { id: 'q-20', at: 20, question: row.question, answer };
  await repo.saveChat('c', 'u', entry);
  assert.deepEqual(writes, [[path + '/q-20', { ...row, at: 20 }], [path + '/q-0']]);
  assert.deepEqual((await repo.loadChat('c', 'u'))[0], entry);
});

test('規則で断られたら denied、保存後の整理の失敗は無視する', async () => {
  const denied = async () => { throw new NetError('denied'); };
  const net = { put: denied, get: denied };
  const repo = createRepo({ net });
  await assert.rejects(repo.saveAi('class', 'c', 'u', draft), e => e instanceof SourceError && e.kind === 'denied');
  net.put = async () => {};
  await repo.saveChat('c', 'u', { id: 'q-a', at: 1, question: '問', answer });
});

test('モデル名・質問の上限までは保存し、超えたら書かない', async () => {
  const { repo, writes } = setup();
  const args = ['student', 'a', 'u'];
  const model = 'あ'.repeat(100);
  const question = 'う'.repeat(CONFIG.ai.questionMax);
  const entry = { id: 'q-a', at: 1, question, answer };
  await repo.saveAi(...args, { ...draft, model });
  await repo.saveChat('c', 'u', entry);
  await assert.rejects(repo.saveAi(...args, { ...draft, model: model + 'あ' }), { kind: 'server' });
  await assert.rejects(repo.saveChat('c', 'u', { ...entry, question: question + 'う' }), { kind: 'server' });
  assert.equal(writes.length, 2);
});

test('古い質問を消せなくても新しい質問の保存は成功する', async () => {
  const rows = {}, removed = [];
  const net = {
    async put(path, row) { rows[path.split('/').at(-1)] = row; },
    async get() { return rows; },
    async remove(path) { removed.push(path); throw new NetError('denied'); }
  };
  const repo = createRepo({ net });
  for (let at = 0; at <= CONFIG.ai.chatKeep; at++) {
    await repo.saveChat('c', 'u', { id: 'q-' + at, at, question: '問', answer });
  }
  assert.deepEqual(removed, ['analytics/ai/chat/c/u/q-0']);
  assert.equal((await repo.loadChat('c', 'u'))[0].at, CONFIG.ai.chatKeep);
});

test('特殊な鍵を区別し、作成日時は日付の範囲内の整数だけを読む', async () => {
  const { repo, data, writes } = setup();
  const args = ['class', '__proto__', 'constructor'];
  const path = 'analytics/ai/class/__proto__/constructor';
  await repo.saveAi(...args, draft);
  assert.equal(writes[0][0], path);
  for (const createdAt of [0, 8.64e15, -1, 0.5, 8.64e15 + 1, '1']) {
    data[path] = { ...writes[0][1], createdAt };
    const saved = await repo.loadAi(...args);
    if ([0, 8.64e15].includes(createdAt)) assert.equal(saved.createdAt, createdAt);
    else assert.equal(saved, null);
    assert.equal(await repo.loadAi('class', 'constructor', '__proto__'), null);
  }
});

test('質問の書き込みに失敗したら古い質問を整理しない', async () => {
  const calls = [];
  const repo = createRepo({ net: {
    async put() { calls.push('put'); throw new NetError('denied'); },
    async get() { calls.push('get'); },
    async remove() { calls.push('remove'); }
  } });
  await assert.rejects(repo.saveChat('c', 'u', { id: 'q-a', at: 1, question: '問', answer }), { kind: 'denied' });
  assert.deepEqual(calls, ['put']);
});

test('クラスの旧形式と準備メモを読み、人数や予定が不正な版2は読まない', async () => {
  const { repo, data, writes } = setup();
  const args = ['class', 'c', 'light'];
  const result = { v: 2, people: 1, plan: '光', truncated: false, summary: ['例'], lesson: [], improvements: [], students: [] };
  for (const value of [draft.result, result]) {
    await repo.saveAi(...args, { ...draft, result: value });
    const [path, row] = writes.at(-1);
    data[path] = row;
    assert.deepEqual(await repo.loadAi(...args), { ...draft, result: value });
  }
  for (const bad of [{ people: '1' }, { plan: '光'.repeat(301) }]) {
    data[writes.at(-1)[0]].result = JSON.stringify({ ...result, ...bad });
    assert.equal(await repo.loadAi(...args), null);
  }
});

test('版2の人数、各欄、対応表と生徒IDを読み込み時に確かめる', async () => {
  const { repo, data } = setup();
  const student = { student: '3番', sid: 'a', kind: 'lost', seen: '例', action: '', evidence: [] };
  const step = { teacher: '例', students: '', minutes: 1 };
  const lesson = { title: '図', why: '', prep: '', ask: '', check: '', evidence: [], steps: [step] };
  const result = { v: 2, people: 1, plan: '', roster: { 3: 'a' }, summary: [], lesson: [lesson], improvements: [], students: [student] };
  function load(change) {
    data['analytics/ai/class/c/light'] = { ...draft, result: JSON.stringify({ ...result, ...change }) };
    return repo.loadAi('class', 'c', 'light');
  }
  assert.deepEqual((await load({})).result, result);
  const read = await load({ summary: ['⟦3⟧と⟦123⟧、⟦１２⟧、⟦1234⟧、⟧、⟦'] });
  assert.deepEqual(read.result.summary, ['⟦3⟧と⟦123⟧、⟦１２⟧、⟦1234⟧、⟧、⟦']);
  const long = '文'.repeat(CONFIG.ai.out.textMax + 1);
  for (const bad of [{ summary: [long] }, { students: [{ ...student, seen: long }] },
    { lesson: [{ ...lesson, steps: [{ ...step, teacher: long }] }] }, { people: 61 }, { summary: [1] }, { summary: Array(4).fill('例') }, { students: '例' },
    { improvements: [{}] }, { lesson: undefined }, { roster: [] }, { roster: { '1234': 'a' } }, { roster: { 3: 'x'.repeat(101) } },
    ...[{ sid: undefined }, { sid: 3 }, { sid: 'b' }, { kind: '他' }, { student: '生徒A' }, { evidence: [3] }]
      .map(row => ({ students: [{ ...student, ...row }] })),
    ...[null, [], [{ ...step, minutes: 51 }], [{ ...step, minutes: 1.5 }]].map(steps => ({ lesson: [{ ...lesson, steps }] }))]) {
    assert.equal(await load(bad), null, JSON.stringify(bad));
  }
});
