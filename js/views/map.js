import { UNITS, CONCEPTS, conceptByKey, conceptsOfUnit, unitById } from '../map-data.js';
import { LINKS } from '../map-links.js';
import { CONFIG, STAGES } from '../config.js';
import { columnEdges, edgePath, layoutTree, unitTree } from '../map-diagram-logic.js';
import { linksOf, nextOf, rikaUnitOfLesson } from '../map-logic.js';
import { newLinkId, treeOf, validKey, validateNewLink } from '../map-edit-logic.js';
import { stageCounts } from '../score-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';

// 描き直しで ctx が変わっても、保存の状態は同じストアで共有する
const edits = new WeakMap();
const kinds = [['prereq', '前提'], ['next', '次に学ぶ項目'], ['related', '関連'], ['advanced', '発展']];
const option = (value, label) => el('option', { value }, label);
const unitOptions = () => UNITS.map(u => option(u.id, u.title));

function resultBar(a, concepts, unit) {
  const results = concepts.flatMap(c => a.students.map(s => a.all[s.sid][c.key]));
  if (!results.some(r => r?.evidence.count)) return null;
  return stackedBar(stageCounts(results.map(r => r ?? { stage: 'unmeasured' })), { unit });
}

function legend() {
  return el('div', { class: 'legend' }, STAGES.map(s => el('span', {}, stageCell({ stage: s.id }), s.label)));
}

function node({ title, href, focus, bar, current, classes = '', before, hint, label, style, onClick }) {
  return el(href ? 'a' : 'span', {
    class: ('map-node ' + classes).trim(), href, style, onClick, 'data-focus-key': focus,
    title: bar?.getAttribute('aria-label'), 'aria-label': label, 'aria-current': current ? 'true' : null
  }, before && el('small', {}, before), el('span', {}, title), bar, hint && el('small', {}, hint));
}

