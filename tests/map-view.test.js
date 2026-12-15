import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './helpers/dom.js';
import { render } from '../js/views/map.js';
import * as shell from '../js/views/shell.js';
import { unitTree } from '../js/map-diagram-logic.js';
import { parseRoute } from '../js/router.js';
import { createStore } from '../js/store.js';
import { analyze } from '../js/analysis.js';
import { mapActions } from '../js/repo.js';
import { LINKS } from '../js/map-links.js';
import { UNITS, CONCEPTS, conceptByKey, unitById } from '../js/map-data.js';

const first = LINKS.find(l => l.kind === 'prereq');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function setup(ids = ['外'], mapWritable = true, hash = '#/map') {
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
  const ctx = { store, source, state: store.state, route: parseRoute(hash) };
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
  const { root, cloudMap } = await setup([], true, '#/map/' + first.to);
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
  for (const path of ['constructor/x', '__proto__/x', 'unknown']) {
    ctx.route = parseRoute('#/map/' + path);
    draw();
    assert.match(root.textContent, /この単元は、マップにありません/);
    assert.equal(select().value, '');
    assert.ok(root.querySelector('.map-grades'));
  }
  for (const id of ['missing', 'constructor', '__proto__', 'sp-moon']) {
    ctx.route = parseRoute('#/map/light/' + id);
    draw();
    assert.match(root.querySelector('.map-detail').textContent, /この項目は、マップにありません/);
    assert.ok(root.querySelector('.unit'));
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

const focusNode = (root, key) => root.querySelectorAll('[data-focus-key]').find(n => n.dataset.focusKey === key);

test('全体は学年ごとの図から各単元へ移れ、今の単元には太わくと近道がある', async () => {
  const { root, ctx, draw } = await setup();
  ctx.state.analysis.unitId = 'light';
  draw();
  assert.equal(root.querySelectorAll('.map-diagram').length, 3);
  const links = root.querySelectorAll('.map-grid a');
  assert.equal(links.length, 20);
  assert.deepEqual(links.map(n => n.getAttribute('href')).sort(), UNITS.map(u => '#/map/' + u.id).sort());
  assert.equal(focusNode(root, 'map:node:light').getAttribute('aria-current'), 'true');
  assert.equal(root.querySelector('p a').getAttribute('href'), '#/map/light');
});

test('対応が決まっていない単元を数え、表を開く', async () => {
  const { root } = await setup(['外', '別']);
  assert.equal(root.querySelector('details').open, true);
  assert.equal(focusNode(root, 'map:units').textContent, '授業ログの単元との対応（決まっていない単元 2）');
});

test('単元の図には根と項目、前提のある項目には矢じりがある', async () => {
  const { root } = await setup([], true, '#/map/light');
  assert.equal(root.querySelectorAll('.map-grid .root').length, 1);
  assert.equal(root.querySelectorAll('.map-grid a').length, 8);
  assert.equal(root.querySelectorAll('path').length, 8);
  assert.equal(root.querySelectorAll('.has-in').length, 7);
  assert.doesNotMatch(focusNode(root, 'map:node:light/straight').getAttribute('class'), /has-in/);
  for (const box of root.querySelectorAll('.map-node')) {
    for (const key of ['--c:', '--r:', '--i:', '--up:']) assert.ok(box.getAttribute('style').includes(key));
  }
  assert.equal(root.querySelector('.map-units'), undefined);
});

test('項目の前提を点線も含めてさかのぼり、前後と単元をまたぐ箱を出す', async () => {
  const { root, ctx, draw } = await setup([], true, '#/map/light/refract-dir');
  ctx.state.analysis.links.push({ from: 'light/reflect-law', to: 'light/refract-dir', kind: 'prereq' });
  draw();
  const current = focusNode(root, 'map:node:light/refract-dir');
  assert.equal(current.getAttribute('aria-current'), 'true');
  assert.match(current.getAttribute('aria-label'), /前提: 反射の法則、光の直進/);
  assert.match(current.textContent, /前提がもう 1 つ/);
  assert.equal(root.querySelectorAll('.path').length, 2);
  assert.equal(root.querySelectorAll('.on').length, 3);
  assert.match(root.querySelector('.extra').getAttribute('class'), /on/);
  const flow = root.querySelector('.map-flow');
  assert.match(flow.textContent, /先に学ぶ項目（前提）.*光の直進.*次に学ぶ項目.*全反射/);
  assert.match(root.querySelector('.map-now').textContent, /まだ記録がありません（未測定）/);
  ctx.route = parseRoute('#/map/light/straight');
  draw();
  const next = focusNode(root.querySelector('.map-flow'), 'map:flow:next:space/sp-moon');
  assert.equal(next.querySelector('small').textContent, '3年 地球と宇宙');
  assert.equal(next.getAttribute('href'), '#/map/space/sp-moon');
});

test('帯は単元で件数、項目で人数を出し、記録のない分は未測定にする', async () => {
  const { root, ctx, draw } = await setup();
  Object.assign(ctx.state.analysis, { students: [{ sid: 'a' }, { sid: 'b' }],
    all: { a: { 'light/straight': { stage: 'none', evidence: { count: 1 } } }, b: {} } });
  draw();
  assert.match(focusNode(root, 'map:node:light').getAttribute('title'), /未理解 1 件、未測定 15 件/);
  ctx.route = parseRoute('#/map/light/straight');
  draw();
  assert.match(root.querySelector('.map-now small').textContent, /未理解 1 人、未測定 1 人/);
  assert.equal(root.querySelectorAll('.map-grid a .bar').length, 1);
});

test('次に学ぶ項目を前提の向きで保存し、その行から消せる', async t => {
  const { root, cloudMap } = await setup([], true, '#/map/light/straight');
  const old = globalThis.confirm;
  globalThis.confirm = () => true;
  t.after(() => { globalThis.confirm = old; });
  const [kind, , target] = root.querySelectorAll('.map-add select');
  assert.match(kind.textContent, /次に学ぶ項目/);
  kind.value = 'next';
  target.value = 'light/focus';
  root.querySelector('.map-add button').events.click();
  await tick();
  const [[id, { from, to, kind: saved }]] = Object.entries(cloudMap.links);
  assert.deepEqual({ from, to, kind: saved }, { from: 'light/straight', to: 'light/focus', kind: 'prereq' });
  focusNode(root, 'remove:' + id).events.click();
  await tick();
  assert.deepEqual(cloudMap.links, {});
  assert.equal(document.activeElement.dataset.focusKey, 'group:light/straight:next');
});

test('同じ単元のマップ内だけ縦の位置と編集の開閉を保つ', async t => {
  const root = setupDom();
  globalThis.location = { search: '?demo=1', hash: '#/map/light/straight' };
  const events = {};
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; }, scrollTo(x, y) { this.scrollY = y; } };
  t.mock.method(globalThis, 'setInterval', () => 1);
  await import('../js/main.js?map');
  await tick();
  root.querySelector('.map-detail details').open = true;
  window.scrollY = 380;
  location.hash = '#/map/light/reflect-law';
  events.hashchange();
  assert.equal(window.scrollY, 380);
  assert.ok(root.querySelector('.map-detail details').open);
  location.hash = '#/map/space/sp-moon';
  events.hashchange();
  assert.equal(window.scrollY, 0);
  assert.ok(!root.querySelector('.map-detail details').open);
});

