import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { analyze } from '../js/analysis.js';
import { CONFIG } from '../js/config.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import * as ai from '../js/views/ai.js';
import * as student from '../js/views/student.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const button = (root, label) => root.querySelectorAll('button').find(b => b.textContent === label);
const make = 'クラスの分析を作る';
const show = '送る内容を見る';
const old = { createdAt: Date.now(), model: '見本', result: {
  findings: [{ kind: 'guess', text: '<b>前の結果</b>', evidence: [] }],
  nextLesson: [], reviewQuestions: [], improvements: []
} };

async function page(options = {}) {
  const root = setupDom();
  document.body = document.createElement('body');
  const source = createDemoSource({ now: Date.now });
  const index = await source.loadIndex();
  const classData = options.classData ?? await source.loadClass('class1');
  const state = { index, classData, classId: 'class1', unitId: 'light' };
  const ctx = { store: {}, source, state, route: { params: {} }, confirmSend: async () => true, ...options };
  async function draw(sid) {
    state.analysis = analyze({ ...state, now: Date.now() });
    ctx.route.params = { sid };
    (sid ? student : ai).render(root, { ...ctx });
    await tick();
  }
  return { root, source, draw, state, get: label => button(root, label) };
}

test('確認の小窓は伏せた内容を出し、やめる・Esc では送らない', async () => {
  const { draw, source, get } = await page({ confirmSend: undefined });
  let calls = 0;
  source.ai.request = () => { calls++; };
  await draw();
  for (const cancel of [true, false]) {
    const pending = get(make).events.click();
    const dialog = document.body.querySelectorAll('dialog').at(-1);
    assert.ok(dialog.open);
    assert.doesNotMatch(dialog.textContent, /1年1組|s99-|\d+番/);
    for (const title of ['単元', '学習項目と人数', '問題と正答率', '週ごと', '前提', '授業', '振り返り', '生徒A']) {
      assert.ok(dialog.textContent.includes(title));
    }
    if (cancel) button(dialog, 'やめる').events.click();
    else dialog.close();
    await pending;
  }
  assert.equal(calls, 0);
});

test('設定前は読み書きなし。記録なしでも押せない', async () => {
  const { root, source, draw, get } = await page();
  let calls = 0;
  source.ai.configured = false;
  source.loadAi = source.loadChat = source.ai.request = () => { calls++; };
  await draw();
  assert.match(root.textContent, /AI の設定がまだです/);
  assert.ok(get(make).disabled && get(show).disabled);
  await get(make).events.click();
  assert.equal(calls, 0);
  const empty = await page({ classData: {} });
  await empty.draw();
  assert.ok(empty.get(make).disabled);
  assert.match(empty.root.textContent, /データが足りません/);
});

test('小窓と同じ物を一度だけ送り、更新をまたいで元の単元に保存する', async () => {
  let preview, finish, saved;
  const { root, source, draw, get, state } = await page({ confirmSend(data) { preview = data; return true; } });
  const calls = [];
  source.ai.request = (kind, data) => new Promise(resolve => { calls.push(data); finish = resolve; });
  source.saveAi = (...args) => { saved = args; };
  await draw();
  const start = get(make);
  const pending = start.events.click();
  start.events.click();
  await draw();
  assert.ok(get(make).disabled);
  assert.match(root.textContent, /AI に聞いています/);
  get(make).events.click();
  assert.equal(calls.length, 1);
  assert.equal(calls[0], preview);
  state.unitId = 'force';
  await draw();
  finish(old);
  await pending;
  assert.deepEqual(saved.slice(0, 3), ['class', 'class1', 'light']);
  assert.doesNotMatch(root.textContent, /前の結果/);
});

test('保存できなくても結果を文字で残す', async () => {
  const { root, source, draw, get } = await page();
  source.ai.request = async () => old;
  source.saveAi = async () => { throw { kind: 'denied' }; };
  await draw();
  await get(make).events.click();
  await draw();
  assert.match(root.textContent, /保存できませんでした/);
  assert.match(root.textContent, /［推定］<b>前の結果<\/b>/);
  assert.ok(!root.querySelector('b'));
});

test('作り直しを断ると送らず、各失敗でも元の結果が残る', async () => {
  const { root, source, draw, get } = await page();
  await source.saveAi('class', 'class1', 'light', old);
  await draw();
  let calls = 0;
  source.ai.request = async () => { calls++; };
  globalThis.confirm = () => false;
  await get('作り直す').events.click();
  assert.equal(calls, 0);
  globalThis.confirm = () => true;
  for (const [kind, text] of Object.entries({
    'ai-config': '設定がまだ終わって', 'ai-key': '鍵が使えません', 'ai-busy': '混んでいます',
    'ai-failed': '答えをもらえません', offline: '届きません', denied: '先生として確かめられません',
    toobig: '大きすぎる', bad: '形が合いません', invalid: '答えをもらえません'
  })) {
    source.ai.request = async () => { if (kind === 'invalid') return {}; throw { kind }; };
    await get('作り直す').events.click();
    assert.ok(root.textContent.includes(text), kind);
    assert.match(root.textContent, /前の結果/);
  }
});

