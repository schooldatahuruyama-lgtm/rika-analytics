import test from 'node:test';
import assert from 'node:assert/strict';
import { CONCEPTS } from '../js/map-data.js';
import { validateNewLink, treeOf, newLinkId } from '../js/map-edit-logic.js';

const [a, b, c, d, e] = CONCEPTS.map(x => x.key);
const link = (from, to, kind = 'prereq') => ({ from, to, kind });

test('マップに無い項目と同じ項目どうしは結べない', () => {
  for (const l of [link('unknown', a), link(a, '')]) {
    assert.deepEqual(validateNewLink([], l), { ok: false, message: '項目を選んでください' });
  }
  assert.deepEqual(validateNewLink([], link(a, a)), { ok: false, message: '同じ項目どうしは結べません' });
});

test('同じつながりは断る。関連だけは逆向きも同じ', () => {
  const links = [link(a, b), link(b, c, 'related'), link(c, d, 'advanced')];
  for (const l of [...links, link(c, b, 'related')]) {
    assert.deepEqual(validateNewLink(links, l), { ok: false, message: 'このつながりは、もうあります' });
  }
  assert.deepEqual(validateNewLink(links, link(d, c, 'advanced')), { ok: true });
});

test('前提を何段でもたどり、新しく輪になるときだけ断る', () => {
  const links = [link(a, b), link(b, c), link(c, d), link(d, e), link(e, a, 'related')];
  assert.deepEqual(validateNewLink(links, link(e, a)), { ok: false, message: '前提が輪になるので結べません' });
  assert.deepEqual(validateNewLink(links, link(e, a, 'advanced')), { ok: true });
  assert.deepEqual(validateNewLink(links, link(a, d)), { ok: true });
  assert.deepEqual(validateNewLink([...links, link(b, a)], link(a, e)), { ok: true });
});

test('学年順、分野と単元は登場順、項目は教材の順。空の単元も残す', () => {
  const x = { id: 'x', grade: 1, field: '物理' }, y = { ...x, id: 'y' };
  const z = { id: 'z', grade: 2, field: '物理' }, w = { id: 'w', grade: 1, field: '化学' };
  const first = { unitId: 'x', order: 0 }, next = { unitId: 'x', order: 1 };
  assert.deepEqual(treeOf([z, x, w, y], [next, first]), [
    { grade: 1, fields: [
      { field: '物理', units: [{ unit: x, concepts: [first, next] }, { unit: y, concepts: [] }] },
      { field: '化学', units: [{ unit: w, concepts: [] }] }
    ] },
    { grade: 2, fields: [{ field: '物理', units: [{ unit: z, concepts: [] }] }] }
  ]);
});

test('先生が足すつながりの鍵は時刻と乱数から作る', () => {
  for (const value of [0, 0.12345678912345678, Number.MIN_VALUE, 1e-7, 0.9999999999999999]) {
    assert.match(newLinkId(Date.now(), value), /^c-[a-z0-9]{1,60}$/);
  }
  assert.notEqual(newLinkId(123, 0.1), newLinkId(123, 0.2));
});
