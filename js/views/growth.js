import { STAGES } from '../config.js';
import { formatDate, weekLabel } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { lineChart, stackedBar, stageCell } from '../lib/charts.js';

const percent = new Intl.NumberFormat('ja-JP', { style: 'percent' });

function retention(a) {
  return el('section', {}, el('h2', {}, '定着の確認が済んだ割合'),
    a.concepts.map(c => {
      const counts = a.distribution[c.key];
      const measured = a.students.length - counts.unmeasured;
      const done = counts.retained + counts.applied;
      const [unitId, conceptId] = c.key.split('/');
      return el('div', { class: 'distribution' },
        el('a', { 'data-focus-key': 'concept:' + c.key, href: routeHash('concept', { unitId, conceptId }) }, c.title),
        measured ? `${percent.format(done / measured)}（測定ずみ ${measured} 人中 ${done} 人）` : 'データ不足');
    }));
}

export function render(root, ctx) {
  const a = ctx.state.analysis;
  if (!a.weeks.length) {
    root.replaceChildren(el('section', {}, 'まだ記録がありません'));
    return;
  }
  const labels = a.weeks.map(w => weekLabel(w.end));
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('section', {}, el('h2', {}, '週ごとのクラスの平均点'),
      el('div', { class: 'chart-scroll' }, lineChart(a.weeks.map(w => w.avg), labels))),
    el('section', {}, el('h2', {}, '週ごとの段階の人数'),
      el('p', {}, '各生徒を学習項目ごとに数えた延べ人数です。'),
      el('div', { class: 'legend' }, STAGES.map(s => el('span', {}, stageCell({ stage: s.id }), s.label))),
      a.weeks.map(w => {
        const bar = stackedBar(w.counts);
        return el('div', { class: 'distribution week', title: bar.getAttribute('aria-label') },
          el('span', {}, formatDate(w.end), '　', w.avg == null ? '未測定' : w.avg + ' 点'), bar,
          el('small', {}, bar.getAttribute('aria-label')));
      })),
    retention(a)));
}
