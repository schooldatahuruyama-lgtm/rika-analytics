import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { createTrail } from '../js/trail.js';

const page = { hash: '#/ai', y: 420, open: new Set(['ai:class:reviewquestions']) };
const student = { hash: '#/student/a', y: 50, open: new Set() };

test('進んだときだけ積み、となりの生徒からも元の場所と開閉に戻る', () => {
  const trail = createTrail();
  assert.equal(trail.move(page, student.hash), null);
  assert.equal(trail.last(), page);
  assert.equal(trail.move(student, '#/student/b'), null);
  assert.equal(trail.last(), page);
  assert.deepEqual(trail.move({ ...student, hash: '#/student/b' }, page.hash), page);
  assert.equal(trail.last(), null);
});

test('上限をこえたら古い順に忘れる', () => {
  const trail = createTrail();
  assert.equal(CONFIG.view.backMax, 20);
  const hash = i => '#/concept/light/' + i;
  for (let i = 0; i <= CONFIG.view.backMax; i++) trail.move({ ...page, hash: hash(i) }, hash(i + 1));
  for (let i = CONFIG.view.backMax; i > 0; i--) assert.equal(trail.move({ hash: hash(i + 1) }, hash(i)).hash, hash(i));
  assert.equal(trail.last(), null);
});

test('マップの中では単元や項目を移っても来た道を積まない', () => {
  const trail = createTrail();
  trail.move(page, '#/map');
  let hash = '#/map';
  for (const next of ['#/map/light', '#/map/light/straight', '#/map/sound', '#/map']) {
    assert.equal(trail.move({ hash }, next), null);
    assert.equal(trail.last(), page);
    hash = next;
  }
});
