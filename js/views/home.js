import { STAGES, stageInfo } from '../config.js';
import { evidenceLines, rikaStatus } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';

function studentLink(st, area, extra = '') {
  return el('a', { 'data-focus-key': area + ':student:' + st.sid, href: routeHash('student', { sid: st.sid }) }, st.label, extra);
}

function conceptLink(c, area) {
  const [unitId, conceptId] = c.key.split('/');
  return el('a', { 'data-focus-key': area + ':concept:' + c.key, href: routeHash('concept', { unitId, conceptId }) }, c.title);
}

function insights(a, classData) {
  const row = (name, ...items) => el('div', { class: 'insight' },
    el('strong', {}, name), el('div', { class: 'items' }, ...items));
  const gaps = a.students.filter(s => a.selfEval[s.sid]?.gap);
  const weak = a.weak[0];
  const unused = a.students.filter(s => rikaStatus(classData, s) === 'unused');
  const unread = a.students.filter(s => rikaStatus(classData, s) === 'unread');
  const reasons = a.support.length ? el('details', {},
    el('summary', { 'data-focus-key': 'support-reasons' }, '理由を見る'),
    a.support.map(s => el('p', {}, s.label + '　' + s.reasons.join('。')))) : null;
  return el('section', { class: 'insights' }, el('h2', {}, '今、確かめること'),
    a.concepts.length > 0 && [
      row('要支援の候補', `${a.support.length} 人`, a.support.map(s => studentLink(s, 'support')), reasons),
      row('クラスで弱い項目', weak ? conceptLink(weak, 'weak') : '測定ずみの人数が足りません',
        weak && `（理解以上 ${weak.understoodRate}%）`),
      row('自己評価と差が大きい生徒', `${gaps.length} 人`,
        gaps.map(s => studentLink(s, 'gap', a.selfEval[s.sid].gap === 'over' ? '（自信が高い）' : '（自信が低い）'))),
      row('未測定が多い生徒', `${a.unmeasuredMany.length} 人`,
        a.unmeasuredMany.map(s => studentLink(s, 'many')), 'データ不足です。未理解ではありません')
    ],
    unread.length > 0 && row('生徒の情報を読みこめませんでした', unread.map(s => studentLink(s, 'unread'))),
    unused.length > 0 && row('理科クエストを使っていません', unused.map(s => studentLink(s, 'unused'))),
    a.unknownConcepts.length > 0 && row('マップに無い項目', a.unknownConcepts.join('、')),
    a.unmappedLessonUnits.length > 0 && row('結べない単元',
      el('a', { 'data-focus-key': 'map', href: routeHash('map') }, a.unmappedLessonUnits.map(u => u.name).join('、')), '対応が決まっていません'),
    a.badLogs.length > 0 && row('読めなかった記録', a.badLogs.map(s => studentLink(s, 'bad', `（${s.count} 件）`))));
}

function overview(o) {
  const pct = n => n == null ? '—' : n + '%';
  const metric = (name, value) => el('div', {}, el('dt', {}, name), el('dd', {}, value));
  return el('section', { class: 'overview' }, el('h2', {}, '単元の集計'),
    el('dl', {}, metric('平均正答率', pct(o.rate)), metric('1 回目の正答率', pct(o.firstTryRate)),
      metric('測定ずみ', `${o.measured}/${o.total} 人`)));
}

function distribution(a) {
  return el('section', {}, el('h2', {}, '理解度の分布'),
    el('div', { class: 'legend' }, STAGES.map(s => el('span', {}, stageCell({ stage: s.id }), s.label))),
    a.concepts.map(c => {
      const counts = a.distribution[c.key];
      const bar = stackedBar(counts);
      return el('div', { class: 'distribution', title: bar.getAttribute('aria-label') }, conceptLink(c, 'distribution'), bar);
    }));
}

function showEvidence(dialog, a, sid, key) {
  const st = a.students.find(s => s.sid === sid);
  const concept = a.concepts.find(c => c.key === key);
  if (!st || !concept) {
    dialog.close();
    return;
  }
  const result = a.cells[sid][key];
  dialog.dataset.sid = sid;
  dialog.dataset.key = key;
  const heading = st.label + '　' + concept.title;
  const stage = stageInfo(result.stage).label;
  dialog.setAttribute('aria-label', heading);
  dialog.querySelector('div').replaceChildren(el('h2', {}, heading),
    el('strong', {}, stage, result.score == null ? '　データ不足です。未理解ではありません' : `　${result.score} 点`),
    ...evidenceLines(result).map(line => el('p', {}, line)));
  if (!dialog.open) dialog.showModal();
}

const cellKey = (sid, key) => 'cell:' + sid + ':' + key;

function heatmap(a, dialog) {
  const header = el('tr', {}, el('th', { scope: 'col' }, '生徒'),
    a.concepts.map(c => el('th', { scope: 'col' }, conceptLink(c, 'heatmap'))));
  const rows = a.students.map(st => el('tr', {},
    el('th', { scope: 'row' }, studentLink(st, 'heatmap')),
    a.concepts.map(c => el('td', {}, stageCell(a.cells[st.sid][c.key], {
      focusKey: cellKey(st.sid, c.key), title: st.label + '　' + c.title,
      onClick: () => showEvidence(dialog, a, st.sid, c.key)
    })))));
  return el('section', {}, el('h2', {}, '生徒 × 学習項目'),
    el('p', {}, 'ますを押すと判定の根拠が出ます。灰色のしま（・）は未測定です。'),
    el('div', { class: 'heatmap' }, el('table', { 'aria-label': '生徒 × 学習項目' },
      el('thead', {}, header), el('tbody', {}, rows))));
}

export function render(root, ctx) {
  const a = ctx.state.analysis;
  if (!a.students.length || !a.concepts.length) {
    root.replaceChildren(el('section', {}, !a.students.length ? 'このクラスには生徒がいません'
      : 'この単元は、理科クエストの教材がまだありません'));
    if (a.students.length) root.append(insights(a, ctx.state.classData));
    return;
  }

  // 更新時にも小窓を閉じず、同じ生徒・項目の根拠を出し直す
  let dialog = root.querySelector('dialog');
  if (!dialog) {
    dialog = el('dialog', { onClose: () => {
      const key = cellKey(dialog.dataset.sid, dialog.dataset.key);
      const cell = [...root.querySelectorAll('.heatmap button')].find(n => n.dataset.focusKey === key);
      cell?.focus({ preventScroll: true });
    } }, el('div'), el('button', { 'data-focus-key': 'dialog-close', onClick: () => dialog.close() }, '閉じる'));
    root.replaceChildren(el('div', { class: 'dashboard' }), dialog);
  }
  const left = root.querySelector('.heatmap')?.scrollLeft ?? 0;
  const expanded = root.querySelector('details')?.open;
  root.querySelector('.dashboard').replaceChildren(insights(a, ctx.state.classData),
    ...(a.overview.rate === null ? [el('p', {}, 'この単元には、まだ解答のデータがありません。')] : []),
    el('div', { class: 'summary' }, overview(a.overview), distribution(a)), heatmap(a, dialog));
  root.querySelector('.heatmap').scrollLeft = left;
  if (expanded && root.querySelector('details')) root.querySelector('details').open = true;
  if (dialog.open) showEvidence(dialog, a, dialog.dataset.sid, dialog.dataset.key);
}
