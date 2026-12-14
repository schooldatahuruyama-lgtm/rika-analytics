import { readFileSync } from 'node:fs';
import { confirmSend } from '../js/views/ai-box.js';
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
const make = '復習問題と振り返りのまとめを作る';
const show = '送る内容を見る';
const old = { createdAt: Date.now(), model: '見本', result: {
  findings: [{ kind: 'guess', text: '<b>前の結果</b>', evidence: [] }],
  nextLesson: [], reviewQuestions: [], improvements: []
} };

const reply = { model: '今回の答え', result: { summary: ['光'], lesson: [], improvements: [], students: [] } };

async function page(options = {}) {
  const root = setupDom();
  document.body = document.createElement('body');
  const source = createDemoSource({ now: Date.now, demoDelayMs: 0 });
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
  return { root, source, draw, state, store: ctx.store, get: label => button(root, label) };
}

test('確認の小窓は伏せた内容を出し、やめる・Esc では送らない', async () => {
  const { draw, source, get } = await page({ confirmSend: undefined });
  let calls = 0;
  source.ai.request = () => { calls++; };
  await draw();
  for (const cancel of [true, false]) {
    const pending = get(make).events.click();
    await tick();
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

for (const change of ['単元', 'ホーム', '生徒', '同じ画面の更新']) {
  test('作成前の読み直し中に' + change + 'なら今の箱だけで確認する', async () => {
    let previews = 0, calls = 0, finish;
    const { root, draw, get, source, state } = await page({ confirmSend() { previews++; return true; } });
    const sid = change === '生徒' ? 's99-001' : undefined;
    const label = sid ? 'この生徒の課題と振り返りのまとめを作る' : make;
    await draw(sid);
    const load = source.loadAi;
    source.loadAi = () => new Promise(resolve => { finish = resolve; });
    source.ai.request = async () => { calls++; return reply; };
    const pending = get(label).events.click();
    source.loadAi = load;
    if (change === '単元') state.unitId = 'force';
    if (change === 'ホーム') root.replaceChildren();
    else await draw(sid && 's99-002');
    finish(null);
    await pending;
    const expected = change === '同じ画面の更新' ? 1 : 0;
    assert.equal(previews, expected);
    assert.equal(calls, expected);
    state.unitId = 'light';
    await draw(sid);
    assert.ok(!get(expected ? '作り直す' : label).disabled);
  });
}

test('小窓を開いたあとで単元が変わったら「送る」を押しても送らない', async () => {
  const { draw, get, source, state } = await page({ confirmSend: undefined });
  let calls = 0;
  source.ai.request = async () => { calls++; return old; };
  await draw();
  const pending = get(make).events.click();
  await tick();
  const dialog = document.body.querySelector('dialog');
  assert.ok(dialog.open);
  state.unitId = 'force';
  await draw();
  button(dialog, '送る').events.click();
  await pending;
  assert.equal(dialog.open, false);
  assert.equal(calls, 0);
  state.unitId = 'light';
  await draw();
  assert.ok(!get(make).disabled);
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
  finish(reply);
  await pending;
  assert.deepEqual(saved.slice(0, 3), ['class', 'class1', 'light']);
  assert.doesNotMatch(root.textContent, /今回の答え/);
});

test('保存できなくても結果を文字で残す', async () => {
  const { root, source, draw, get } = await page();
  source.ai.request = async () => ({ ...old, result: { findings: old.result.findings, tasks: [], talk: [], feedback: {} } });
  source.saveAi = async () => { throw { kind: 'denied' }; };
  await draw('s99-001');
  await get('この生徒の課題と振り返りのまとめを作る').events.click();
  await draw('s99-001');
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
  let message;
  globalThis.confirm = text => { message = text; return false; };
  await get('作り直す').events.click();
  assert.equal(message, '今の結果が消えます。作り直しますか？');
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

test('質問を先に出し、復習問題と根拠を開いたまま見せる', async () => {
  const { root, draw, get, source } = await page();
  await source.saveAi('class', 'class1', 'light', { ...old, result: {
    reviewQuestions: [{ question: '光は？', answer: '直進', conceptKey: 'c:light/straight' }],
    findings: [{ kind: 'fact', text: '疑問', evidence: ['r:1番:0'] }],
    nextLesson: [{ text: '作図' }], improvements: [{ text: '板書' }]
  } });
  await draw();
  assert.match(root.textContent, /［事実］/);
  assert.ok(root.querySelector('a').getAttribute('href').startsWith('#/concept/'));
  assert.ok(root.querySelectorAll('a').some(a => a.getAttribute('href').startsWith('#/student/')));
  const [ask, group] = root.querySelectorAll('.ai-box');
  assert.equal(ask.querySelector('h2').textContent, '質問する');
  assert.match(ask.textContent, /例: 屈折でつまずいている生徒に、次の 10 分で何をすればいい？/);
  assert.ok(!get('質問へ進む'));
  assert.equal(group.querySelector('h2').textContent, '復習問題と振り返りのまとめ');
  assert.doesNotMatch(group.textContent, /採用|却下|メモ/);
  assert.ok(!group.querySelector('input'));
  assert.deepEqual(group.querySelectorAll('h3').map(h => h.textContent),
    ['クラス全体の復習問題', '振り返りから読み取れること']);
  assert.match(group.textContent, /復習問題.*問い: .*答えを見る.*振り返りから読み取れること.*次の授業の案.*教材・授業方法の改善案/s);
  assert.ok(!group.querySelector('details details'));
  const folded = group.querySelectorAll('details').filter(d => d.querySelector('summary').textContent !== '答えを見る');
  assert.deepEqual(folded.map(d => d.getAttribute('data-open-key')), ['ai:class:nextLesson', 'ai:class:improvements']);
  assert.deepEqual(folded.map(d => d.querySelector('summary').textContent), ['次の授業の案（1 件）', '教材・授業方法の改善案（1 件）']);
  assert.ok(folded.every(d => !d.open && d.querySelector('summary').dataset.focusKey === d.getAttribute('data-open-key')));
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
  await get('この生徒の課題と振り返りのまとめを作る').events.click();
  const box = root.querySelector('.ai-box');
  assert.match(box.textContent, /個別の課題.*答えを見る.*振り返りから読み取れること.*声かけの案.*フィードバックの下書き/s);
  assert.doesNotMatch(box.textContent, /採用|却下|メモを保存/);
  assert.ok(!box.querySelector('input'));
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
  const leaving = button(root, make).events.click();
  location.hash = '#/';
  events.hashchange();
  await tick();
  assert.ok(!document.body.querySelector('dialog'));
  await leaving;
  location.hash = '#/ai';
  events.hashchange();
  assert.ok(!button(root, make).disabled);
  const pending = button(root, make).events.click();
  await tick();
  const dialog = document.body.querySelector('dialog');
  await refresh();
  assert.ok(dialog.open);
  assert.equal(dialog.querySelector('h2').getAttribute('autofocus'), '');
  const before = button(root, make);
  events.storage({ key: CONFIG.auth.key, newValue: '更新' });
  await tick();
  assert.notEqual(button(root, make), before);
  assert.ok(button(root, make).disabled);
  assert.ok(dialog.open);
  root.querySelector('#unit').events.change({ target: { value: 'force' } });
  assert.equal(dialog.open, false);
  await pending;
  root.querySelector('#unit').events.change({ target: { value: 'light' } });
  const next = button(root, make).events.click();
  await tick();
  const reopened = document.body.querySelectorAll('dialog').at(-1);
  assert.ok(reopened.open);
  location.hash = '#/';
  events.hashchange();
  assert.equal(reopened.open, false);
  await next;
});

test('生徒を切り替えても元の生徒だけに保存する', async () => {
  const { root, source, draw, get } = await page();
  let finish;
  const request = source.ai.request;
  source.ai.request = (...args) => new Promise(resolve => { finish = () => resolve(request(...args)); });
  await draw('s99-001');
  const pending = get('この生徒の課題と振り返りのまとめを作る').events.click();
  await tick();
  await draw('s99-002');
  finish();
  await pending;
  assert.doesNotMatch(root.textContent, /フィードバックの下書き/);
  assert.ok(await source.loadAi('student', 's99-001', 'light'));
  assert.equal(await source.loadAi('student', 's99-002', 'light'), null);
});

function type(input, text) {
  input.value = text;
  input.events.input();
}

test('結果を読めない間は作れず、読み直すと印のある案を出す。質問は送れる', async () => {
  const { root, source, draw, get } = await page();
  const fail = async () => { throw new Error(); };
  source.loadAi = source.loadChat = fail;
  let calls = 0;
  source.ai.request = async () => { calls++; return { result: { answer: [] } }; };
  await draw();
  await draw();
  assert.match(root.textContent, /保存した結果を読めませんでした。/);
  assert.ok(get(make).disabled);
  await get(make).events.click();
  assert.equal(calls, 0);
  type(root.querySelector('textarea'), '質問');
  await get(show).events.click();
  assert.equal(calls, 1);
  source.loadAi = async () => ({ ...old, review: { 'findings-0': { state: 'adopted' } } });
  await get('読み直す').events.click();
  assert.ok(!get('作り直す').disabled);
  assert.ok(!get('読み直す'));
  assert.match(root.textContent, /前の結果/);
  assert.ok(!get('採用') && !get('却下') && !root.querySelector('input'));
});

test('送信中に組を変えても元の組だけに保存する', async () => {
  const { root, source, draw, state, get } = await page();
  let finish;
  source.ai.request = () => new Promise(resolve => { finish = resolve; });
  await draw();
  const pending = get(make).events.click();
  await tick();
  state.classId = 'class2';
  state.classData = await source.loadClass('class2');
  await draw();
  finish(reply);
  await pending;
  assert.ok(await source.loadAi('class', 'class1', 'light'));
  assert.equal(await source.loadAi('class', 'class2', 'light'), null);
  assert.doesNotMatch(root.textContent, /今回の答え/);
});

for (const change of ['別の先生', 'ログアウト', '同じ先生で再ログイン']) {
  test('送信中に' + change + 'なら、答えを出さず保存せず入力も捨てる', async () => {
    const { root, source, draw, store, get } = await page();
    let uid = 'a', finish;
    source.uid = () => uid;
    source.ai.request = () => new Promise(resolve => { finish = resolve; });
    await draw();
    type(root.querySelector('textarea'), '下書き');
    const pending = get(make).events.click();
    await tick();
    if (change === '別の先生') uid = 'b';
    else {
      uid = null;
      ai.clearSession(store);
      if (change === '同じ先生で再ログイン') uid = 'a';
    }
    await draw();
    finish(reply);
    await pending;
    assert.equal(await source.loadAi('class', 'class1', 'light'), null);
    assert.doesNotMatch(root.textContent, /前の結果|聞いています/);
    assert.equal(root.querySelector('textarea').value, '');
  });
}

test('結果の描画が失敗しても生徒の判定と作り直しを出す', async () => {
  const { root, source, draw, get } = await page();
  source.loadAi = async () => ({ ...old, createdAt: Infinity });
  await draw('s99-001');
  assert.match(root.textContent, /学習項目ごとの判定と根拠/);
  assert.match(root.textContent, /保存した結果を出せませんでした。作り直してください。/);
  assert.ok(get('作り直す'));
});

test('伏せた質問を保存・表示し、保存できなかった質問も次の履歴に残す', async () => {
  let sent;
  const { root, source, draw, get } = await page({ confirmSend(data) { sent = data; return true; } });
  await draw();
  type(root.querySelector('textarea'), '3番の s99-003 は？');
  await get(show).events.click();
  const [entry] = await source.loadChat('class1', 'light');
  assert.equal(entry.question, '3番の （ID） は？');
  assert.ok(root.textContent.includes(entry.question));
  const save = source.saveChat;
  source.saveChat = async () => { throw new Error(); };
  type(root.querySelector('textarea'), '未保存の質問');
  await get(show).events.click();
  source.saveChat = save;
  type(root.querySelector('textarea'), '続き');
  await get(show).events.click();
  await draw();
  assert.match(root.textContent, /未保存の質問（保存できていません）/);
  assert.ok(sent.history.some(h => h.question === '未保存の質問'));
});

test('小窓は見出しから始まり、外側では閉じず、取り消すと元のボタンに戻る', async () => {
  const { get, draw, state } = await page({ confirmSend: undefined });
  await draw();
  const start = get(make);
  start.focus();
  const pending = start.events.click();
  await tick();
  const dialog = document.body.querySelector('dialog');
  assert.equal(document.activeElement.tag, 'h2');
  const summary = dialog.querySelector('summary');
  assert.ok(summary);
  for (const target of [dialog, ...dialog.querySelectorAll('button'), summary]) {
    let prevented = false;
    dialog.events.keydown({ key: 'Enter', target, preventDefault() { prevented = true; } });
    assert.equal(prevented, target !== summary);
  }
  dialog.events.click?.({ target: dialog });
  assert.ok(dialog.open);
  assert.ok(dialog.querySelector('.ai-preview-body'));
  assert.ok(!button(dialog.querySelector('.ai-preview-body'), '送る'));
  assert.ok(dialog.textContent.includes('集計 ' + state.analysis.students.length + ' 人・振り返り '));
  button(dialog, 'やめる').focus();
  button(dialog, 'やめる').events.click();
  await pending;
  assert.equal(document.activeElement, start);
  await draw('s99-001');
  const next = get('この生徒の課題と振り返りのまとめを作る').events.click();
  await tick();
  const studentDialog = document.body.querySelectorAll('dialog').at(-1);
  assert.match(studentDialog.textContent, /この生徒 1 人分/);
  studentDialog.close();
  await next;
});

test('質問の小窓は最後の振り返りにある生徒を重複なく数える', async () => {
  await page();
  const reflections = ['生徒A', '生徒A', '生徒B'].map(student => ({ student }));
  const pending = confirmSend({ context: { reflections } }, { students: 30, chars: 100 });
  const dialog = document.body.querySelector('dialog');
  assert.match(dialog.textContent, /集計 30 人・振り返り 2 人分/);
  dialog.close();
  assert.equal(await pending, false);
});

test('小窓は中身だけをスクロールする', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.ai-preview-body\s*\{[^}]*overflow-y: auto/);
});

test('結果なしの画面で別タブの案を見つけたら小窓を開かずに表示する', async () => {
  let previews = 0, calls = 0;
  const { root, source, draw, get } = await page({ confirmSend() { previews++; return true; } });
  const args = ['class', 'class1', 'light'];
  source.ai.request = async () => { calls++; return old; };
  await draw();
  await source.saveAi(...args, old);
  await draw();
  await get(make).events.click();
  assert.equal(previews, 0);
  assert.equal(calls, 0);
  assert.match(root.textContent, /ほかの所で作られた案がありました/);
  assert.match(root.textContent, /前の結果/);
  let confirms = 0;
  globalThis.confirm = () => { confirms++; return false; };
  await get('作り直す').events.click();
  assert.equal(confirms, 1);
  assert.equal(calls, 0);
});

test('作成前の読み直しに失敗したら送らず再試行できる', async () => {
  const { root, source, draw, get } = await page();
  await draw();
  let calls = 0;
  source.loadAi = async () => { throw new Error(); };
  source.ai.request = async () => { calls++; return old; };
  await get(make).events.click();
  assert.equal(calls, 0);
  assert.ok(get(make).disabled);
  assert.match(root.textContent, /読めませんでした/);
  source.loadAi = async () => old;
  await get('読み直す').events.click();
  assert.ok(get('作り直す'));
});

test('作り直しの途中で別の案が保存されたら今回の答えは表示だけにする', async () => {
  const { root, source, draw, get } = await page();
  const args = ['class', 'class1', 'light'];
  await source.saveAi(...args, old);
  await draw();
  globalThis.confirm = () => true;
  source.ai.request = async () => {
    await source.saveAi(...args, { ...old, createdAt: old.createdAt + 1, model: '別の案' });
    return reply;
  };
  await get('作り直す').events.click();
  await draw();
  assert.equal((await source.loadAi(...args)).model, '別の案');
  assert.match(root.textContent, /この案は保存していません/);
  assert.match(root.textContent, /今回の答え/);
  await get('作り直す').events.click();
  assert.match(root.textContent, /別の案/);
});

test('空の案は失敗として扱い、元の案を残す', async () => {
  const { root, source, draw, get } = await page();
  await source.saveAi('class', 'class1', 'light', old);
  await draw();
  globalThis.confirm = () => true;
  source.ai.request = async () => ({ ...old, result: { ...old.result, findings: [] } });
  await get('作り直す').events.click();
  assert.match(root.textContent, /答えをもらえません/);
  assert.match(root.textContent, /前の結果/);
});

test('質問の保存用に長くなった呼び名を途中で切らない', async () => {
  const { root, source, draw, get } = await page({
    classData: { members: { a: 103 }, lessons: { l: { unitId: 'light', date: '2026-01-01' } },
      records: { l: { a: { learned: '光' } } } }
  });
  await draw();
  const prefix = '問'.repeat(CONFIG.ai.questionMax - '生徒Z'.length);
  for (const name of ['生徒Z', '生徒A']) {
    type(root.querySelector('textarea'), prefix + name);
    await get(show).events.click();
    const rows = await source.loadChat('class1', 'light');
    assert.equal(rows.length, name === '生徒Z' ? 1 : 2);
    assert.ok(rows.every(row => row.question === prefix));
  }
});

test('保存直前に読み直せなければ答えを残し、保存せずに読み直しを案内する', async () => {
  const { root, source, draw, get } = await page();
  await draw();
  let writes = 0;
  source.ai.request = async () => {
    source.loadAi = async () => { throw new Error(); };
    return reply;
  };
  source.saveAi = () => { writes++; };
  await get(make).events.click();
  assert.equal(writes, 0);
  assert.match(root.textContent, /今回の答え/);
  assert.ok(get('読み直す'));
});

test('作り直す前の読み取り失敗後、別タブの変更も読み直す', async () => {
  const { root, source, draw, get } = await page();
  const args = ['class', 'class1', 'light'];
  await source.saveAi(...args, old);
  await draw();
  const load = source.loadAi;
  let calls = 0;
  source.ai.request = async () => { calls++; return old; };
  for (const changed of [false, true]) {
    source.loadAi = async () => { throw new Error(); };
    await get('作り直す').events.click();
    source.loadAi = load;
    if (changed) await source.saveAi(...args, { ...old, createdAt: old.createdAt + 1, model: '別の案' });
    await get('読み直す').events.click();
    assert.equal(root.textContent.includes('別の案'), changed);
    assert.equal(calls, 0);
  }
});

test('振り返りを読み取れなかったことをクラスと生徒に示す', async () => {
  const { source, root, draw } = await page();
  source.loadAi = async () => ({ ...old, result: { ...old.result, findings: [], feedback: { text: '例' } } });
  for (const sid of [undefined, 's99-001']) {
    await draw(sid);
    assert.match(root.textContent, /振り返りから読み取れること振り返りからは、まだ読み取れませんでした。/);
  }
});

test('質問は新しい 3 件を見せ、4 件目から前の質問にたたむ', async () => {
  const { root, draw, source, get } = await page();
  assert.equal(CONFIG.ai.chatShow, 3);
  for (const at of [1, 2, 3]) {
    await source.saveChat('class1', 'light', { at, id: 'q-' + at, question: '問' + at, answer: { answer: [] } });
  }
  await draw();
  assert.ok(!root.querySelector('details'));
  type(root.querySelector('textarea'), '問4');
  await get(show).events.click();
  const older = root.querySelector('details');
  assert.equal(older.getAttribute('data-open-key'), 'ai:ask:older');
  assert.equal(older.querySelector('summary').dataset.focusKey, 'ai:ask:older');
  assert.equal(older.querySelector('summary').textContent, '前の質問を見る（1 件）');
  assert.ok(!older.open);
  assert.match(root.textContent, /問4.*問3.*問2.*前の質問を見る.*問1/s);
  assert.doesNotMatch(older.textContent, /問[234]/);
  older.open = true;
  type(root.querySelector('textarea'), '問5');
  await get(show).events.click();
  assert.ok(root.querySelector('details').open);
  assert.match(root.querySelector('details').textContent, /前の質問を見る（2 件）.*問2.*問1/s);
});

test('小窓は送る文を先に見せ、数や教材は値を残して閉じる', async () => {
  await page();
  const data = {
    context: {
      unit: { title: '光の世界', grade: 1 }, concepts: [{ key: 'c:light/straight', title: '光の直進' }],
      problems: [{ key: 'p:xx', concept: 'c:light/straight', text: '教材の問題文', n: 17, rate: 82 }],
      weeks: [{ key: 'w:0', end: '2026-12-11', avg: 64 }], lessons: [{ index: 2, title: '実験' }],
      reflections: [{ key: 'r:生徒A:2', student: '生徒A', lesson: 2, level: 3, learned: '直進する', question: '', memo: '鏡を使う' }],
      truncated: false
    },
    history: [{ question: '前の質問', answer: '前の答え' }], question: '今回の質問'
  };
  const pending = confirmSend(data, { students: 17, chars: 900 });
  const dialog = document.body.querySelector('dialog');
  assert.match(dialog.textContent, /学習項目 1・問題 1・週 1・授業 1・振り返り 1/);
  assert.match(dialog.textContent, /ここを確かめてください（生徒や先生が書いた文）.*今回の質問.*前の質問.*前の答え.*生徒A.*振り返りの省略.*なし.*数や教材の文（名前は入りません）/s);
  assert.match(dialog.textContent, /項目の記号/);
  assert.doesNotMatch(dialog.textContent, /根拠の鍵|項目の鍵|1年1組|s99-|\d+番/);
  const details = dialog.querySelectorAll('details');
  assert.equal(details.length, 5);
  for (const d of details) {
    const key = d.getAttribute('data-open-key');
    assert.ok(!d.open && key.startsWith('ai-preview:'));
    assert.equal(d.querySelector('summary').dataset.focusKey, key);
    assert.match(d.querySelector('summary').textContent, /（1 件）/);
    assert.doesNotMatch(d.textContent, /今回の質問|前の質問|前の答え|直進する|鏡を使う/);
  }
  function check(value) {
    if (typeof value === 'object') Object.values(value).forEach(check);
    else assert.ok(dialog.textContent.includes(value === false ? 'なし' : value === '' ? '（空欄）' : String(value)), String(value));
  }
  const reflection = dialog.querySelector('.lesson');
  assert.equal(reflection.querySelector('strong').textContent, '生徒A・3 回目の授業（送る番号 2）・自己評価 3');
  assert.deepEqual(reflection.querySelectorAll('div').map(n => n.textContent),
    ['分かったこと　直進する', '疑問　（空欄）', 'メモ　鏡を使う', '項目の記号　r:生徒A:2']);
  const lesson = details.find(d => d.getAttribute('data-open-key') === 'ai-preview:lessons').querySelector('li');
  assert.deepEqual(lesson.querySelectorAll('td').map(n => n.textContent), ['3 回目の授業（送る番号 2）', '実験']);
  const { lessons, reflections, ...rest } = data.context;
  check({ ...data, context: rest });
  assert.notEqual(button(dialog, '送る').getAttribute('class'), 'secondary');
  assert.equal(button(dialog, 'やめる').getAttribute('class'), 'secondary');
  dialog.close();
  assert.equal(await pending, false);
});

test('個別の小窓は授業の日付・名前・記号と空欄も残す', async () => {
  await page();
  const pending = confirmSend({ selfEval: { gap: 'under' }, reflections: [
    { key: 'r:この生徒:0', lesson: 0, date: '2026-12-05', title: '光の実験', level: null, learned: '', question: '', memo: '' }
  ] }, { chars: 200 });
  const dialog = document.body.querySelector('dialog');
  for (const text of ['2026-12-05', '光の実験', 'r:この生徒:0', '自己評価のほうが低い', 'データなし']) assert.ok(dialog.textContent.includes(text), text);
  assert.equal(dialog.textContent.match(/（空欄）/g).length, 3);
  dialog.close();
  await pending;
});

test('AI の根拠から生徒や項目を開き、案を開いた位置にもどる', async t => {
  const root = setupDom();
  document.body = document.createElement('body');
  globalThis.location = { search: '?demo=1', hash: '#/ai' };
  const events = {};
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo(x, y) { this.scrollY = y; } };
  t.mock.method(globalThis, 'setInterval', () => 1);
  await import('../js/main.js?ai-trail');
  await tick();
  const pending = button(root, make).events.click();
  await tick();
  const dialog = document.body.querySelector('dialog');
  await root.querySelector('.reload button').events.click();
  assert.ok(dialog.open);
  button(dialog, '送る').events.click();
  await pending;
  type(root.querySelector('main textarea'), '疑問は？');
  const ask = button(root, show).events.click();
  await tick();
  button(document.body.querySelectorAll('dialog').at(-1), '送る').events.click();
  await ask;
  function follow(link) {
    location.hash = link.getAttribute('href');
    events.hashchange();
  }
  for (const prefix of ['#/student/', '#/concept/']) {
    const answer = root.querySelectorAll('main details').at(-1);
    assert.match(answer.querySelector('summary').textContent, /教材・授業方法の改善案/);
    answer.open = true;
    window.scrollY = 520;
    follow(root.querySelectorAll('main a').find(a => a.getAttribute('href').startsWith(prefix)));
    assert.equal(window.scrollY, 0);
    const back = root.querySelector('main a');
    assert.equal(back.textContent, '← AI の案にもどる');
    follow(back);
    assert.equal(location.hash, '#/ai');
    assert.equal(window.scrollY, 520);
    assert.ok(root.querySelectorAll('main details').at(-1).open);
  }
});
