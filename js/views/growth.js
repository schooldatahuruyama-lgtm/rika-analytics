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
        measured > 0 && el('progress', { max: measured, value: done, 'aria-label': c.title + 'の定着' }),
        measured ? `${percent.format(done / measured)}（測定ずみ ${measured} 人中 ${done} 人）` : 'データ不足');
    }),
    el('a', { href: routeHash('students', { filter: 'unscored' }), 'data-focus-key': 'growth:unscored' },
      '単元の点が未測定の生徒を見る →'));
}

export function render(root, ctx) {
  const a = ctx.state.analysis;
  if (!a.weeks.length) {
    root.replaceChildren(el('section', {}, 'まだ記録がありません'));
    return;
  }
  const students = a.students.length;
  const concepts = a.concepts.length;
  const last = a.weeks.at(-1), before = a.weeks.at(-2);
  const delta = last.avg != null && before?.avg != null ? last.avg - before.avg : null;
  const measured = week => Object.values(week.scores).filter(Number.isFinite).length;
  const labels = a.weeks.map(w => weekLabel(w.end));
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('div', { class: 'lesson-columns growth-pair' },
      el('section', {}, el('h2', {}, '週ごとのクラスの平均点'),
        el('p', { class: 'panel-description' }, '単元全体の解答から計算。最終週は現在までの集計です。'),
        el('div', { class: 'chart-scroll' }, lineChart(a.weeks.map(w => w.avg), labels)),
        delta !== null && el('p', { class: 'week-delta' }, '前週比 ', el('strong', {}, delta > 0 ? '+' : '', delta, '点'),
          '　測定済み ', measured(before), '人 → ', measured(last), '人',
          el('br'), '測定できた生徒は週によって変わります。指導の効果はこの差だけでは判断できません。')),
      retention(a)),
    el('section', {}, el('h2', {}, '週ごとの段階の数'),
      el('p', {}, `生徒 ${students} 人 × 学習項目 ${concepts} 個 ＝ ${students * concepts} 件を、段階ごとに数えています。`),
      el('div', { class: 'legend' }, STAGES.map(s => el('span', {}, stageCell({ stage: s.id }), s.label))),
      a.weeks.map(w => {
        const bar = stackedBar(w.counts, { unit: '件' });
        return el('div', { class: 'distribution week', title: bar.getAttribute('aria-label') },
          el('span', {}, formatDate(w.end), '　', w.avg == null ? '未測定' : w.avg + ' 点'), bar,
          el('small', {}, bar.getAttribute('aria-label')));
      }))));
}