test('根拠・答え・印・メモを出し、保存失敗で印を戻し、再押下で消す', async () => {
  const { root, source, draw, get } = await page();
  await draw();
  await get(make).events.click();
  assert.match(root.textContent, /［事実］/);
  assert.ok(root.querySelector('a').getAttribute('href').startsWith('#/concept/'));
  assert.ok(root.querySelectorAll('a').some(a => a.getAttribute('href').startsWith('#/student/')));
  assert.equal(root.querySelector('summary').textContent, '答えを見る');
  const calls = [];
  source.saveReview = async (...args) => { calls.push(args); };
  await get('採用').events.click();
  assert.equal(get('採用').getAttribute('aria-pressed'), 'true');
  const input = root.querySelector('input');
  assert.equal(+input.getAttribute('maxlength'), CONFIG.ai.noteMax);
  input.value = '次の時間';
  input.events.input();
  await get('メモを保存').events.click();
  assert.deepEqual(calls.at(-1), ['class', 'class1', 'light', 'findings-0', { state: 'adopted', note: '次の時間' }]);
  await get('採用').events.click();
  assert.equal(calls.at(-1).at(-1), null);
  source.saveReview = async () => { throw { kind: 'denied' }; };
  await get('却下').events.click();
  assert.equal(get('却下').getAttribute('aria-pressed'), 'false');
  assert.match(root.textContent, /保存できませんでした/);
});

test('質問の下書きを保ち、今回の呼び名で質問と履歴を送る', async () => {
  let sent;
  const { root, source, draw, get } = await page({ confirmSend(data) { sent = data; return true; } });
  await draw();
  assert.ok(get(show).disabled);
  const input = root.querySelector('textarea');
  assert.equal(+input.getAttribute('maxlength'), CONFIG.ai.questionMax);
  input.value = '3番は？';
  input.events.input();
  await draw();
  assert.equal(root.querySelector('textarea').value, input.value);
  assert.ok(!get(show).disabled);
  await get(show).events.click();
  assert.doesNotMatch(sent.question, /3番/);
  assert.match(root.textContent, /先生: 3番は？AI: ［/);
  assert.equal((await source.loadChat('class1', 'light')).length, 1);
  const next = root.querySelector('textarea');
  next.value = '次は？';
  next.events.input();
  await get(show).events.click();
  assert.doesNotMatch(JSON.stringify(sent.history), /3番/);
  assert.ok(root.textContent.indexOf('先生: 次は') < root.textContent.indexOf('先生: 3番'));
});

test('生徒の画面で個別の案を作る', async () => {
  const { root, source, draw, get } = await page();
  await draw('s99-001');
  await get('この生徒の AI の案を作る').events.click();
  assert.match(root.textContent, /声かけの案.*個別の課題.*フィードバックの下書き/s);
  assert.ok(await source.loadAi('student', 's99-001', 'light'));
});

test('小窓は更新後も先頭から確認でき、画面を離れると閉じる', async t => {
  const root = setupDom();
  document.body = document.createElement('body');
  globalThis.location = { search: '?demo=1', hash: '#/ai' };
  const events = {};
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo() {} };
  let refresh;
  t.mock.method(globalThis, 'setInterval', fn => { refresh = fn; });
  await import('../js/main.js?ai');
  await tick();
  assert.ok(root.querySelectorAll('nav a').some(a => a.getAttribute('href') === '#/ai'));
  const pending = button(root, make).events.click();
  const dialog = document.body.querySelector('dialog');
  await refresh();
  assert.ok(dialog.open);
  assert.equal(dialog.querySelector('h2').getAttribute('autofocus'), '');
  location.hash = '#/';
  events.hashchange();
  assert.equal(dialog.open, false);
  await pending;
});

test('生徒を切り替えても元の生徒だけに保存する', async () => {
  const { root, source, draw, get } = await page();
  let finish;
  const request = source.ai.request;
  source.ai.request = (...args) => new Promise(resolve => { finish = () => resolve(request(...args)); });
  await draw('s99-001');
  const pending = get('この生徒の AI の案を作る').events.click();
  await draw('s99-002');
  finish();
  await pending;
  assert.doesNotMatch(root.textContent, /フィードバックの下書き/);
  assert.ok(await source.loadAi('student', 's99-001', 'light'));
  assert.equal(await source.loadAi('student', 's99-002', 'light'), null);
});
