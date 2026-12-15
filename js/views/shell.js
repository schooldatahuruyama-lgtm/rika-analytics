import { el } from '../lib/dom.js';
import { UNITS } from '../map-data.js';
import { routeHash } from '../router.js';
import { classesOfYear } from '../store.js';

const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const option = (value, label) => el('option', { value }, label);

export function backLink(back) {
  return back
    ? el('a', { 'data-focus-key': 'nav:back', href: back.hash }, '← ' + back.label + 'にもどる')
    : el('a', { 'data-focus-key': 'nav:home', href: routeHash('home') }, '← ホーム');
}

function controls(store) {
  const select = (id, label, change, ...items) => el('select', {
    id, 'aria-label': label, onChange: e => change(e.target.value)
  }, ...items);
  const grades = [...new Set(UNITS.map(u => u.grade))];
  return el('div', { class: 'controls' },
    select('year', '年度', store.selectYear),
    select('class', 'クラス', store.selectClass),
    select('unit', '単元', store.selectUnit, grades.map(grade =>
      el('optgroup', { label: grade + '年' }, UNITS.filter(u => u.grade === grade).map(u => option(u.id, u.title))))),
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
      el('header', {}, el('div', { class: 'wrap' },
        el('div', { class: 'toolbar' }, el('h1', {}, '理科学習分析'), ready && controls(store)),
        ready && el('nav', {}, [['home', 'ホーム'], ['growth', '成長と定着'], ['map', '学習内容マップ'], ['ai', 'AI の案']]
          .map(([name, label]) => {
            const hash = routeHash(name);
            return el('a', { href: hash, onClick: e => navigate?.(hash, e) }, label);
          })))),
      el('div', { class: 'wrap' },
        source.demo && el('div', { class: 'demo' }, '練習モード（架空のデータ）'),
        el('div', { class: 'notices', role: 'status' }), el('main'),
        el('footer', {}, el('button', { class: 'secondary', 'data-focus-key': 'clear-local', onClick: () => {
          if (confirm('この端末に取り置いた記録を消しますか？（記録そのものは消えません）')) store.clearLocal();
        } }, 'この端末のデータを消す'))));
  }

  if (ready) {
    const year = root.querySelector('#year');
    const group = root.querySelector('#class');
    const unit = root.querySelector('#unit');
    setOptions(year, state.years.map(y => [y, y + '年度']));
    setOptions(group, classesOfYear(state.index, state.year).map(([id, c]) => [id, c.name]));
    if (!state.refreshing) {
      year.value = state.year;
      group.value = state.classId;
      unit.value = state.unitId;
    }
    const button = root.querySelector('.controls button');
    button.disabled = state.refreshing;
    button.textContent = state.refreshing ? '読みこみ中…' : '読み直す';
    const loaded = time.format(state.loadedAt);
    root.querySelector('time').textContent = loaded;
    for (const link of root.querySelectorAll('header nav a')) {
      if (link.hash === routeHash(route.name)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const notices = [...state.notices, ...(state.classData.problems ?? [])];
    if (state.notices.length) notices.push(`最後に読みこんだのは ${loaded} です`);
    root.querySelector('.notices').replaceChildren(...notices.map(s => el('div', {}, s)));
  }
  return root.querySelector('main');
}
