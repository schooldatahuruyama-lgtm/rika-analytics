import { backLink } from './shell.js';
import { conceptSummary } from '../analysis.js';
import { CONFIG, STAGES, stageInfo } from '../config.js';
import { conceptByKey, unitById } from '../map-data.js';
import { linksOf } from '../map-logic.js';
import { stageCounts } from '../score-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';

function problemTable(rows) {
  return el('table', { class: 'records' },
    el('thead', {}, el('tr', {}, ['問題', '解答人数', '正答率'].map(t => el('th', { scope: 'col' }, t)))),
    el('tbody', {}, rows.map(p => el('tr', {},
      el('td', { class: 'question' }, p.hard && el('strong', {}, '★ 難しい問題　'), p.text || p.problemId),
      el('td', {}, p.n + ' 人'), el('td', {}, p.rate + '%')))));
}

function problems(rows) {
  const first = CONFIG.view.answerFirst;
  return el('section', {}, el('h2', {}, '問題ごとの 1 回目の正答率'),
    rows.length ? problemTable(rows.slice(0, first)) : 'まだ記録がありません',
    rows.length > first && el('details', { 'data-open-key': 'problems-more' },
      el('summary', { 'data-focus-key': 'problems-more' }, `残り ${rows.length - first} 問を見る`),
      problemTable(rows.slice(first))));
}

function studentsByStage(byStage) {
  const order = ['none', 'partial', 'understood', 'retained', 'applied', 'unmeasured'];
  return el('section', {}, el('h2', {}, '段階ごとの生徒'), order.map(id => {
    const students = byStage[id];
    return el('div', { class: 'insight' },
      el('strong', {}, stageInfo(id).label, `　${students.length} 人`,
        id === 'unmeasured' && el('small', {}, '未理解ではありません')),
      el('div', { class: 'items' }, students.map(s =>
        el('a', { 'data-focus-key': 'student:' + s.sid, href: routeHash('student', { sid: s.sid }) }, s.label))));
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
          el('a', { 'data-focus-key': kind + ':concept:' + k, href: routeHash('concept', c) },
            unitById(c.unitId).title + '　' + c.title), bar, el('small', {}, bar.getAttribute('aria-label')));
      }))));
}

export function render(root, ctx) {
  const { unitId, conceptId } = ctx.route.params;
  const key = unitId + '/' + conceptId;
  const c = conceptByKey(key);
  if (!c) {
    root.replaceChildren(el('section', {}, backLink(ctx.back), el('p', {}, 'この項目は、マップにありません')));
    return;
  }
  const { analysis } = ctx.state;
  const { distribution: counts, problems: rows, byStage } = conceptSummary(analysis, key);
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('section', {}, backLink(ctx.back), el('h2', {}, unitById(unitId).title + '　' + c.title),
      el('h3', {}, 'クラスの分布'), stackedBar(counts),
      el('div', { class: 'legend' }, STAGES.map(s =>
        el('span', {}, stageCell({ stage: s.id }), s.label + ' ' + counts[s.id] + ' 人')))),
    studentsByStage(byStage), problems(rows), connections(analysis, key)));
}
