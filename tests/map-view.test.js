import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { render } from '../js/views/map.js';
import { parseRoute } from '../js/router.js';
import { createStore } from '../js/store.js';
import { analyze } from '../js/analysis.js';
import { mapActions } from '../js/repo.js';
import { LINKS } from '../js/map-links.js';
import { conceptByKey, unitById } from '../js/map-data.js';

const first = LINKS.find(l => l.kind === 'prereq');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function setup(ids = ['外'], mapWritable = true) {
  const root = setupDom();
  const cloudMap = { links: {}, removed: {}, unitOf: {} };
  const writes = [];
  const source = {
    async loadIndex() {
      return { classes: { c: { name: '1組', year: 2026 } }, units: {}, classUnit: {},
        mapWritable, cloudMap: structuredClone(cloudMap) };
    },
    async loadClass() { return { lessons: ids.map(unitId => ({ unitId })) }; },
    ...mapActions((group, id, value) => {
      writes.push([group, id, value]);
      if (value === null) delete cloudMap[group][id];
      else cloudMap[group][id] = value;
    }, Date.now)
  };
  const store = createStore({ source, analyze, now: Date.now });
  await store.refresh();
  const ctx = { store, source, state: store.state, route: parseRoute('#/map/' + first.to) };
  const draw = () => render(root, ctx);
  store.subscribe(state => { if (!state.refreshing) draw(); });
  draw();
  const select = () => root.querySelector('tbody select');
  function change() {
    const field = select();
    field.value = 'light';
    field.events.change();
  }
  return { root, ctx, draw, select, change, writes, cloudMap };
}

test('保存中に描き直しても二重保存せず、今の画面に失敗を出す', async () => {
  const { root, ctx, draw, change, select } = await setup();
  let calls = 0, fail;
  ctx.source.setUnitOf = () => new Promise((_, reject) => { calls++; fail = reject; });
  change();
  draw();
  assert.equal(root.querySelector('fieldset').disabled, true);
  change();
  assert.equal(calls, 1);
  fail(new Error());
  await tick();
  assert.equal(select().value, '');
  assert.equal(root.querySelector('fieldset').disabled, false);
  assert.ok(root.querySelectorAll('.notices').some(n => n.getAttribute('role') === 'alert' && /保存できません/.test(n.textContent)));
  draw();
  assert.match(root.textContent, /保存できません/);
});

test('保存に使えない単元には選択欄を出さない', async () => {
  const { root, select, writes } = await setup(['', 'a/b', 123]);
  assert.equal(select(), undefined);
  assert.match(root.textContent, /この単元の ID は保存に使えません/);
  assert.deepEqual(writes, []);
});

test('一覧にない授業の単元も対応後に選び直せる', async () => {
  const { root, select, change } = await setup();
  assert.match(select().textContent, /対応が決まっていません/);
  assert.doesNotMatch(select().textContent, /自動/);
  change();
  await tick();
  assert.equal(select().value, 'light');
  assert.ok(root.querySelectorAll('.notices').some(n => n.getAttribute('role') === 'status' && /保存しました/.test(n.textContent)));
});

test('保存後の読みこみ失敗から一覧を取り直すまで編集を止める', async () => {
  const { root, ctx, change, writes } = await setup();
  const load = ctx.source.loadIndex;
  ctx.source.loadIndex = async () => { throw new Error(); };
  change();
  await tick();
  assert.match(root.textContent, /保存しましたが、新しい結果を読みこめませんでした。「読み直す」を押してください。/);
  await ctx.store.selectClass('c');
  assert.equal(root.querySelector('fieldset').disabled, true);
  change();
  assert.equal(writes.length, 1);
  ctx.source.loadIndex = load;
  await ctx.store.refresh();
  assert.equal(root.querySelector('fieldset').disabled, false);
  assert.doesNotMatch(root.textContent, /新しい結果/);
});

test('消すボタンの名前と移動先、組みこみを消して足し直す操作', async t => {
  const { root, cloudMap } = await setup();
  const old = globalThis.confirm;
  globalThis.confirm = () => true;
  t.after(() => { globalThis.confirm = old; });
  const other = conceptByKey(first.from);
  const name = unitById(other.unitId).title + ' ' + other.title + ' とのつながりを消す';
  const button = root.querySelectorAll('button').find(b => b.getAttribute('aria-label') === name);
  assert.ok(button?.dataset.focusKey);
  button.events.click();
  await tick();
  assert.equal(button.getAttribute('class'), 'secondary');
  assert.equal(cloudMap.removed[first.id], true);
  assert.equal(document.activeElement.textContent, '前提');
  const [kind, unit, target] = root.querySelectorAll('.map-add select');
  const add = root.querySelector('.map-add button');
  for (const node of [kind, unit, target, add]) assert.ok(node.dataset.focusKey);
  kind.value = first.kind;
  unit.value = other.unitId;
  unit.events.change();
  target.value = first.from;
  add.events.click();
  await tick();
  assert.deepEqual(cloudMap.removed, {});
  assert.deepEqual(cloudMap.links, {});
  assert.ok(root.querySelectorAll('button').some(b => b.getAttribute('aria-label') === name));
});

test('読み取り専用では案内を出し、保存を呼ばない', async () => {
  const { root, change, writes } = await setup(['外'], false);
  assert.match(root.textContent, /マップを直すには/);
  assert.equal(root.querySelector('fieldset').disabled, true);
  change();
  assert.deepEqual(writes, []);
});

test('知らない住所や継承した名前を項目・対応として使わない', async () => {
  const { root, ctx, draw, select } = await setup(['constructor', '__proto__']);
  for (const path of ['constructor/x', '__proto__/x', 'light/missing']) {
    ctx.route = parseRoute('#/map/' + path);
    draw();
    assert.match(root.textContent, /この項目は、マップにありません/);
    assert.equal(select().value, '');
  }
});

test('年度の合う一覧と授業の単元を合わせ、手動から自動に戻せる', async () => {
  const { ctx, root, select, writes } = await setup(['u', 'u', '外']);
  const load = ctx.source.loadIndex;
  ctx.source.loadIndex = async () => ({
    ...await load(), units: {
      u: { year: 2026, name: unitById('light').title },
      v: { year: 2026, name: '一覧のみ' },
      w: { year: 2025, name: '別の年度' }
    }
  });
  await ctx.store.refresh();
  assert.deepEqual(root.querySelectorAll('tbody th').map(n => n.textContent), [unitById('light').title, '一覧のみ', '外']);
  assert.match(select().textContent, /自動（同じ名前）/);
  assert.equal(select().value, 'light');
  for (const value of ['sound', '']) {
    select().value = value;
    select().events.change();
    await tick();
    assert.equal(select().value, value || 'light');
  }
  assert.deepEqual(writes, [['unitOf', 'u', 'sound'], ['unitOf', 'u', null]]);
});

test('保存後の一覧取得に失敗し、途中で選んだ別の組だけ読めても編集を止める', async () => {
  const { root, ctx, change } = await setup();
  ctx.state.index.classes.b = { name: '2組', year: 2026 };
  const pending = Promise.withResolvers();
  ctx.source.loadIndex = () => pending.promise;
  change();
  await tick();
  await ctx.store.selectClass('b');
  pending.reject(new Error());
  await tick();
  assert.equal(ctx.state.classId, 'b');
  assert.match(root.textContent, /保存しましたが、新しい結果を読みこめませんでした。「読み直す」を押してください。/);
  assert.equal(root.querySelector('fieldset').disabled, true);
});
