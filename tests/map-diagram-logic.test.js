import test from 'node:test';
import assert from 'node:assert/strict';
import { columnEdges, edgePath, layoutTree, unitTree } from '../js/map-diagram-logic.js';
import { LINKS } from '../js/map-links.js';
import { UNITS } from '../js/map-data.js';

test('枝分かれした木を親から数え、最初と最後の子の中央に親を置く', () => {
  const children = { a: ['b', 'c'], b: ['d', 'e'], c: ['f'] };
  const { place, cols, rows, count } = layoutTree(['a'], id => children[id] ?? []);
  assert.deepEqual([cols, rows, count], [3, 6, 6]);
  assert.deepEqual(Object.fromEntries(place), {
    a: { col: 0, row: 2, index: 0, up: 0 },
    b: { col: 1, row: 1, index: 1, up: 1 },
    d: { col: 2, row: 0, index: 2, up: 1 },
    e: { col: 2, row: 2, index: 3, up: 2 },
    c: { col: 1, row: 4, index: 4, up: 4 },
    f: { col: 2, row: 4, index: 5, up: 1 }
  });
});

test('森の根や子が重なっても、輪があっても一度だけ置く', () => {
  const children = { a: ['b', 'b'], b: ['a'], c: ['b'] };
  const tree = layoutTree(['a', 'c', 'a'], id => children[id]);
  assert.equal(tree.count, 3);
  assert.equal(tree.rows, 4);
  assert.deepEqual(tree.place.get('c'), { col: 0, row: 2, index: 2, up: 0 });
});

const A = 'light/straight', B = 'light/reflect-law', C = 'light/mirror-image';
const D = 'light/refract-dir', E = 'light/focus';
const link = (from, to) => ({ from, to, kind: 'prereq' });

test('光の世界は光の直進から反射と屈折に分かれる', () => {
  const { roots, childrenOf, extra } = unitTree(LINKS, 'light');
  assert.deepEqual(roots, [A]);
  assert.deepEqual(childrenOf(A), [B, D]);
  assert.deepEqual(childrenOf(B), [C]);
  assert.deepEqual(childrenOf(D), ['light/refract-view', 'light/total-reflect', E]);
  assert.deepEqual(childrenOf(E), ['light/lens-image']);
  assert.deepEqual(extra, []);
});

test('単元内の前提のうち深い順、同じなら教材順で主な前提を選ぶ', () => {
  const tree = unitTree([link(A, B), link(A, D), link(D, C), link(B, C), link(A, E),
    link(C, E), link('space/sp-moon', A), link(A, 'space/sp-moon')], 'light');
  assert.deepEqual(tree.prereqOf(A), []);
  assert.deepEqual(tree.childrenOf(A), [B, D]);
  assert.deepEqual(tree.prereqOf(C), [B, D]);
  assert.deepEqual(tree.prereqOf(E), [C, A]);
  assert.deepEqual(tree.childrenOf(C), [E]);
  assert.deepEqual(tree.extra, [{ from: D, to: C }, { from: A, to: E }]);
});

test('前提が輪になっていても全項目を置ける', () => {
  const tree = unitTree([link(A, B), link(B, A)], 'light');
  assert.equal(layoutTree(tree.roots, tree.childrenOf).count, 8);
  assert.deepEqual(tree.prereqOf(A), [B]);
  assert.deepEqual(tree.prereqOf(B), [A]);
});

test('列の比とすきまから左右のはしを求め、箱の中央を曲線で結ぶ', () => {
  const edges = columnEdges([1, 3], 0.2);
  assert.deepEqual(edges, [{ left: 5, right: 20 }, { left: 40, right: 85 }]);
  assert.equal(edgePath({ col: 0, row: 1 }, { col: 1, row: 4 }, edges), 'M20 2C30 2 30 5 40 5');
});

test('輪を含む木でも同じ列の箱が重ならない', () => {
  const { roots, childrenOf } = unitTree([...LINKS, link(B, A)], 'light');
  const { place } = layoutTree(['unit'], id => id === 'unit' ? roots : childrenOf(id));
  for (const a of place.values()) {
    for (const b of place.values()) {
      if (a !== b && a.col === b.col) assert.ok(Math.abs(a.row - b.row) >= 2);
    }
  }
});

test('列をとびこえる線は途中の箱をよけ、同じ距離なら上のすきまを通る', () => {
  const edges = columnEdges([1, 1, 1, 1], 0.2);
  const a = { col: 0, row: 2 }, b = { col: 3, row: 2 };
  const middle = { col: 1, row: 2 }, offset = { col: 2, row: 1 };
  assert.equal(edgePath(a, b, edges, [a, middle, b]), 'M20 3C25 3 25 2 30 2L70 2C75 2 75 3 80 3');
  assert.equal(edgePath(a, b, edges, [a, middle, offset, b]), 'M20 3C25 3 25 4 30 4L70 4C75 4 75 3 80 3');
  assert.equal(edgePath(a, b, edges, [a, b]), 'M20 3C25 3 25 3 30 3L70 3C75 3 75 3 80 3');
  assert.equal(edgePath(a, b, edges), 'M20 3C50 3 50 3 80 3');
  assert.equal(edgePath(a, middle, edges, [a, middle, b]), 'M20 3C25 3 25 3 30 3');
});

test('全20単元で列をとびこえる点線の横の部分が箱の中を通らない', () => {
  assert.equal(UNITS.length, 20);
  let checked = 0;
  for (const { id } of UNITS) {
    const { roots, childrenOf, extra } = unitTree(LINKS, id);
    const { place, cols } = layoutTree(['unit'], key => key === 'unit' ? roots : childrenOf(key));
    const edges = columnEdges(Array(cols).fill(1), 0.1);
    const boxes = [...place.values()];
    for (const { from, to } of extra) {
      const a = place.get(from), b = place.get(to);
      if (b.col - a.col < 2) continue;
      const path = edgePath(a, b, edges, boxes);
      const match = path.match(/ (\d+)L\S+ (\d+)C/);
      assert.ok(match, path);
      assert.equal(match[1], match[2]);
      const lane = Number(match[1]);
      for (const box of boxes) {
        if (a.col < box.col && box.col < b.col) assert.ok(lane <= box.row || lane >= box.row + 2, id);
      }
      checked++;
    }
  }
  assert.ok(checked > 0);
});

test('箱の一覧が空なら、列をとびこえる線も今までの曲線にする', () => {
  const edges = columnEdges([1, 1, 1], 0.1);
  const a = { col: 0, row: 2 }, b = { col: 2, row: 2 };
  assert.equal(edgePath(a, b, edges, []), edgePath(a, b, edges));
  assert.doesNotMatch(edgePath(a, b, edges, []), /L/);
});
