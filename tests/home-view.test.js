import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { analyze } from '../js/analysis.js';
import * as home from '../js/views/home.js';
import * as shell from '../js/views/shell.js';
import * as login from '../js/views/login.js';

const name = '<img src=x>';
const index = { classes: { c: { year: 2026, name } }, units: { u: { name } } };
const classData = {
  members: { a: 1, b: 2, c: 3 }, uids: { c: 'x' }, uidErrors: { a: 'offline' },
  lessons: { l: { unitId: 'u' } },
  logs: { c: { bad: 1, entries: [{ conceptId: 'extra', problemId: 'p', at: '2026-01-01T00:00:00Z', correct: false }] } }
};

function render(unitId) {
  const root = setupDom();
  const analysis = analyze({ classData, index, unitId, now: Date.now() });
  home.render(root, { state: { classData, analysis } });
  return root;
}

test('解答なしの案内とヒートマップを出し、未利用と取得失敗を分ける', () => {
  const root = render('light');
  assert.match(root.textContent, /この単元には、まだ解答のデータがありません。/);
  assert.ok(root.querySelector('.heatmap'));
  const rows = root.querySelectorAll('.insight').map(n => n.textContent);
  assert.ok(rows.includes('生徒の情報を読みこめませんでした1番'));
  assert.ok(rows.includes('理科クエストを使っていません2番'));
});

test('教材がなくても単元によらない注意を残し、単元名は文字で出す', () => {
  const root = render('empty');
  for (const label of ['教材がまだありません', 'マップに無い項目', '結べない単元', name, '読めなかった記録', '理科クエストを使っていません']) {
    assert.ok(root.textContent.includes(label), label);
  }
  assert.ok(!root.querySelector('img'));
  assert.ok(!root.textContent.includes('要支援の候補'));
  assert.equal(root.querySelectorAll('a').every(a => a.getAttribute('href').startsWith('#/')), true);
});

test('読みこみ中も年度と組を選べ、組名は文字で出す', () => {
  const root = setupDom();
  const state = { index, classData, status: 'ready', refreshing: true, years: [2026], year: 2026, classId: 'c', notices: [] };
  shell.render(root, { state, store: { refresh() {} }, route: {}, source: {} });
  assert.ok(root.querySelector('#class').textContent.includes(name));
  assert.ok(!root.querySelector('img'));
  assert.ok(!root.querySelector('#year').disabled && !root.querySelector('#class').disabled);
  assert.match(root.textContent, /読みこみ中…/);
});

test('ログイン画面に消去失敗を出す', () => {
  const root = setupDom();
  login.render(root, { state: { status: 'signed-out', notices: ['消去失敗'] } });
  assert.match(root.textContent, /消去失敗/);
});

test('更新時にスクロールと操作位置を戻し、小窓の閉じるボタンを保つ', async t => {
  const root = setupDom();
  globalThis.location = { search: '?demo=1', hash: '#/' };
  globalThis.window = { addEventListener() {}, scrollTo(x, y) { this.scrollY = y; } };
  let refresh;
  t.mock.method(globalThis, 'setInterval', fn => { refresh = fn; return 1; });
  await import('../js/main.js');
  await new Promise(resolve => setImmediate(resolve));
  window.scrollY = 240;
  root.querySelector('.heatmap').scrollLeft = 60;
  root.querySelector('.heatmap').scrollTop = 120;
  const cell = () => root.querySelector('.heatmap button');
  cell().focus();
  await refresh();
  assert.ok(document.activeElement === cell());
  assert.deepEqual(cell().options, { preventScroll: true });
  assert.equal(window.scrollY, 240);
  assert.equal(root.querySelector('.heatmap').scrollLeft, 60);
  assert.equal(root.querySelector('.heatmap').scrollTop, 120);
  cell().events.click();
  const close = root.querySelector('dialog button');
  await refresh();
  assert.ok(root.querySelector('dialog').open);
  assert.ok(root.querySelector('dialog button') === close && document.activeElement === close);
  close.events.click();
  assert.ok(!root.querySelector('dialog').open);
  assert.ok(document.activeElement === cell());
});

