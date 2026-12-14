import { UNITS, CONCEPTS, conceptByKey, conceptsOfUnit, unitById } from '../map-data.js';
import { LINKS } from '../map-links.js';
import { linksOf, rikaUnitOfLesson } from '../map-logic.js';
import { newLinkId, treeOf, validKey, validateNewLink } from '../map-edit-logic.js';
import { stageCounts } from '../score-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar } from '../lib/charts.js';

// 描き直しで ctx が変わっても、保存の状態は同じストアで共有する
const edits = new WeakMap();
const kinds = [['prereq', '前提'], ['related', '関連'], ['advanced', '発展']];
const option = (value, label) => el('option', { value }, label);
const unitOptions = () => UNITS.map(u => option(u.id, u.title));

function item(a, c, selected, remove) {
  const results = a.students.map(s => a.all[s.sid][c.key]);
  const counts = results.some(r => r?.evidence.count)
    && stageCounts(results.map(r => r ?? { stage: 'unmeasured' }));
  const bar = counts && stackedBar(counts);
  return el('div', { class: 'map-item', title: bar ? bar.getAttribute('aria-label') : null },
    el('a', { href: routeHash('map', c), 'aria-current': selected ? 'page' : null },
      remove && unitById(c.unitId).title + '　', c.title), bar, remove);
}

function tree(a, selected) {
  const active = u => u.id === a.unitId || u.id === selected?.unitId;
  const expanded = f => f.units.some(x => active(x.unit));
  function branch(title, open, children) {
    const details = el('details', {}, el('summary', {}, title), children);
    details.open = open;
    return details;
  }
  return el('section', { class: 'map-tree' }, el('h2', {}, '学習内容マップ'),
    treeOf(UNITS, CONCEPTS).map(g => branch(g.grade + '年', g.fields.some(expanded),
      g.fields.map(f => branch(f.field, expanded(f),
        f.units.map(({ unit, concepts }) => branch(unit.title, active(unit),
          concepts.length ? concepts.map(c => item(a, c, c === selected)) : '教材がまだありません')))))));
}

function addLink(ctx, c, save, message) {
  const focus = 'add:' + c.key;
  const kind = el('select', { 'data-focus-key': focus + ':kind' }, kinds.map(([id, label]) => option(id, label)));
  const target = el('select', { 'data-focus-key': focus + ':target' });
  const unit = el('select', { onChange: update, 'data-focus-key': focus + ':unit' }, unitOptions());
  function update() {
    target.replaceChildren(option('', '項目を選んでください'),
      ...conceptsOfUnit(unit.value).map(x => option(x.key, x.title)));
  }
  unit.value = c.unitId;
  update();
  function add() {
    const [from, to] = kind.value === 'prereq' ? [target.value, c.key] : [c.key, target.value];
    const link = { from, to, kind: kind.value };
    const result = validateNewLink(ctx.state.analysis.links, link);
    if (!result.ok) {
      message.textContent = result.message;
      return;
    }
    const removed = ctx.state.index.cloudMap.removed ?? {};
    const builtin = LINKS.find(l => l.kind === link.kind && Object.hasOwn(removed, l.id) && removed[l.id] === true
      && ((l.from === from && l.to === to) || (l.kind === 'related' && l.from === to && l.to === from)));
    message.textContent = '';
    save(() => builtin ? ctx.source.restoreLink(builtin.id)
      : ctx.source.saveLink({ id: newLinkId(Date.now(), Math.random()), ...link }), focus);
  }
  return el('div', { class: 'map-add' }, el('label', {}, '種類', kind),
    el('label', {}, '相手の単元', unit), el('label', {}, '相手の項目', target),
    el('button', { onClick: add, 'data-focus-key': focus }, 'つながりを足す'));
}

function connections(ctx, c, save) {
  if (!c) return el('section', {}, ctx.route.params.unitId ? 'この項目は、マップにありません' : '項目を選んでください');
  const a = ctx.state.analysis;
  const groups = linksOf(a.links, c.key);
  const message = el('div', { class: 'notices', role: 'alert' });
  function row(kind, key) {
    const other = conceptByKey(key);
    const link = a.links.find(l => l.kind === kind && (
      (l.from === c.key && l.to === key && kind !== 'prereq') ||
      (l.from === key && l.to === c.key && kind !== 'advanced')));
    const focus = 'remove:' + link.id;
    function remove() {
      if (confirm('「' + other.title + '」とのつながりを消しますか？')) {
        save(() => ctx.source.removeLink(link.id, link.id.startsWith('b-')), focus, 'group:' + c.key + ':' + kind);
      }
    }
    return item(a, other, false, el('button', {
      class: 'secondary', onClick: remove, 'data-focus-key': focus,
      'aria-label': unitById(other.unitId).title + ' ' + other.title + ' とのつながりを消す'
    }, '消す'));
  }
  return el('section', {}, el('h2', {}, unitById(c.unitId).title + '　' + c.title),
    el('p', {}, '前提 = この項目より先に学んでおく項目　発展 = この項目の先にある項目'),
    el('p', {}, 'つながりは、再確認する候補を出すために使います。原因を決めるものではありません。'),
    kinds.map(([kind, label]) => el('div', {}, el('h3', { tabindex: '-1', 'data-focus-key': 'group:' + c.key + ':' + kind }, label),
      groups[kind].length ? groups[kind].map(key => row(kind, key)) : 'なし')),
    addLink(ctx, c, save, message), message);
}

