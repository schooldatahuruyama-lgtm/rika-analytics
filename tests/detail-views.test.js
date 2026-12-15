import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { CONFIG } from '../js/config.js';
import { analyze } from '../js/analysis.js';
import { DEMO } from '../js/demo/demo-data.js';
import * as student from '../js/views/student.js';
import * as concept from '../js/views/concept.js';
import * as growth from '../js/views/growth.js';

const memo = '<img src=x>\n' + '文'.repeat(120);
const index = { classes: { c: { name: '1組' } }, cloudMap: { unitOf: { u: 'light' } } };
const classData = {
  members: { a: 1, b: 2 }, uids: { a: 'x' }, names: { a: '非表示の氏名' },
  lessons: { l: { date: '2026-11-20', unitId: 'u' }, empty: { date: '2026-11-21', unitId: 'u' } },
  records: { empty: { a: { level: 4, learned: '　' } }, l: { a: { memo, learned: '文'.repeat(120), name: '非表示の氏名' } } },
  logs: { a: { entries: Array.from({ length: 61 }, (_, i) => ({
    at: '2026-11-20T00:00:00Z', problemId: 'p' + i, correct: false,
    conceptId: ['reflect-law', 'mirror-image', 'focus', 'lens-image'][i % 4]
  })) } }
};

function render(view, params, unitId = 'light', back = null, data = classData) {
  const root = setupDom();
  const loadedAt = new Date(2026, 10, 22).getTime();
  const analysis = analyze({ classData: data, index, unitId, now: loadedAt });
  view.render(root, { back, state: { classData: data, index, classId: 'c', analysis, loadedAt }, route: { params } });
  assert.doesNotMatch(root.textContent, /非表示の氏名/);
  return root;
}

test('名簿外やマップ外の住所には案内を出す', () => {
  for (const id of ['missing', 'constructor']) {
    assert.match(render(student, { sid: id }).textContent, /このクラスにいません/);
    assert.match(render(concept, { unitId: 'light', conceptId: id }).textContent, /マップにありません/);
  }
});

test('生徒の記述は文字のまま表示し、解答は30件ずつ増やす', () => {
  const root = render(student, { sid: 'a' });
  assert.match(root.querySelector('h2').textContent, /1番　a/);
  assert.equal(root.querySelectorAll('.lesson details').length, 1);
  assert.equal(root.querySelector('details .note').textContent, memo);
  assert.ok(!root.querySelector('img'));
  assert.match(root.textContent, /解答の一覧（全 61 件）/);
  const more = root.querySelectorAll('button').find(b => b.dataset.focusKey === 'answers-more');
  for (const count of [5, 35, 61]) {
    assert.equal(root.querySelectorAll('.answers tbody tr').length, count);
    assert.equal(more.hidden, count === 61);
    if (!more.hidden) {
      assert.equal(more.textContent, `もっと見る（残り ${61 - count} 件）`);
      more.events.click();
    }
  }
});

test('解答が上限に届いたら全件とせず、新しい順の表示範囲を出す', () => {
  const max = CONFIG.detail.maxAnswers;
  const entries = Array.from({ length: max + 1 }, (_, i) => ({ ...classData.logs.a.entries[0], problemId: 'p' + i }));
  const root = render(student, { sid: 'a' }, 'light', null, { ...classData, logs: { a: { entries } } });
  assert.ok(root.querySelectorAll('h2').some(h => h.textContent === `解答の一覧（新しい順に ${max} 件まで）`));
});

test('月日と点を離し、未測定の前提を言い切らずに案内する', () => {
  const root = render(student, { sid: 'a' });
  assert.ok(root.querySelectorAll('.legend span').some(n => n.textContent === '11/22　0 点'));
  assert.match(root.textContent, /再確認してみてください。.*つまずきに関係している可能性があります。/);
  assert.match(root.textContent, /（まだ測定できていません）/);
  for (const tag of ['a', 'summary', 'button']) assert.ok(root.querySelectorAll(tag).every(n => n.dataset.focusKey));
});