test('画面下の取り置き消去は確認してから行う', t => {
  const root = setupDom();
  const state = { index, classData, status: 'ready', years: [2026], year: 2026, classId: 'c', notices: [] };
  let calls = 0;
  shell.render(root, { state, store: { clearLocal() { calls++; } }, route: {}, source: {} });
  const button = root.querySelector('footer button');
  assert.equal(button.dataset.focusKey, 'clear-local');
  assert.equal(button.textContent, 'この端末のデータを消す');
  const old = globalThis.confirm;
  t.after(() => { globalThis.confirm = old; });
  for (const ok of [false, true]) {
    globalThis.confirm = message => {
      assert.equal(message, 'この端末に取り置いた記録とこのタブの手書きメモを消しますか？（元の記録は消えません）');
      return ok;
    };
    button.events.click();
    assert.equal(calls, Number(ok));
  }
});

test('弱い項目と支援の候補を順に絞り、理由と人数を添える', () => {
  const root = setupDom();
  const data = { members: { a: 1 }, uids: { a: 'x' } };
  const a = analyze({ classData: data, index, unitId: 'light', now: Date.now() });
  a.weak = a.concepts.map((c, i) => ({ ...c, understoodRate: i }));
  Object.assign(a.distribution[a.weak[0].key], { none: 2, partial: 1, unmeasured: 3 });
  a.support = Array.from({ length: 7 }, (_, i) => ({ sid: 's' + i, label: i + 1 + '番', reasons: ['理由甲', '理由乙'] }));
  a.selfEval.a.gap = 'over';
  home.render(root, { state: { classData: data, analysis: a } });
  const [weak, support, gaps, many] = root.querySelectorAll('.insight');
  assert.equal(weak.querySelectorAll('a').length, 3);
  assert.match(weak.querySelector('.lead').textContent, /理解以上 0%.*未理解 2 人・部分理解 1 人・未測定 3 人/);
  assert.doesNotMatch(weak.textContent, / 0 人/);
  const more = support.querySelector('details');
  assert.equal(more.getAttribute('data-open-key'), 'support-more');
  assert.equal(more.querySelector('summary').textContent, '残り 2 人を見る');
  assert.equal(more.querySelector('summary').dataset.focusKey, 'support-more');
  assert.deepEqual(more.querySelectorAll('a').map(n => n.textContent), ['6番', '7番']);
  assert.equal(support.querySelectorAll('a').length, 7);
  assert.equal(support.textContent.match(/理由甲。理由乙/g).length, 7);
  assert.match(gaps.textContent, /（自己評価のほうが高い）/);
  assert.match(many.textContent, /データ不足です。未理解ではありません/);
  assert.ok(!root.querySelector('.dashboard').textContent.includes('記録と設定の確認'));
  assert.equal(root.querySelector('.heatmap-panel').querySelector('h2').textContent, '生徒 × 学習項目');
  assert.equal(root.querySelectorAll('.metric').length, 3);
});

test('記録と設定だけを末尾にまとめ、教材が無い時も読みこみ失敗は上に残す', () => {
  for (const unit of ['light', 'empty']) {
    const root = render(unit);
    const records = root.querySelectorAll('section').at(-1).querySelector('details');
    assert.equal(records.getAttribute('data-open-key'), 'records');
    assert.equal(records.querySelector('summary').dataset.focusKey, 'records');
    assert.equal(records.querySelector('summary').textContent, '記録と設定の確認（4 件）');
    assert.deepEqual(records.querySelectorAll('strong').map(n => n.textContent),
      ['理科クエストを使っていません', 'マップに無い項目', '結べない単元', '読めなかった記録']);
    assert.match(root.querySelector('.insights').textContent, /読みこめませんでした/);
  }
});

test('上の欄に読み直すボタンとナビを出し、練習の帯を短くする', () => {
  const root = setupDom();
  const state = { index, classData, status: 'ready', years: [2026], year: 2026, classId: 'c', notices: [] };
  shell.render(root, { state, store: { refresh() {} }, route: {}, source: { demo: true } });
  assert.equal(root.querySelector('header button').textContent, '読み直す');
  for (const area of ['header', 'footer']) assert.equal(root.querySelector(area + ' button').getAttribute('class'), 'secondary');
  assert.equal(root.querySelector('.demo').textContent, '練習モード（架空のデータ）');
  assert.deepEqual(root.querySelectorAll('nav a').map(n => n.textContent), ['授業ホーム', '生徒別分析', '成長と定着', '学習内容マップ', '準備メモ']);
});
