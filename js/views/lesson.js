import { CONFIG } from '../config.js';
import { el } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { stackedBarParts } from '../lib/charts.js';
import { lessonLabel, lessonSummary, supportGroups } from '../lesson-logic.js';
import { routeHash } from '../router.js';
import { questionComposer, reviewCard } from './notebook.js';

function studentsLink(text, filter, key) {
  return el('a', { href: routeHash('students', { filter }), 'data-focus-key': 'list:' + key }, text, icon('arrow'));
}

function hero(ctx, summary) {
  const { analysis: a, index, classId } = ctx.state;
  const { lesson, lessons, students } = a;
  const stat = (symbol, title, value, unit) => el('div', {}, el('dt', {}, icon(symbol), title),
    el('dd', {}, el('b', {}, value), ' ', unit));
  const picker = el('select', { 'aria-label': '授業を切り替える', 'data-focus-key': 'lesson:date',
    onChange: e => ctx.store.selectLesson(e.target.value || null) },
    [...lessons].reverse().map(l => el('option', { value: l.id }, lessonLabel(l))),
    el('option', { value: '' }, '単元全体'));
  picker.value = lesson.id;
  const art = a.unitId !== 'light' ? 'science' : /レンズ|焦点/.test(lesson.title) ? 'lens'
    : /全反射/.test(lesson.title) ? 'reflection' : 'science';
  return el('section', { class: 'lesson-hero ' + art },
    el('div', { class: 'breadcrumbs' }, index?.classes?.[classId]?.name, icon('right'), a.unit?.title, icon('right'),
      '第' + (lessons.findIndex(l => l.id === lesson.id) + 1) + '時'),
    el('div', { class: 'lesson-title' }, el('h2', {}, lesson.title || '題名なし'),
      el('label', { class: 'date-picker' }, icon('calendar'), lesson.date || '日付なし', icon('down'), picker)),
    el('dl', { class: 'lesson-stats' },
      stat('clip', '振り返り', summary.submitted.size, '/ ' + students.length + ' 人'),
      stat('chat', '疑問の記入', summary.questions.length, '人'),
      stat('star', '平均自己評価', summary.average, '/ ' + CONFIG.selfEval.max)),
    summary.rated !== summary.submitted.size && el('small', {}, '自己評価の記入 ' + summary.rated + ' 人'));
}

function questionsPanel(a, summary, composer) {
  const { submitted, questions } = summary;
  const missing = a.students.filter(s => !submitted.has(s.sid));
  const link = (st, area, text) => el('a', { href: routeHash('student', { sid: st.sid }),
    'data-focus-key': area + ':student:' + st.sid, 'aria-label': st.label + 'の振り返り' }, text);
  const line = st => {
    const { level, question } = st.record;
    const row = el('article', { class: 'question-record' },
      el('span', { class: 'student-number' }, st.label),
      el('div', {}, el('p', { class: 'note' }, question),
        el('div', { class: 'question-meta' }, '自己評価 ' + (level ?? '—'),
          level != null && el('span', { class: 'dots', 'aria-hidden': 'true' },
            Array.from({ length: CONFIG.selfEval.max }, (_, i) => el('i', { class: i < level ? 'filled' : '' }))),
          link(st, 'question', ['原文を見る', icon('right')]))));
    composer?.compose(row, st);
    return row;
  };
  const rest = questions.slice(CONFIG.view.reflectionFirst);
  return el('section', { class: 'lesson-focus' },
    el('div', { class: 'panel-heading' }, el('h2', {}, icon('chat'), '生徒の疑問', el('span', { class: 'count' }, questions.length)),
      studentsLink('全員の振り返り', null, 'all')),
    questions.length ? questions.slice(0, CONFIG.view.reflectionFirst).map(line)
      : el('p', {}, submitted.size ? '疑問の記入 0 人。「全員の振り返り」で分かったことを確認できます。' : 'この授業の振り返りはまだありません。'),
    rest.length > 0 && el('details', { 'data-open-key': 'questions:more' },
      el('summary', { 'data-focus-key': 'questions:more' }, '残り ' + rest.length + ' 人の疑問を見る'), rest.map(line)),
    missing.length > 0 && el('details', { 'data-open-key': 'lesson:missing' },
      el('summary', { 'data-focus-key': 'lesson:missing' }, 'この授業の記録なし（' + missing.length + ' 人）'),
      el('p', {}, '未提出・欠席などの理由は、この記録からは分かりません。未理解という判定ではありません。'),
      el('div', { class: 'items' }, missing.map(st => link(st, 'missing', st.label)))),
    el('p', { class: 'lesson-hint' }, icon('info'), '疑問は学びの手がかりです。記入の有無だけで理解度は判断できません。'));
}

function supportPanel(a) {
  const counts = Object.fromEntries(supportGroups.map(([id]) => [id, a.support.filter(s => s.group === id).length]));
  const parts = stackedBarParts(counts, Object.keys(counts));
  const attrs = filter => ({ href: routeHash('students', { filter }), 'data-focus-key': 'lesson:' + filter });
  return el('section', { class: 'lesson-support' },
    el('div', { class: 'panel-heading' }, el('h2', {}, icon('students'), '声かけ候補'),
      studentsLink('一覧を見る', 'support', 'support')),
    a.support.length ? el('div', { class: 'support-chart' },
      el('a', { class: 'support-ring', ...attrs('support'), 'aria-label': '声かけ候補 ' + a.support.length + ' 人の一覧' },
        el('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' },
          parts.filter(p => p.width).map(({ id, x, width }) => el('circle', {
            class: 'reason-' + id, cx: 50, cy: 50, r: 43, pathLength: 100, fill: 'none',
            'stroke-width': 12, 'stroke-dasharray': Math.max(width * .85, width - .75) + ' 100',
            'stroke-dashoffset': -x
          }))),
        el('span', {}, el('b', {}, a.support.length), '人', el('small', {}, '全' + a.students.length + '人中'))),
      el('div', { class: 'support-legend' }, supportGroups.map(([id, label]) =>
        el('a', { class: 'reason-' + id, ...attrs(id) }, label, el('b', {}, counts[id], '人'), icon('right')))))
      : el('p', {}, '現在の条件に当てはまる候補はいません。'),
    el('p', { class: 'lesson-hint' }, '自己評価は今回の授業、解答は単元全体が対象です。'));
}

export function lessonHome(root, ctx) {
  const a = ctx.state.analysis;
  if (!a.lesson) return el('section', { class: 'lesson-focus' }, el('h2', {}, '単元全体を表示しています'),
    el('p', {}, a.lessons?.length ? '上の「授業」で対象を選ぶと、その授業の疑問から次の準備へ進めます。'
      : 'この単元に対応する授業がありません。学習内容マップで授業ログの単元との対応を確認してください。'));
  const summary = lessonSummary(a);
  const composer = questionComposer(ctx);
  const review = reviewCard(ctx);
  const jump = (name, label, symbol) => el('button', { class: 'secondary', 'data-focus-key': 'jump:' + name,
    onClick: () => {
      const target = root.querySelector('.' + name);
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    } }, icon(symbol), label, icon('down'));
  return el('div', { class: 'lesson-home' },
    hero(ctx, summary),
    el('div', { class: 'lesson-jumps' }, jump('lesson-support', '声かけ候補', 'students'),
      review && jump('review-card', '前回の手立て', 'history')),
    el('div', { class: 'lesson-columns' }, questionsPanel(a, summary, composer),
      el('div', { class: 'lesson-aside' }, supportPanel(a), review, composer?.panel)));
}
