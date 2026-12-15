import { CONFIG } from '../config.js';
import { lessonLabel, reflectionRows } from '../lesson-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { renderResult } from './ai-box.js';

export function historySnapshot(root) {
  return { historyLesson: root.querySelector('#history-lesson')?.value,
    historyOpen: [...root.querySelectorAll('.lesson-history details')].filter(d => d.open).map(d => d.getAttribute('data-open-key')) };
}

export function historyPanel(ctx) {
  const { state, source, store } = ctx;
  const { analysis: a, classId, unitId, lessonId } = state;
  if (!a.lesson || !source?.savedLessonIds) return null;
  const earlier = a.lessons.slice(0, a.lessons.findIndex(l => l.id === lessonId)).reverse();
  const panel = el('section', { class: 'lesson-history' }, el('h2', {}, '前の準備メモと今回の振り返り'),
    el('p', { class: 'panel-description' }, '前に考えた補足と、今回の生徒の言葉を見比べます。案を実施したか、効果があったかは、この記録だけでは判断しません。'));
  if (!earlier.length) {
    panel.append(el('p', {}, 'この単元では最初の授業です。準備メモを作ると、次の授業からここで比較できます。'));
    return panel;
  }
  const uid = source.uid?.();
  const current = () => panel.isConnected && source.uid?.() === uid
    && store.state?.classId === classId && store.state?.unitId === unitId && store.state?.lessonId === lessonId;
  const output = el('div', {}, el('p', { role: 'status' }, '保存済みの授業を読みこみ中…'));
  const picker = el('select', { id: 'history-lesson', 'data-focus-key': 'history:lesson', onChange: load });
  const selector = el('div');
  let request = 0;
  const rows = reflectionRows(a);
  function currentRecords() {
    const row = ({ sid, label, record: r }) => el('article', { class: 'comparison-record' },
      el('a', { href: routeHash('student', { sid }), 'data-focus-key': 'history:current:' + sid }, label, 'の原文を見る →'),
      el('small', {}, '　自己評価 ', r.level ?? '—'),
      ['learned', 'question', 'memo'].map((field, i) => r[field]?.trim() && el('p', { class: 'note' },
        el('strong', {}, ['分かったこと', '疑問', 'メモ'][i], '：'), r[field])));
    const rest = rows.slice(CONFIG.view.reflectionFirst);
    return el('div', {}, el('h3', {}, '今回：', lessonLabel(a.lesson)),
      !rows.length && el('p', {}, 'この授業の振り返りはまだありません。'),
      rows.slice(0, CONFIG.view.reflectionFirst).map(row),
      rest.length > 0 && el('details', { 'data-open-key': 'history:more' },
        el('summary', { 'data-focus-key': 'history:more' }, `残り ${rest.length} 人の記述を見る`), rest.map(row)));
  }
  async function load() {
    const ticket = ++request;
    const id = picker.value;
    output.replaceChildren(el('p', { role: 'status' }, '前の準備メモを読みこみ中…'));
    try {
      const saved = await source.loadAi('class', classId, unitId, undefined, id);
      if (!current() || ticket !== request) return;
      const old = el('div', {}, el('h3', {}, '前回：', lessonLabel(earlier.find(l => l.id === id))));
      old.append(saved ? renderResult('class', saved, { students: a.students, readOnly: true })
        : el('p', {}, 'この授業のメモは見つからないか、読み取れない形式です。'));
      // 今回のメモと開閉・フォーカスの識別子を分ける。
      for (const node of old.querySelectorAll('[data-focus-key]')) {
        node.setAttribute('data-focus-key', 'history:' + id + ':' + node.dataset.focusKey);
      }
      for (const node of old.querySelectorAll('details')) {
        node.setAttribute('data-open-key', 'history:' + id + ':' + node.getAttribute('data-open-key'));
      }
      old.append(el('button', { class: 'secondary', onClick: () => store.selectLesson(id) }, 'この授業を開く'));
      output.replaceChildren(el('div', { class: 'comparison-grid' }, old, currentRecords()));
      for (const node of output.querySelectorAll('details')) {
        node.open = ctx.restore?.historyOpen?.includes(node.getAttribute('data-open-key')) ?? false;
      }
    } catch {
      if (current() && ticket === request) output.replaceChildren(el('p', { role: 'alert' }, '前の準備メモを読めませんでした。'),
        el('button', { onClick: load }, '読み直す'));
    }
  }
  async function list() {
    try {
      const ids = new Set(await source.savedLessonIds(classId, unitId, earlier));
      if (!current()) return;
      const saved = earlier.filter(l => ids.has(l.id));
      if (!saved.length) {
        output.replaceChildren(el('p', {}, '前の授業の保存済みメモはまだありません。以前の単元単位のメモは、上の「授業」で「単元全体」を選ぶと読めます。'));
        return;
      }
      picker.replaceChildren(...saved.map(l => el('option', { value: l.id }, lessonLabel(l))));
      picker.value = ids.has(ctx.restore?.historyLesson) ? ctx.restore.historyLesson : saved[0].id;
      selector.replaceChildren(el('label', { class: 'filter-field' }, '比べる準備メモ', picker));
      await load();
    } catch {
      if (current()) output.replaceChildren(el('p', { role: 'alert' }, '保存済みの授業を読めませんでした。'), el('button', { onClick: list }, '読み直す'));
    }
  }
  panel.append(selector, output);
  list();
  return panel;
}