test('別単元の項目でもデータ不足と未理解を分け、つながりの人数を出す', () => {
  const root = render(concept, { unitId: 'light', conceptId: 'reflect-law' }, 'force');
  const rows = root.querySelectorAll('.insight').map(n => n.textContent);
  assert.ok(rows.includes('未理解　1 人1番'));
  assert.ok(rows.some(row => row.includes('未測定　1 人') && row.includes('2番')));
  assert.equal(root.querySelector('.insight small').textContent, '未理解ではありません');
  assert.match(root.querySelector('.distribution small').textContent, /未測定 .* 人/);
  assert.ok(root.querySelectorAll('a').every(n => n.dataset.focusKey));
});

test('生徒と成長の画面で折れ線グラフだけを横に動かせるように包む', () => {
  for (const root of [render(student, { sid: 'a' }), render(growth)]) {
    assert.ok(root.querySelector('.chart-scroll .line-chart'));
    assert.ok(!root.querySelector('.chart-scroll .legend'));
  }
});

test('成長と定着に週の件数と測定ずみの人数を出す', () => {
  const root = render(growth);
  assert.match(root.textContent, /週ごとの段階の数生徒 2 人 × 学習項目 8 個 ＝ 16 件を、段階ごとに数えています。/);
  assert.match(root.querySelector('.week small').textContent, /未測定 12 件/);
  assert.match(root.textContent, /測定ずみ 1 人中 0 人/);
  assert.match(root.textContent, /データ不足/);
  assert.ok(root.querySelectorAll('a').every(n => n.dataset.focusKey));
});

test('自動更新で開いたメモと操作位置、解答の件数を保つ', async t => {
  const root = setupDom();
  const row = DEMO.classes.class1.records.lesson0['s99-001'];
  const original = row.memo;
  row.memo = memo;
  t.after(() => { row.memo = original; });
  globalThis.location = { search: '?demo=1', hash: '#/student/s99-001' };
  globalThis.window = { addEventListener() {}, scrollTo(x, y) { this.scrollY = y; } };
  let refresh;
  t.mock.method(globalThis, 'setInterval', fn => { refresh = fn; return 1; });
  await import('../js/main.js?detail');
  await new Promise(resolve => setImmediate(resolve));
  root.querySelector('#lesson').events.change({ target: { value: 'lesson0' } });
  root.querySelectorAll('button').find(b => b.dataset.focusKey === 'answers-more').events.click();
  const shown = root.querySelector('.answers tbody').childElementCount;
  window.scrollY = 240;
  const before = root.querySelector('.lesson details');
  root.querySelectorAll('.evidence')[1].open = true;
  before.open = true;
  before.querySelector('summary').focus();
  await refresh();
  const after = root.querySelector('.lesson details');
  assert.notEqual(before, after);
  assert.ok(after.open);
  const [first, second] = root.querySelectorAll('.evidence');
  assert.ok(!first.open && second.open);
  assert.equal(document.activeElement, after.querySelector('summary'));
  assert.equal(document.activeElement.dataset.focusKey, 'note:lesson0:memo');
  assert.equal(window.scrollY, 240);
  assert.equal(root.querySelector('.answers tbody').childElementCount, shown);
});

test('判定の根拠は項目ごとに閉じ、項目へのリンクは中に置く', () => {
  const root = render(student, { sid: 'a' });
  assert.match(root.textContent, /単元の点 0 点（解答から計算）　自己評価の平均 100 点/);
  assert.match(root.textContent, /項目を押すと、判定の根拠が出ます。/);
  const items = root.querySelectorAll('details').filter(d => d.getAttribute('data-open-key').startsWith('evidence:'));
  assert.equal(items.length, 8);
  for (const d of items) {
    const summary = d.querySelector('summary');
    assert.ok(!d.open && !summary.querySelector('a') && summary.querySelector('.stage-cell'));
    assert.equal(summary.dataset.focusKey, d.getAttribute('data-open-key'));
    assert.equal(d.querySelector('a').textContent, 'この項目のクラスの様子を見る');
    assert.equal(d.querySelector('a').dataset.focusKey, summary.dataset.focusKey.replace('evidence:', 'concept:'));
  }
});