function diagram({ kind, weights, layout, nodes, edges, label }) {
  const { place, cols, rows, count } = layout;
  const { inset } = CONFIG.view.map;
  const bounds = columnEdges(weights, inset);
  const boxes = [...place.values()];
  const tracks = weights.map(w => `minmax(0,${w}fr)`).join(' ');
  const lines = el('svg', { class: 'map-edges', viewBox: '0 0 100 ' + rows,
    preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    edges.map(({ from, to, type }) => el('path', {
      class: type, d: edgePath(place.get(from), place.get(to), bounds, boxes)
    })));
  return el('div', { class: 'map-diagram', role: 'group', 'aria-label': label },
    el('div', { class: 'map-grid ' + kind,
      style: `--cols:${cols};--rows:${rows};--count:${count};--inset:${inset * 100}%;--tracks:${tracks}` },
    lines, [...place].map(([id, { col, row, index, up }]) => {
      const box = nodes.get(id);
      return node({ ...box, focus: box.href && 'map:node:' + id,
        style: `--c:${col + 1};--r:${row + 1};--i:${index};--up:${up}` });
    })));
}

function overview(a) {
  const current = unitById(a.unitId);
  function gradeDiagram({ grade, fields }) {
    const nodes = new Map(), children = new Map(), edges = [];
    for (const { field, units } of fields) {
      nodes.set(field, { title: field, classes: 'field' });
      children.set(field, units.map(x => x.unit.id));
      for (const { unit, concepts } of units) {
        nodes.set(unit.id, { title: unit.title, href: routeHash('map', { unitId: unit.id }),
          current: unit === current, bar: resultBar(a, concepts, '件') });
        edges.push({ from: field, to: unit.id, type: 'member' });
      }
    }
    const layout = layoutTree([...children.keys()], id => children.get(id) ?? []);
    return el('section', {}, el('h3', {}, grade + '年'),
      diagram({ kind: 'all', weights: CONFIG.view.map.overviewWeights, layout, nodes, edges, label: grade + '年の単元' }));
  }
  return el('section', {}, el('h2', {}, '学習内容マップ'),
    el('p', {}, '単元を押すと、その単元の中のつながりが図で出ます。太いわくは、上でえらんでいる単元です。'),
    current && el('p', {}, el('a', { href: routeHash('map', { unitId: current.id }) },
      '上でえらんでいる単元（' + current.title + '）の図を見る')),
    el('div', { class: 'map-grades' }, treeOf(UNITS, CONCEPTS).map(gradeDiagram)),
    el('p', { class: 'map-key' }, '色の帯は、クラス全員の学習項目ごとの理解の内訳です。記録のある単元だけに出ます。'),
    legend());
}

function crumbs(unit, selected) {
  const separator = () => el('span', { 'aria-hidden': 'true' }, '›');
  return el('nav', { class: 'map-crumbs', 'aria-label': '今いる場所' },
    el('a', { href: routeHash('map') }, '全体の図'), separator(),
    el('span', {}, unit.grade + '年 ' + unit.field), separator(),
    selected && el('a', { href: routeHash('map', { unitId: unit.id }) }, unit.title),
    selected && separator(), el('strong', {}, selected?.title ?? unit.title));
}

function unitDiagram(a, unit, selected) {
  const concepts = conceptsOfUnit(unit.id);
  const { roots, childrenOf, extra, prereqOf } = unitTree(a.links, unit.id);
  const layout = layoutTree(['unit'], id => id === 'unit' ? roots : childrenOf(id));
  const nodes = new Map();
  const edges = roots.map(to => ({ from: 'unit', to, type: 'member' }));
  const path = new Set();
  function follow(key) {
    if (path.has(key)) return;
    path.add(key);
    prereqOf(key).forEach(follow);
  }
  if (selected) follow(selected.key);
  function connect(from, to, type) {
    edges.push({ from, to, type: type + (path.has(from) && path.has(to) ? ' on' : '') });
  }
  nodes.set('unit', { title: unit.title, classes: 'root', bar: resultBar(a, concepts, '件') });
  for (const c of concepts) {
    const parents = prereqOf(c.key);
    const bar = resultBar(a, [c]);
    const classes = [];
    if (parents.length) classes.push('has-in');
    if (path.has(c.key) && c !== selected) classes.push('path');
    const label = [c.title];
    if (parents.length) label.push('前提: ' + parents.map(key => conceptByKey(key).title).join('、'));
    if (bar) label.push(bar.getAttribute('aria-label'));
    nodes.set(c.key, { title: c.title, href: routeHash('map', c), current: c === selected,
      classes: classes.join(' '), bar, label: label.join('。'),
      hint: parents.length > 1 && '前提がもう ' + (parents.length - 1) + ' つ' });
    for (const to of childrenOf(c.key)) connect(c.key, to, 'prereq');
  }
  for (const { from, to } of extra) connect(from, to, 'prereq extra');
  return { extra: extra.length > 0,
    figure: diagram({ kind: 'unit', weights: Array(layout.cols).fill(1), layout, nodes, edges, label: unit.title + 'の学ぶ順' }) };
}

function unitSection(a, unit, selected) {
  const head = [crumbs(unit, selected), el('h2', {}, unit.title)];
  if (!conceptsOfUnit(unit.id).length) return el('section', {}, head, el('p', {}, '教材がまだありません'));
  const { figure, extra } = unitDiagram(a, unit, selected);
  return el('section', {}, head,
    el('p', {}, '線の先が、あとで学ぶ項目です。項目を押すと、まわりのつながりが下に出ます。'),
    figure,
    el('p', { class: 'map-key' }, '色の帯は、クラスの理解の内訳です。',
      extra && el('span', { class: 'map-wide' }, '「前提がもう 1 つ」などと書いた項目を押すと、その前提への線が点線で出ます。')),
    legend());
}

function addLink(ctx, c, save, message) {
  const focus = 'add:' + c.key;
  const kind = el('select', { 'data-focus-key': focus + ':kind' },
    kinds.map(([id, label]) => option(id, id === 'prereq' ? '前提（先に学ぶ項目）' : label)));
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
    const link = { from, to, kind: kind.value === 'next' ? 'prereq' : kind.value };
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

function connections(ctx, c, save, edit) {
  if (!c) return el('section', { class: 'map-detail' }, el('p', {}, ctx.route.params.conceptId
    ? 'この項目は、マップにありません' : '項目を押すと、つながりが出ます。'));
  const a = ctx.state.analysis;
  const groups = { ...linksOf(a.links, c.key), next: nextOf(a.links, c.key) };
  const bar = resultBar(a, [c]);
  const arrow = () => el('div', { class: 'map-arrow', 'aria-hidden': 'true' });
  function group(kind, label) {
    return el('div', {}, el('h3', {}, label), groups[kind].length ? groups[kind].map(key => {
      const other = conceptByKey(key);
      const unit = unitById(other.unitId);
      const href = routeHash('map', other);
      return node({ title: other.title, href, focus: 'map:flow:' + kind + ':' + key,
        onClick: e => {
          if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) edit.focusAfter = href;
        },
        before: other.unitId !== c.unitId && unit.grade + '年 ' + unit.title, bar: resultBar(a, [other]) });
    }) : el('p', {}, 'なし'));
  }
  return el('section', { class: 'map-detail' },
    el('h2', { tabindex: '-1', 'data-focus-key': 'map:detail' }, unitById(c.unitId).title + '　' + c.title),
    el('div', { class: 'map-now' }, bar, el('small', {}, bar?.getAttribute('aria-label') ?? 'まだ記録がありません（未測定）')),
    el('p', {}, el('a', { href: routeHash('concept', c), 'data-focus-key': 'map:concept' }, 'この項目のくわしい画面を見る')),
    el('p', {}, 'つながりは、再確認する候補を出すために使います。原因を決めるものではありません。'),
    el('div', { class: 'map-flow' }, group('prereq', '先に学ぶ項目（前提）'), arrow(),
      el('div', {}, el('h3', {}, 'この項目'), node({ title: c.title, current: true })),
      arrow(), group('next', '次に学ぶ項目')),
    el('div', { class: 'map-side' }, group('related', '関連'), group('advanced', '発展')),
    editLinks(ctx, c, groups, save));
}

function editLinks(ctx, c, groups, save) {
  const a = ctx.state.analysis;
  const message = el('div', { class: 'notices', role: 'alert' });
  function row(kind, key) {
    const other = conceptByKey(key);
    const link = a.links.find(l => kind === 'next'
      ? l.kind === 'prereq' && l.from === c.key && l.to === key
      : l.kind === kind && (
      (l.from === c.key && l.to === key && kind !== 'prereq') ||
      (l.from === key && l.to === c.key && kind !== 'advanced')));
    const focus = 'remove:' + link.id;
    function remove() {
      if (confirm('「' + other.title + '」とのつながりを消しますか？')) {
        save(() => ctx.source.removeLink(link.id, link.id.startsWith('b-')), focus, 'group:' + c.key + ':' + kind);
      }
    }
    const name = other.unitId === c.unitId ? other.title : unitById(other.unitId).title + '　' + other.title;
    return el('div', { class: 'map-remove' }, name, el('button', {
      class: 'secondary', onClick: remove, 'data-focus-key': focus,
      'aria-label': unitById(other.unitId).title + ' ' + other.title + ' とのつながりを消す'
    }, '消す'));
  }
  return el('details', { 'data-open-key': 'map:edit' },
    el('summary', { 'data-focus-key': 'map:edit' }, 'つながりを直す（足す・消す）'),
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
  let missing = 0;
  function row([unitId, name]) {
    const header = el('th', { scope: 'row' }, name);
    const automatic = rikaUnitOfLesson({ unitId }, index.units);
    const manual = Object.hasOwn(unitOf, unitId) && unitById(unitOf[unitId]);
    const current = manual?.id ?? automatic ?? '';
    if (!current) missing++;
    if (!validKey(unitId)) return el('tr', {}, header, el('td', {}, 'この単元の ID は保存に使えません'));
    const focus = 'unitOf:' + unitId;
    const select = el('select', { 'aria-label': name, 'data-focus-key': focus,
      onChange: () => {
        const value = select.value || null;
        save(() => ctx.source.setUnitOf(unitId, value), focus, focus, () => { select.value = current; });
      } }, option('', automatic ? '自動（同じ名前）' : '対応が決まっていません'), unitOptions());
    select.value = current;
    return el('tr', {}, header, el('td', {}, select, automatic && !manual && el('small', {}, '名前が同じ')));
  }
  const rows = [...units].map(row);
  const title = '授業ログの単元との対応' + (missing ? '（決まっていない単元 ' + missing + '）' : '');
  const details = el('details', { 'data-open-key': 'map:units' },
    el('summary', { 'data-focus-key': 'map:units' }, title),
    el('table', { class: 'records map-units' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, '授業ログ'), el('th', { scope: 'col' }, '理科クエスト'))),
      el('tbody', {}, rows)));
  details.open = missing > 0;
  return el('section', {}, details);
}

