import { el } from '../lib/dom.js';
import { routeHash } from '../router.js';
import { rikaStatus } from '../view-logic.js';
import { lessonLabel, supportGroups } from '../lesson-logic.js';

export function snapshot(root) {
  return { query: root.querySelector('#student-search')?.value ?? '', filter: root.querySelector('#student-filter')?.value ?? 'all' };
}

export function render(root, ctx) {
  const { analysis: a, classData } = ctx.state;
  const saved = ctx.restore ?? snapshot(root);
  const support = new Map(a.support.map(s => [s.sid, s]));
  const unmeasured = new Set(a.unmeasuredMany.map(s => s.sid));
  const search = el('input', { id: 'student-search', type: 'search', placeholder: '出席番号で検索',
    'data-focus-key': 'students:search', onInput: update });
  search.value = saved.query;
  const filter = el('select', { id: 'student-filter', 'data-focus-key': 'students:filter', onChange: update },
    [['all', 'すべての生徒'], ['support', '声かけ候補'], ...supportGroups, ['unmeasured', '未測定が多い生徒'],
      ['unscored', '単元の点が未測定'], ['question', '疑問の記入あり'], ...(a.lesson ? [['missing', 'この授業の記録なし']] : [])]
      .map(([value, title]) => el('option', { value }, title)));
  filter.value = ctx.restore?.filter ?? ctx.route?.params?.filter ?? saved.filter;
  const count = el('p', { class: 'list-count', role: 'status' });
  const list = el('div', { class: 'student-list' });
  function update() {
    const query = search.value.normalize('NFKC').replace(/番|\s/g, '');
    const group = supportGroups.find(([id]) => id === filter.value);
    const rows = a.students.filter(s => (!query || String(s.number).includes(query))
      && (filter.value !== 'support' || support.has(s.sid))
      && (!group || support.get(s.sid)?.group === group[0])
      && (filter.value !== 'unmeasured' || unmeasured.has(s.sid))
      && (filter.value !== 'unscored' || a.unitScores[s.sid]?.score == null)
      && (filter.value !== 'question' || a.selfEval[s.sid]?.lessons.some(l => l.question?.trim()))
      && (filter.value !== 'missing' || !a.selfEval[s.sid]?.lessons.length));
    count.textContent = `${a.students.length} 人中 ${rows.length} 人を表示`;
    list.replaceChildren(...rows.map(s => {
      const self = a.selfEval[s.sid];
      const last = self?.lessons.at(-1);
      const candidate = support.get(s.sid);
      const reasons = candidate?.reasons;
      const status = rikaStatus(classData, s);
      const score = a.unitScores[s.sid]?.score;
      return el('article', { class: 'student-card' },
        el('div', { class: 'student-card-heading' },
          el('a', { href: routeHash('student', { sid: s.sid }), 'data-focus-key': 'students:' + s.sid }, s.label, 'の振り返りを見る →'),
          el('span', { class: 'status-badge ' + (reasons ? 'attention' : '') },
            reasons ? (supportGroups.find(([id]) => id === candidate.group)?.[1] ?? '声かけ候補') : unmeasured.has(s.sid) ? '未測定が多い' : '学習記録あり')),
        reasons && el('p', { class: 'support-reason' }, reasons.join('。')),
        el('p', { class: 'student-excerpt' }, last
          ? `${last.date}　${last.question || last.learned || last.memo || '文章の記入なし'}` : '振り返りの記録はまだありません'),
        el('small', {}, '単元の点：', score == null ? '未測定' : score + ' 点',
          a.lesson ? '　この授業の自己評価：' : '　最新の自己評価：', last?.level ?? '記録なし',
          status === 'unused' ? '　理科クエスト未利用' : status === 'unread' ? '　記録の読みこみ失敗' : ''));
    }));
    if (!rows.length) list.append(el('p', { class: 'empty-state' }, '条件に合う生徒はいません。出席番号や絞り込みを変えてください。'));
  }
  root.replaceChildren(el('section', {}, el('h2', {}, '生徒の振り返りと学習状況'),
    el('p', { class: 'scope-label' }, '振り返りの対象：', lessonLabel(a.lesson)),
    el('p', { class: 'panel-description' }, '未測定はデータ不足です。未理解という判定ではありません。'),
    el('details', { 'data-open-key': 'student:criteria' },
      el('summary', { 'data-focus-key': 'student:criteria' }, '声かけ候補の見方'),
      el('p', {}, a.lesson ? '選んだ授業で自己評価が低い生徒と、単元全体の解答で支援の目安に当てはまった生徒です。'
        : '直近の自己評価が続けて低い生徒と、単元の解答で支援の目安に当てはまった生徒です。'),
      el('p', {}, '各生徒を１回だけ数えています。本人の言葉や授業中の様子と合わせて確認してください。')),
    el('div', { class: 'student-filters' }, el('label', {}, '出席番号', search), el('label', {}, '表示する生徒', filter)), count, list));
  update();
}