test('振り返りは記入した欄だけ出し、全部空なら記入なしを一度だけ出す', () => {
  const [empty, partial] = render(student, { sid: 'a' }).querySelectorAll('.lesson');
  assert.match(empty.querySelector('h3').textContent, /2026-11-21/);
  assert.equal(empty.textContent, empty.querySelector('h3').textContent + '記入なし');
  assert.equal(partial.querySelectorAll('.note').length, 2);
  assert.doesNotMatch(partial.textContent, /疑問|記入なし/);
  assert.match(partial.querySelector('h3').textContent, /自己評価 —/);
});

test('分布の次に段階別の生徒を出し、問題は先頭だけを見せる', () => {
  const root = render(concept, { unitId: 'light', conceptId: 'reflect-law' });
  const sections = root.querySelectorAll('section');
  assert.match(sections[0].textContent, /クラスの分布/);
  assert.deepEqual(sections.slice(1).map(n => n.querySelector('h2').textContent),
    ['段階ごとの生徒', '問題ごとの 1 回目の正答率', 'つながりのある項目']);
  const problems = sections[2];
  assert.equal(problems.querySelector('tbody').childElementCount, 5);
  const more = problems.querySelector('details');
  assert.equal(more.getAttribute('data-open-key'), 'problems-more');
  assert.equal(more.querySelector('summary').dataset.focusKey, 'problems-more');
  assert.equal(more.querySelector('summary').textContent, '残り 11 問を見る');
  assert.equal(more.querySelector('tbody').childElementCount, 11);
});

test('振り返りとAIを先に置き、ボタンで各欄の見出しに移る', () => {
  const root = render(student, { sid: 'a' });
  const sections = root.querySelectorAll('section');
  assert.deepEqual(sections.slice(1).map(s => s.querySelector('h2').textContent), [
    '授業ごとの振り返り', 'AI の案', '学習項目ごとの判定と根拠', '単元の点の移り変わり', '解答の一覧（全 61 件）', '再確認の候補'
  ]);
  assert.match(root.textContent, /未理解　0 点/);
  const buttons = sections[0].querySelectorAll('.jump button');
  assert.deepEqual(buttons.map(b => b.textContent), ['振り返り', 'AI の案', '判定と根拠', '点の移り変わり', '解答']);
  buttons.forEach((button, i) => {
    const section = sections[i + 1];
    let options;
    section.scrollIntoView = value => { options = value; };
    assert.equal(button.dataset.focusKey, 'jump:' + button.textContent);
    button.events.click();
    assert.deepEqual(options, { block: 'start' });
    assert.equal(document.activeElement, section.querySelector('h2'));
    assert.equal(document.activeElement.getAttribute('tabindex'), '-1');
  });
});

test('生徒と項目の先頭には来た道かホームへのリンクがある', () => {
  for (const [view, params] of [[student, { sid: 'a' }], [concept, { unitId: 'light', conceptId: 'straight' }]]) {
    const home = render(view, params).querySelector('a');
    assert.equal(home.textContent, '← ホーム');
    assert.equal(home.getAttribute('href'), '#/');
    const back = render(view, params, 'light', { hash: '#/ai', label: 'AI の案' }).querySelector('a');
    assert.equal(back.textContent, '← AI の案にもどる');
    assert.equal(back.getAttribute('href'), '#/ai');
    assert.equal(back.dataset.focusKey, 'nav:back');
  }
});

test('もどると開閉と位置が戻り、ナビとクラス変更で来た道を忘れる', async t => {
  const root = setupDom();
  globalThis.location = { search: '?demo=1', hash: '' };
  const events = {};
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo(x, y) { this.scrollY = y; } };
  t.mock.method(globalThis, 'setInterval', () => 1);
  await import('../js/main.js?trail');
  await new Promise(resolve => setImmediate(resolve));
  function go(hash) {
    location.hash = hash;
    events.hashchange();
  }
  const back = () => root.querySelector('main a');
  root.querySelector('details').open = true;
  window.scrollY = 370;
  go('#/student/s99-001');
  assert.equal(window.scrollY, 0);
  assert.equal(back().textContent, '← ホームにもどる');
  go(back().getAttribute('href'));
  assert.equal(window.scrollY, 370);
  assert.ok(root.querySelector('details').open);
  go('#/student/s99-001');
  root.querySelector('nav a').events.click({});
  go('#/');
  assert.equal(window.scrollY, 0);
  assert.ok(!root.querySelector('details').open);
  go('#/student/s99-001');
  await root.querySelector('#class').events.change({ target: { value: 'class2' } });
  assert.equal(back().textContent, '← ホーム');
});