test('マップの中でほかの図へ移ると「保存しました」を消し、同じ図の描き直しでは残す', async () => {
  const { root, ctx, draw, change } = await setup();
  const status = () => root.querySelectorAll('.notices').find(n => n.getAttribute('role') === 'status').textContent;
  change();
  await tick();
  draw();
  assert.equal(status(), '保存しました。');
  ctx.route = parseRoute('#/map/light');
  draw();
  assert.equal(status(), '');
});

test('点線の説明は、前提が 2 つ以上ある項目のある単元だけに出す', async () => {
  const { root, ctx, draw } = await setup([], true, '#/map/light');
  assert.doesNotMatch(root.textContent, /点線/);
  ctx.route = parseRoute('#/map/sound');
  draw();
  assert.match(root.textContent, /その前提への線が点線で出ます/);
});

async function moveWhileSaving() {
  const view = await setup();
  const pending = Promise.withResolvers();
  view.ctx.source.setUnitOf = () => pending.promise;
  view.change();
  view.ctx.route = parseRoute('#/map/sound');
  view.draw();
  assert.equal(view.root.querySelector('fieldset').disabled, true);
  return { ...view, pending };
}

test('保存中に移ると、成功の文は元の図へ戻ったときだけ出る', async () => {
  const { root, ctx, draw, pending } = await moveWhileSaving();
  pending.resolve();
  await tick();
  assert.doesNotMatch(root.textContent, /保存しました/);
  draw();
  assert.doesNotMatch(root.textContent, /保存しました/);
  ctx.route = parseRoute('#/map');
  draw();
  assert.match(root.textContent, /保存しました。/);
});