function mappings(ctx, save) {
  const { index, analysis, year } = ctx.state;
  const unitOf = index.cloudMap.unitOf;
  const units = new Map(Object.entries(index.units).filter(([, u]) => u.year == null || Number(u.year) === year)
    .sort(([, a], [, b]) => a.order - b.order).map(([id, u]) => [id, u.name ?? id]));
  for (const u of analysis.lessonUnits) units.set(u.unitId, u.name);
  function row([unitId, name]) {
    const header = el('th', { scope: 'row' }, name);
    if (!validKey(unitId)) return el('tr', {}, header, el('td', {}, 'この単元の ID は保存に使えません'));
    const automatic = rikaUnitOfLesson({ unitId }, index.units);
    const manual = Object.hasOwn(unitOf, unitId) && unitById(unitOf[unitId]);
    const current = manual?.id ?? automatic ?? '';
    const focus = 'unitOf:' + unitId;
    const select = el('select', { 'aria-label': name, 'data-focus-key': focus,
      onChange: () => {
        const value = select.value || null;
        save(() => ctx.source.setUnitOf(unitId, value), focus, focus, () => { select.value = current; });
      } }, option('', automatic ? '自動（同じ名前）' : '対応が決まっていません'), unitOptions());
    select.value = current;
    return el('tr', {}, header, el('td', {}, select, automatic && !manual && el('small', {}, '名前が同じ')));
  }
  return el('section', {}, el('h2', {}, '授業ログの単元との対応'),
    el('table', { class: 'records map-units' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, '授業ログ'), el('th', { scope: 'col' }, '理科クエスト'))),
      el('tbody', {}, [...units].map(row))));
}

export function render(root, ctx) {
  const { unitId, conceptId } = ctx.route.params;
  const selected = conceptByKey(unitId + '/' + conceptId);
  const { analysis, index } = ctx.state;
  const panel = el('fieldset', { class: 'dashboard map-panel' });
  const status = el('div', { class: 'notices', role: 'status' });
  const alert = el('div', { class: 'notices', role: 'alert' });
  const edit = edits.get(ctx.store) ?? {};
  edits.set(ctx.store, edit);
  // クラスだけの切り替えでは、古い一覧のまま notices が空になる
  if (edit.stale && edit.stale !== index) {
    edit.stale = null;
    edit.error = '';
    edit.status = '保存しました。';
  }
  function update(focus) {
    panel.disabled = !index.mapWritable || !!edit.saving || !!edit.stale;
    status.textContent = edit.status ?? '';
    alert.textContent = edit.error ?? '';
    if (focus && !panel.disabled) {
      const target = [...panel.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focus);
      target?.focus({ preventScroll: true });
    }
  }
  update();
  // 保存中だけ、描き直した画面の更新先を残す
  if (edit.saving) edit.update = update;

  async function save(write, focus, after = focus, undo) {
    if (edit.saving || edit.stale || !ctx.state.index.mapWritable) {
      undo?.();
      return;
    }
    edit.saving = true;
    edit.error = edit.status = '';
    edit.update = update;
    update();
    let written = false;
    try {
      await write();
      written = true;
      // 更新中の refresh は読み飛ばされるので、先の読みこみが済んでから読み直す
      if (ctx.state.refreshing) await new Promise(resolve => {
        const unsubscribe = ctx.store.subscribe(state => {
          if (state.refreshing) return;
          unsubscribe();
          resolve();
        });
      });
      if (ctx.state.status !== 'ready') throw new Error();
      const { indexOk, classOk } = await ctx.store.refresh();
      if (!indexOk || !classOk) throw new Error();
      edit.status = '保存しました。';
    } catch {
      if (written) {
        edit.stale = ctx.state.index;
        edit.error = '保存しましたが、新しい結果を読みこめませんでした。「読み直す」を押してください。';
      } else {
        undo?.();
        edit.error = '保存できませんでした。通信と書きこみの許可を確かめてください。';
      }
    } finally {
      edit.saving = false;
      edit.update(written ? after : focus);
      edit.update = null;
    }
  }
  const outline = tree(analysis, selected);
  panel.append(el('div', { class: 'map-columns' }, outline, connections(ctx, selected, save)),
    mappings(ctx, save));
  root.replaceChildren(el('div', { class: 'dashboard' },
    !index.mapWritable && el('div', { class: 'notices' },
      'マップを直すには、Firebase の規則に先生用の置き場所を足す必要があります（docs/setup/rules.md）'), status, alert, panel));
  outline.querySelector('a[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
