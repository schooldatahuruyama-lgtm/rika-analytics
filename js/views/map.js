import { UNITS, CONCEPTS, conceptByKey, conceptsOfUnit, unitById } from '../map-data.js';
import { linksOf, rikaUnitOfLesson } from '../map-logic.js';
import { newLinkId, treeOf, validateNewLink } from '../map-edit-logic.js';
import { stageCounts } from '../score-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar } from '../lib/charts.js';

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
  const kind = el('select', {}, kinds.map(([id, label]) => option(id, label)));
  const target = el('select', {});
  const unit = el('select', { onChange: update }, unitOptions());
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
    save(() => ctx.source.saveLink({ id: newLinkId(Date.now(), Math.random()), ...link }), message);
  }
  return el('div', { class: 'map-add' }, el('label', {}, '種類', kind),
    el('label', {}, '相手の単元', unit), el('label', {}, '相手の項目', target),
    el('button', { onClick: add }, 'つながりを足す'));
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
    function remove() {
      if (confirm('「' + other.title + '」とのつながりを消しますか？')) {
        save(() => ctx.source.removeLink(link.id, link.id.startsWith('b-')), message);
      }
    }
    return item(a, other, false, el('button', { onClick: remove }, '消す'));
  }
  return el('section', {}, el('h2', {}, unitById(c.unitId).title + '　' + c.title),
    el('p', {}, '前提 = この項目より先に学んでおく項目　発展 = この項目の先にある項目'),
    el('p', {}, 'つながりは、再確認する候補を出すために使います。原因を決めるものではありません。'),
    kinds.map(([kind, label]) => el('div', {}, el('h3', {}, label),
      groups[kind].length ? groups[kind].map(key => row(kind, key)) : 'なし')),
    addLink(ctx, c, save, message), message);
}

function mappings(ctx, save) {
  const { index, analysis, year } = ctx.state;
  const unitOf = index.cloudMap.unitOf;
  const units = new Map(Object.entries(index.units).filter(([, u]) => u.year == null || Number(u.year) === year)
    .sort(([, a], [, b]) => a.order - b.order).map(([id, u]) => [id, u.name ?? id]));
  for (const u of analysis.unmappedLessonUnits) units.set(u.unitId, u.name);
  function row([unitId, name]) {
    const current = rikaUnitOfLesson({ unitId }, index.units, unitOf);
    const message = el('div', { class: 'notices', role: 'alert' });
    const select = el('select', { 'aria-label': name, 'data-focus-key': 'unitOf:' + unitId,
      onChange: () => {
        const value = select.value || null;
        save(() => ctx.source.setUnitOf(unitId, value), message, () => { select.value = current ?? ''; });
      } }, option('', '自動（同じ名前）'), unitOptions());
    select.value = current ?? '';
    return el('tr', {}, el('th', { scope: 'row' }, name),
      el('td', {}, select, current && !unitOf[unitId] && el('small', {}, '名前が同じ'), message));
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
  panel.disabled = !index.mapWritable;

  async function save(write, message, undo) {
    panel.disabled = true;
    message.textContent = '';
    try {
      await write();
      // 更新中の refresh は読み飛ばされるので、先の読みこみが済んでから読み直す
      if (ctx.state.refreshing) await new Promise(resolve => {
        const unsubscribe = ctx.store.subscribe(state => {
          if (state.refreshing) return;
          unsubscribe();
          resolve();
        });
      });
      if (ctx.state.status === 'ready') await ctx.store.refresh();
    } catch {
      undo?.();
      message.textContent = '保存できませんでした。通信と書きこみの許可を確かめてください。';
    } finally {
      panel.disabled = !index.mapWritable;
    }
  }
  const outline = tree(analysis, selected);
  panel.append(el('div', { class: 'map-columns' }, outline, connections(ctx, selected, save)),
    mappings(ctx, save));
  root.replaceChildren(el('div', { class: 'dashboard' },
    !index.mapWritable && el('div', { class: 'notices' },
      'マップを直すには、Firebase の規則に先生用の置き場所を足す必要があります（docs/setup/rules.md）'), panel));
  outline.querySelector('a[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
