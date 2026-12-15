import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { analyze } from '../js/analysis.js';
import * as students from '../js/views/students.js';

function page() {
  const root = setupDom();
  const index = { classes: { c: { name: '1組' } }, cloudMap: { unitOf: { u: 'light' } } };
  const classData = {
    members: { a: 1, b: 2, c: 12 }, uids: { a: 'x' }, lessons: { l: { date: '2026-12-15', unitId: 'u' } },
    records: { l: { b: { learned: '<img src=x>', question: '反射が分からない', level: 1 } } }
  };
  const analysis = analyze({ index, classData, unitId: 'light', now: Date.now() });
  analysis.support = [{ sid: 'a', reasons: ['理由の確認'] }];
  const ctx = { state: { classData, analysis } };
  students.render(root, ctx);
  return { root, ctx };
}

test('出席番号の全角入力と絞り込みを組み合わせ、未測定を別に表示する', () => {
  const { root } = page();
  const search = root.querySelector('#student-search');
  const filter = root.querySelector('#student-filter');
  assert.equal(root.querySelectorAll('.student-card').length, 3);
  assert.match(root.textContent, /未測定はデータ不足/);
  search.value = '２番';
  search.events.input();
  assert.equal(root.querySelectorAll('.student-card').length, 2);
  assert.match(root.querySelector('.student-card').textContent, /反射が分からない/);
  assert.equal(root.querySelector('img'), undefined);
  filter.value = 'support';
  filter.events.change();
  assert.equal(root.querySelectorAll('.student-card').length, 0);
  assert.match(root.textContent, /条件に合う生徒はいません/);
  search.value = '';
  search.events.input();
  assert.equal(root.querySelectorAll('.student-card').length, 1);
  assert.match(root.querySelector('.student-card').textContent, /理由の確認/);
});

test('生徒の詳細から戻ると検索条件を復元できる', () => {
  const { root, ctx } = page();
  const search = root.querySelector('#student-search');
  search.value = '１２番'; search.events.input();
  const saved = students.snapshot(root);
  assert.equal(root.querySelector('.student-card a').getAttribute('href'), '#/student/c');
  root.replaceChildren();
  students.render(root, { ...ctx, restore: saved });
  assert.equal(root.querySelector('#student-search').value, '１２番');
  assert.equal(root.querySelectorAll('.student-card').length, 1);
  assert.match(root.querySelector('.student-card').textContent, /12番/);
});
