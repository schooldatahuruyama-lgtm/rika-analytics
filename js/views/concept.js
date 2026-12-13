import { analyze } from '../analysis.js';
import { STAGES, stageInfo } from '../config.js';
import { conceptByKey, unitById } from '../map-data.js';
import { linksOf } from '../map-logic.js';
import { stageCounts } from '../score-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';

function problems(rows) {
  return el('section', {}, el('h2', {}, '問題ごとの 1 回目の正答率'),
    !rows.length ? 'まだ記録がありません' : el('table', { class: 'records' },
      el('thead', {}, el('tr', {}, ['問題', '解答人数', '正答率'].map(t => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, rows.map(p => el('tr', {},
        el('td', { class: 'question' }, p.hard && el('strong', {}, '★ 難しい問題　'), p.text || p.problemId),
        el('td', {}, p.n + ' 人'), el('td', {}, p.rate + '%'))))));
}

function studentsByStage(a, key) {
  const order = ['none', 'partial', 'understood', 'retained', 'applied', 'unmeasured'];
  return el('section', {}, el('h2', {}, '段階ごとの生徒'), order.map(id => {
    const students = a.students.filter(s => a.cells[s.sid][key].stage === id);
    return el('div', { class: 'insight' },
      el('strong', {}, id === 'unmeasured' ? 'データ不足' : stageInfo(id).label, `　${students.length} 人`),
      el('div', { class: 'items' }, students.map(s =>
        el('a', { href: routeHash('student', { sid: s.sid }) }, s.label))));
  }));
}

function connections(a, key) {
  const links = linksOf(a.links, key);
  const groups = [['prereq', '前提'], ['related', '関連'], ['advanced', '発展']];
  return el('section', {}, el('h2', {}, 'つながりのある項目'),
    groups.map(([kind, label]) => el('div', {}, el('h3', {}, label),
      !links[kind].length && 'なし',
      links[kind].map(k => {
        const c = conceptByKey(k);
        const counts = a.distribution[k] ?? stageCounts(a.students.map(s =>
          a.all[s.sid][k] ?? { stage: 'unmeasured' }));
        const bar = stackedBar(counts);
        return el('div', { class: 'distribution', title: bar.getAttribute('aria-label') },
          el('a', { href: routeHash('concept', c) }, unitById(c.unitId).title + '　' + c.title), bar);
      }))));
}

export function render(root, ctx) {
  const { unitId, conceptId } = ctx.route.params;
  const key = unitId + '/' + conceptId;
  const c = conceptByKey(key);
  if (!c) {
    root.replaceChildren(el('section', {}, 'この項目は、マップにありません'));
    return;
  }
  const { analysis, classData, index, loadedAt } = ctx.state;
  // 別の単元からたどった場合も、表示する項目の問題と生徒を集計する
  const a = unitId === analysis.unitId ? analysis : analyze({ classData, index, unitId, now: loadedAt });
  const counts = a.distribution[key];
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('section', {}, el('h2', {}, a.unit.title + '　' + c.title),
      el('h3', {}, 'クラスの分布'), stackedBar(counts),
      el('div', { class: 'legend' }, STAGES.map(s =>
        el('span', {}, stageCell({ stage: s.id }), s.label + ' ' + counts[s.id] + ' 人')))),
    problems(a.problems[key]), studentsByStage(a, key), connections(a, key)));
}