test('解答を追加して項目へ進んでもどると、件数と位置が戻る', async t => {
  const root = setupDom();
  globalThis.location = { search: '?demo=1', hash: '#/student/s99-001' };
  const events = {};
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo(x, y) { this.scrollY = y; } };
  t.mock.method(globalThis, 'setInterval', () => 1);
  await import('../js/main.js?answers');
  await new Promise(resolve => setImmediate(resolve));
  function follow(link) {
    location.hash = link.getAttribute('href');
    events.hashchange();
  }
  root.querySelectorAll('button').find(b => b.dataset.focusKey === 'answers-more').events.click();
  assert.equal(root.querySelector('.answers tbody').childElementCount, 33);
  const evidence = root.querySelector('.evidence');
  evidence.open = true;
  window.scrollY = 830;
  follow(evidence.querySelector('a'));
  assert.equal(window.scrollY, 0);
  follow(root.querySelector('main a'));
  assert.equal(root.querySelector('.answers tbody').childElementCount, 33);
  assert.ok(root.querySelector('.evidence').open);
  assert.equal(window.scrollY, 830);
});

test('単元・年度・再ログイン・別タブの先生の変更で来た道と開閉と位置を忘れる', async t => {
  const root = setupDom();
  const events = {};
  globalThis.location = { search: '', hash: '#/student/a' };
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo(x, y) { this.scrollY = y; } };
  let uid = 'teacher';
  globalThis.localStorage = { getItem: () => uid && JSON.stringify({ uid, refreshToken: 'test' }) };
  globalThis.indexedDB = null;
  t.after(() => {
    delete globalThis.localStorage;
    delete globalThis.indexedDB;
  });
  t.mock.method(globalThis, 'setInterval', () => 1);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    if (options.method === 'POST') return Response.json({ user_id: uid, id_token: 'test', expires_in: 3600 });
    if (path.startsWith('/teacherList/')) return Response.json(true);
    if (path === '/classes.json') return Response.json({ c: { name: '1組', year: 2026 }, d: { name: '1組', year: 2025 } });
    if (path.startsWith('/members/')) return Response.json({ a: 1 });
    if (path === '/rika/classUnit.json') return Response.json({ c: 'light', d: 'light' });
    return Response.json({});
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  await import('../js/main.js?session-trail');
  await tick();
  function go(hash) {
    location.hash = hash;
    events.hashchange();
  }
  async function login(next) {
    uid = next;
    events.storage({ key: CONFIG.auth.key, newValue: localStorage.getItem(CONFIG.auth.key) });
    await tick();
  }
  for (const change of ['unit', 'year', 'login', 'storage']) {
    root.querySelector('nav a').events.click({});
    go('#/');
    const records = () => root.querySelectorAll('details').find(d => d.getAttribute('data-open-key') === 'records');
    records().open = true;
    window.scrollY = 390;
    go('#/student/a');
    assert.match(root.querySelector('main a').textContent, /にもどる/);
    if (change === 'login') {
      await login(null);
      assert.ok(root.querySelector('.login'));
      await login('teacher');
    } else if (change === 'storage') await login('other');
    else {
      const value = change === 'unit' ? 'force' : '2025';
      await root.querySelector('#' + change).events.change({ target: { value } });
      assert.equal(String(root.querySelector('#' + change).value), value);
    }
    assert.equal(root.querySelector('main a').textContent, '← ホーム', change);
    go('#/');
    assert.equal(window.scrollY, 0, change);
    assert.ok(!records().open, change);
  }
});