test('保存中に移って書きこみに失敗すると、前の図での変更だと知らせる', async () => {
  const { root, ctx, draw, pending } = await moveWhileSaving();
  pending.reject(new Error());
  await tick();
  assert.match(root.textContent, /前に開いていた図での変更を保存できませんでした。/);
  assert.equal(root.querySelector('fieldset').disabled, false);
  ctx.route = parseRoute('#/map');
  draw();
  assert.doesNotMatch(root.textContent, /保存できません/);
});

test('保存中に移って読みこみに失敗すると、移動先も編集を止め、復旧後は元の図だけに成功を出す', async () => {
  const { root, ctx, draw, pending } = await moveWhileSaving();
  const load = ctx.source.loadIndex;
  ctx.source.loadIndex = async () => { throw new Error(); };
  pending.resolve();
  await tick();
  assert.match(root.textContent, /保存しましたが、新しい結果を読みこめませんでした/);
  assert.equal(root.querySelector('fieldset').disabled, true);
  ctx.source.loadIndex = load;
  await ctx.store.refresh();
  assert.equal(root.querySelector('fieldset').disabled, false);
  assert.doesNotMatch(root.textContent, /保存しました/);
  ctx.route = parseRoute('#/map');
  draw();
  assert.match(root.textContent, /保存しました。/);
});

test('流れの図から移ると一度だけ詳細の見出しにフォーカスする', async () => {
  const { root, ctx, draw } = await setup([], true, '#/map/light/straight');
  const next = focusNode(root, 'map:flow:next:light/reflect-law');
  next.events.click({});
  ctx.route = parseRoute(next.getAttribute('href'));
  draw();
  const heading = root.querySelector('.map-detail h2');
  assert.ok(document.activeElement === heading);
  assert.equal(heading.dataset.focusKey, 'map:detail');
  assert.equal(heading.getAttribute('tabindex'), '-1');
  assert.deepEqual(heading.options, { preventScroll: true });
  draw();
  assert.ok(document.activeElement !== root.querySelector('.map-detail h2'));
});

test('修飾キーを押して流れの図を開いたときはフォーカスを移さない', async () => {
  for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
    const { root, ctx, draw } = await setup([], true, '#/map/light/straight');
    const next = focusNode(root, 'map:flow:next:light/reflect-law');
    next.events.click({ [key]: true });
    ctx.route = parseRoute(next.getAttribute('href'));
    draw();
    assert.ok(document.activeElement !== root.querySelector('.map-detail h2'));
  }
});

test('全体の図に集計の説明と単元の図と同じ色の見本を出す', async () => {
  const { root, ctx, draw } = await setup();
  assert.equal(root.querySelector('.map-key').textContent, '色の帯は、クラス全員の学習項目ごとの理解の内訳です。記録のある単元だけに出ます。');
  const legend = root.querySelector('.legend').textContent;
  ctx.route = parseRoute('#/map/light');
  draw();
  assert.equal(legend, root.querySelector('.legend').textContent);
});

