import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { analyze } from '../js/analysis.js';
import { DEMO } from '../js/demo/demo-data.js';
import * as student from '../js/views/student.js';
import * as concept from '../js/views/concept.js';
import * as growth from '../js/views/growth.js';

const memo = '<img src=x>\n' + '文'.repeat(120);
const index = { classes: { c: { name: '1組' } }, cloudMap: { unitOf: { u: 'light' } } };
const classData = {
  members: { a: 1, b: 2 }, uids: { a: 'x' }, names: { a: '非表示の氏名' },
  lessons: { l: { date: '2026-11-20', unitId: 'u' } },
  records: { l: { a: { memo, learned: '文'.repeat(120), name: '非表示の氏名' } } },
  logs: { a: { entries: Array.from({ length: 61 }, (_, i) => ({
    at: '2026-11-20T00:00:00Z', problemId: 'p' + i, correct: false,
    conceptId: ['reflect-law', 'mirror-image', 'focus', 'lens-image'][i % 4]
  })) } }
};

function render(view, params, unitId = 'light') {
  const root = setupDom();
  const loadedAt = new Date(2026, 10, 22).getTime();
  const analysis = analyze({ classData, index, unitId, now: loadedAt });
  view.render(root, { state: { classData, index, classId: 'c', analysis, loadedAt }, route: { params } });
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
  assert.equal(root.querySelectorAll('details').length, 1);
  assert.equal(root.querySelector('details .note').textContent, memo);
  assert.ok(!root.querySelector('img'));
  const more = root.querySelector('button');
  for (const count of [30, 60, 61]) {
    assert.equal(root.querySelectorAll('.answers tbody tr').length, count);
    assert.equal(more.hidden, count === 61);
    if (!more.hidden) more.events.click();
  }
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
  assert.ok(rows.includes('データ不足　1 人2番'));
  assert.match(root.querySelector('.distribution small').textContent, /未測定 .* 人/);
  assert.ok(root.querySelectorAll('a').every(n => n.dataset.focusKey));
});

test('生徒と成長の画面で折れ線グラフだけを横に動かせるように包む', () => {
  for (const root of [render(student, { sid: 'a' }), render(growth)]) {
    assert.ok(root.querySelector('.chart-scroll .line-chart'));
    assert.ok(!root.querySelector('.chart-scroll .legend'));
  }
});

test('成長と定着に週の人数と測定ずみの人数を出す', () => {
  const root = render(growth);
  assert.match(root.querySelector('.week small').textContent, /未測定 12 人/);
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
  root.querySelector('main button').events.click();
  const shown = root.querySelector('.answers tbody').childElementCount;
  window.scrollY = 240;
  const before = root.querySelector('details');
  before.open = true;
  before.querySelector('summary').focus();
  await refresh();
  const after = root.querySelector('details');
  assert.notEqual(before, after);
  assert.ok(after.open);
  assert.equal(document.activeElement, after.querySelector('summary'));
  assert.equal(document.activeElement.dataset.focusKey, 'note:lesson0:memo');
  assert.equal(window.scrollY, 240);
  assert.equal(root.querySelector('.answers tbody').childElementCount, shown);
});
