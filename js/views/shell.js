import { el } from '../lib/dom.js';
import { UNITS } from '../map-data.js';
import { routeHash } from '../router.js';
import { classesOfYear } from '../store.js';
import { lessonLabel } from '../lesson-logic.js';

const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const option = (value, label) => el('option', { value }, label);
const navigation = [
  ['home', 'ホーム', '▦', '総合ダッシュボード', 'クラスの理解度と、次の指導を確認する'],
  ['students', '生徒別分析', '♙', '生徒別分析', '気になる生徒を選び、振り返りと学習状況を確認する'],
  ['growth', '成長と定着', '↗', '成長と定着', '学習の積み重ねと、理解の変化をたどる'],
  ['map', '学習内容マップ', '⌘', '学習内容マップ', '学ぶ順序と、項目どうしのつながりを見る'],
  ['ai', 'AI の案', '✧', 'AI 指導サポート', '授業の準備メモを作り、次の手立てを考える']
];

export function backLink(back) {
  return back
    ? el('a', { 'data-focus-key': 'nav:back', href: back.hash }, '← ' + back.label + 'にもどる')
    : el('a', { 'data-focus-key': 'nav:home', href: routeHash('home') }, '← ホーム');
}

function controls(store) {
  const select = (id, label, change, ...items) => el('label', { class: 'filter-field' },
    el('span', {}, label), el('select', {
      id, 'aria-label': label, onChange: e => change(e.target.value)
    }, ...items));
  const grades = [...new Set(UNITS.map(u => u.grade))];
  return el('div', { class: 'controls', 'aria-label': '分析するクラスと単元と授業' },
    select('year', '年度', store.selectYear),
    select('class', 'クラス', store.selectClass),
    select('unit', '単元', store.selectUnit, grades.map(grade =>
      el('optgroup', { label: grade + '年' }, UNITS.filter(u => u.grade === grade).map(u => option(u.id, u.title))))),
    select('lesson', '授業', value => store.selectLesson(value || null)),
    el('span', { class: 'scope-note' }),
    el('div', { class: 'reload' }, el('button', { class: 'secondary', onClick: store.refresh }, '読み直す'),
      el('time', { title: '最後に読みこんだ時刻' })));
}

// 選択肢に変化がないときは開いている選択欄を作り直さない
function setOptions(select, items) {
  if (select.length !== items.length || items.some(([value, label], i) =>
    select[i].value !== String(value) || select[i].textContent !== label)) {
    select.replaceChildren(...items.map(([value, label]) => option(value, label)));
  }
}

export function render(root, ctx) {
  const { state, source, store, route, navigate } = ctx;
  const ready = state.status === 'ready';
  if (!root.querySelector('main') || ready !== !!root.querySelector('nav')) {
    root.replaceChildren(
      el('a', { class: 'skip-link', href: '#main-content', onClick: e => {
        e.preventDefault(); root.querySelector('main').focus();
      } }, '本文へ移動'),
      el('aside', { class: 'sidebar' },
        el('div', { class: 'brand' }, el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '▥'),
          el('div', {}, el('strong', {}, '理科学習分析'), el('small', {}, 'LEARNING ANALYTICS'))),
        ready && el('nav', { 'aria-label': 'メインメニュー' }, navigation
          .map(([name, label, symbol]) => {
            const hash = routeHash(name);
            return el('a', { href: hash, 'aria-label': label, 'data-symbol': symbol, 'data-focus-key': 'menu:' + name,
              onClick: e => navigate?.(hash, e) }, label);
          })),
        el('div', { class: 'sidebar-note' }, el('strong', {}, '教師専用画面'),
          el('p', {}, '理科クエスト・授業ログ連携'))),
      el('div', { class: 'workspace' },
        el('header', { class: 'page-header' },
          el('div', { class: 'page-heading' }, el('div', {}, el('h1', {}, '理科学習分析'), el('p', { class: 'page-description' })),
            source.demo && el('div', { class: 'demo' }, '練習モード（架空のデータ）')),
          ready && controls(store)),
        el('div', { class: 'notices', role: 'status' }), el('main', { id: 'main-content', tabindex: '-1' }),
        el('footer', {}, el('button', { class: 'secondary', 'data-focus-key': 'clear-local', onClick: () => {
          if (confirm('この端末に取り置いた記録を消しますか？（記録そのものは消えません）')) store.clearLocal();
        } }, 'この端末のデータを消す'))));
  }

  if (ready) {
    const current = route.name === 'student' ? 'students' : route.name === 'concept' ? 'home' : route.name;
    const meta = navigation.find(([name]) => name === current) ?? navigation[0];
    root.querySelector('h1').textContent = meta[3];
    root.querySelector('.page-description').textContent = meta[4];
    const year = root.querySelector('#year');
    const group = root.querySelector('#class');
    const unit = root.querySelector('#unit');
    const lesson = root.querySelector('#lesson');
    setOptions(year, state.years.map(y => [y, y + '年度']));
    setOptions(group, classesOfYear(state.index, state.year).map(([id, c]) => [id, c.name]));
    setOptions(lesson, [...(state.lessons ?? []).slice().reverse().map(l => [l.id, lessonLabel(l)]),
      ['', '単元全体（以前のメモもここ）']]);
    root.querySelector('.scope-note').textContent = state.lessonId
      ? '振り返り：選択授業 ／ 解答集計：単元内の全記録'
      : '集計範囲：単元内の全記録';
    if (!state.refreshing) {
      year.value = state.year;
      group.value = state.classId;
      unit.value = state.unitId;
      lesson.value = state.lessonId ?? '';
    }
    const button = root.querySelector('.controls button');
    button.disabled = state.refreshing;
    button.textContent = state.refreshing ? '読みこみ中…' : '読み直す';
    const loaded = time.format(state.loadedAt);
    root.querySelector('time').textContent = loaded;
    for (const link of root.querySelectorAll('.sidebar nav a')) {
      if (link.hash === routeHash(current)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const notices = [...state.notices, ...(state.classData.problems ?? [])];
    if (state.notices.length) notices.push(`最後に読みこんだのは ${loaded} です`);
    root.querySelector('.notices').replaceChildren(...notices.map(s => el('div', {}, s)));
  }
  return root.querySelector('main');
}