test('上のバーを更新しても今いる場所のリンクには現在のページの印を付けない', async () => {
  const { root, ctx } = await setup([], true, '#/map/light');
  render(shell.render(root, ctx), ctx);
  shell.render(root, ctx);
  const map = root.querySelectorAll('header nav a').find(a => a.hash === '#/map');
  assert.equal(map.getAttribute('aria-current'), 'page');
  assert.equal(root.querySelector('.map-crumbs a').getAttribute('aria-current'), undefined);
});

test('次に学ぶ項目で組みこみを消して足し直すと元のつながりに戻る', async t => {
  const { root, cloudMap } = await setup([], true, '#/map/' + first.from);
  const old = globalThis.confirm;
  globalThis.confirm = () => true;
  t.after(() => { globalThis.confirm = old; });
  focusNode(root, 'remove:' + first.id).events.click();
  await tick();
  assert.equal(cloudMap.removed[first.id], true);
  const [kind, unit, target] = root.querySelectorAll('.map-add select');
  kind.value = 'next';
  unit.value = conceptByKey(first.to).unitId;
  unit.events.change();
  target.value = first.to;
  root.querySelector('.map-add button').events.click();
  await tick();
  assert.deepEqual(cloudMap.removed, {});
  assert.deepEqual(cloudMap.links, {});
  assert.ok(focusNode(root, 'remove:' + first.id));
});

test('項目をえらんでいないときは点線を強調しない', async () => {
  const { root } = await setup([], true, '#/map/sound');
  assert.ok(root.querySelector('.extra'));
  for (const line of root.querySelectorAll('.extra')) assert.doesNotMatch(line.getAttribute('class'), /\bon\b/);
});

test('前提が輪になっていても木の線と点線をすべて出す', async () => {
  const { root, ctx, draw } = await setup([], true, '#/map/light');
  ctx.state.analysis.links.push({ from: 'light/reflect-law', to: 'light/straight', kind: 'prereq' });
  draw();
  const { extra } = unitTree(ctx.state.analysis.links, 'light');
  assert.ok(extra.length);
  assert.equal(root.querySelectorAll('path').length, root.querySelectorAll('.map-grid .map-node').length - 1 + extra.length);
});

test('項目のない単元では教材がまだないことを知らせる', async t => {
  const { root, draw } = await setup([], true, '#/map/light');
  const items = CONCEPTS.splice(0);
  t.after(() => CONCEPTS.push(...items));
  draw();
  assert.match(root.textContent, /教材がまだありません/);
});

test('つながりを消している間に相手の図へ移って失敗しても、移った先のフォーカスを動かさない', async t => {
  const { root, ctx, draw } = await setup([], true, '#/map/light/straight');
  const old = globalThis.confirm;
  globalThis.confirm = () => true;
  t.after(() => { globalThis.confirm = old; });
  const pending = Promise.withResolvers();
  ctx.source.removeLink = () => pending.promise;
  const link = LINKS.find(l => l.kind === 'prereq' && l.from === 'light/straight' && l.to === 'light/reflect-law');
  focusNode(root, 'remove:' + link.id).events.click();
  const next = focusNode(root, 'map:flow:next:light/reflect-law');
  next.events.click({});
  ctx.route = parseRoute(next.getAttribute('href'));
  draw();
  // 同じつながりの「消す」ボタンが、移った先の図にも同じ鍵である
  assert.ok(focusNode(root, 'remove:' + link.id));
  assert.equal(document.activeElement.dataset.focusKey, 'map:detail');
  pending.reject(new Error());
  await tick();
  assert.match(root.textContent, /前に開いていた図での変更を保存できませんでした。/);
  assert.equal(document.activeElement.dataset.focusKey, 'map:detail');
});