export function render(root, ctx) {
  const here = routeHash('map', ctx.route.params);
  const { unitId, conceptId } = ctx.route.params;
  const unit = unitById(unitId);
  const selected = unit && conceptId && conceptByKey(unitId + '/' + conceptId);
  const { analysis, index } = ctx.state;
  const panel = el('fieldset', { class: 'dashboard map-panel' });
  const status = el('div', { class: 'notices', role: 'status' });
  const alert = el('div', { class: 'notices', role: 'alert' });
  const edit = edits.get(ctx.store) ?? {};
  edits.set(ctx.store, edit);
  edit.where = here;
  // クラスだけの切り替えでは、古い一覧のまま notices が空になる
  if (edit.stale && edit.stale !== index) {
    edit.stale = null;
    edit.error = '';
    edit.status = '保存しました。';
    edit.statusAt = edit.staleAt;
  }
  function update(focus) {
    panel.disabled = !index.mapWritable || !!edit.saving || !!edit.stale;
    status.textContent = edit.statusAt === here ? edit.status : '';
    alert.textContent = edit.stale || edit.errorAt === here ? edit.error : '';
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
    const origin = here;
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
      edit.statusAt = origin;
    } catch {
      if (written) {
        edit.stale = ctx.state.index;
        edit.staleAt = origin;
        edit.error = '保存しましたが、新しい結果を読みこめませんでした。「読み直す」を押してください。';
      } else {
        undo?.();
        edit.errorAt = edit.where;
        edit.error = edit.where === origin
          ? '保存できませんでした。通信と書きこみの許可を確かめてください。'
          : '前に開いていた図での変更を保存できませんでした。通信と書きこみの許可を確かめてください。';
      }
    } finally {
      edit.saving = false;
      // ほかの図へ移っていたら、そこのフォーカスは動かさない（同じ鍵のボタンが両方の図にあるため）
      edit.update(edit.where === origin ? (written ? after : focus) : undefined);
      edit.update = null;
    }
  }
  if (unit) panel.append(unitSection(analysis, unit, selected), connections(ctx, selected, save, edit));
  else {
    if (unitId) panel.append(el('p', {}, 'この単元は、マップにありません'));
    panel.append(overview(analysis), mappings(ctx, save));
  }
  root.replaceChildren(el('div', { class: 'dashboard' },
    !index.mapWritable && el('div', { class: 'notices' },
      'マップを直すには、Firebase の規則に先生用の置き場所を足す必要があります（docs/setup/rules.md）'), status, alert, panel));
  if (selected) panel.querySelector('.map-grid a[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (edit.focusAfter === here) panel.querySelector('.map-detail h2')?.focus({ preventScroll: true });
  edit.focusAfter = null;
}
