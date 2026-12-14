import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { lineChart, stackedBar, stackedBarParts, linePoints } from '../js/lib/charts.js';

test('指定の順にすきまなく並べて合計 100%', () => {
  const parts = stackedBarParts({ a: 2, b: 1, c: 4 }, ['c', 'a', 'b']);
  assert.deepEqual(parts.map(p => p.id), ['c', 'a', 'b']);
  let x = 0;
  for (const p of parts) {
    assert.equal(p.x, x);
    x += p.width;
  }
  assert.equal(x, 100);
  assert.deepEqual(stackedBarParts({ a: 1, b: 3 }, ['a', 'b'])[0], { id: 'a', x: 0, width: 25 });
});

test('全員 0 のときは幅 0', () => {
  assert.deepEqual(stackedBarParts({ a: 0 }, ['a', 'b']), [
    { id: 'a', x: 0, width: 0 }, { id: 'b', x: 0, width: 0 }
  ]);
});

test('折れ線は未測定の位置を空け、線ごとに改行する', () => {
  assert.equal(linePoints([0, 50, null, 100, 25], 80, 40), '0,40 20,20\n60,0 80,30');
  assert.equal(linePoints([null, 50, null], 80, 40), '40,20');
  assert.equal(linePoints([null], 80, 40), '');
  assert.equal(linePoints([100], 80, 40), '0,0');
});

test('折れ線と点には決まった色のクラスだけを使う', () => {
  setupDom();
  for (const color of ['main', 'sub', 'url(https://example.invalid)', 'constructor']) {
    const svg = lineChart([{ values: [1, 2], color }], ['a', 'b']);
    for (const tag of ['polyline', 'circle']) {
      const node = svg.querySelector(tag);
      assert.equal(node.getAttribute('class'), color === 'sub' ? 'line-sub' : 'line-main');
      assert.ok(![...node.attrs.values()].includes('url(https://example.invalid)'));
    }
  }
});

test('折れ線に横線と目もり、測定ずみの点の値を出す', () => {
  setupDom();
  const svg = lineChart([100, null, 37], ['a', 'b', 'c']);
  assert.equal(svg.getAttribute('aria-label'), 'a 100、b 未測定、c 37');
  assert.equal(svg.querySelectorAll('line').length, 3);
  assert.deepEqual(svg.querySelectorAll('text').map(n => n.textContent).sort(),
    ['0', '50', '100', '100', '37', 'a', 'b', 'c'].sort());
});

test('分布の読み上げは既定で人、週の集計では件', () => {
  setupDom();
  const counts = { none: 2 };
  assert.match(stackedBar(counts).getAttribute('aria-label'), /未理解 2 人/);
  assert.match(stackedBar(counts, { unit: '件' }).getAttribute('aria-label'), /未理解 2 件/);
});
