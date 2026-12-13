import { studentBox } from './ai.js';
import { CONFIG, stageInfo } from '../config.js';
import { studentDetail } from '../analysis.js';
import { conceptByKey } from '../map-data.js';
import { evidenceLines, formatDate, gapLabel, groupTrace, rikaStatus, studentTimeline, weekLabel } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { lineChart, stageCell } from '../lib/charts.js';

const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const phases = { main: 'ふつう', retry: 'やり直し', check: '確認', review: '復習' };
const home = () => el('a', { 'data-focus-key': 'nav:home', href: routeHash('home') }, '← ホーム');
const points = n => n == null ? '未測定' : n + ' 点';

function heading(state, st, pos) {
  const a = state.analysis;
  const link = (s, key, label) => s && el('a', {
    'data-focus-key': 'nav:' + key, href: routeHash('student', { sid: s.sid })
  }, label + '（' + s.label + '）');
  const status = rikaStatus(state.classData, st);
  const self = a.selfEval[st.sid];
  return el('section', {},
    el('div', { class: 'items' }, home(), link(a.students[pos - 1], 'prev', '前の生徒'), link(a.students[pos + 1], 'next', '次の生徒')),
    el('h2', {}, state.index.classes[state.classId].name, '　', st.label, '　', el('small', {}, st.sid)),
    status === 'unread' && el('p', {}, '生徒の情報を読みこめませんでした'),
    status === 'unused' && el('p', {}, '理科クエストを使っていません'),
    el('strong', {}, a.unit.title, '　', points(a.unitScores[st.sid].score), '　自己評価 ', points(self.avg)),
    self.gap && el('p', {}, gapLabel(self.gap)));
}

function evidence(a, sid) {
  return el('section', {}, el('h2', {}, '学習項目ごとの判定と根拠'),
    a.concepts.map(c => {
      const result = a.cells[sid][c.key];
      return el('div', { class: 'evidence' },
        el('div', {}, el('a', { 'data-focus-key': 'concept:' + c.key, href: routeHash('concept', conceptByKey(c.key)) }, c.title),
          el('div', { class: 'legend' }, el('span', {}, stageCell(result), stageInfo(result.stage).label),
            result.score != null && points(result.score))),
        el('div', {}, evidenceLines(result).map(line => el('div', {}, line))));
    }));
}

function timeline(state, sid) {
  const rows = studentTimeline(state.analysis, sid);
  return el('section', {}, el('h2', {}, '単元の点の移り変わり'),
    rows.some(r => r.score != null) ? el('div', { class: 'chart-scroll' },
      lineChart(rows.map(r => r.score), rows.map(r => weekLabel(r.end)))) : 'まだ測定できていません',
    el('div', { class: 'legend' }, rows.map(r => el('span', {}, weekLabel(r.end) + '　' + points(r.score)))));
}

function trace(a, sid) {
  const items = groupTrace(a.trace[sid], a.concepts).map(item =>
    el('div', {}, stageCell(item), '　', item.unitTitle, 'の「',
      el('a', { 'data-focus-key': 'trace:concept:' + item.key, href: routeHash('concept', conceptByKey(item.key)) }, item.title),
      '」', item.stage === 'unmeasured' && '（まだ測定できていません）',
      'を再確認してみてください。「', item.targets.join('、'), '」のつまずきに関係している可能性があります。'));
  return el('section', {}, el('h2', {}, 'さかのぼりの候補'), items.length ? items : '候補はありません');
}

function answersTable(answers, shown) {
  // スマホでは表を縦に並べ直すので、読み上げ用の役割を明示する
  const body = el('tbody', { role: 'rowgroup' });
  const pageSize = CONFIG.view.answerPageSize;
  const more = el('button', { 'data-focus-key': 'answers-more', onClick: () => appendRows(pageSize) }, 'もっと見る');
  function appendRows(count) {
    const start = body.childElementCount;
    for (const r of answers.slice(start, start + count)) {
      body.append(el('tr', { role: 'row' }, el('td', { role: 'cell' }, formatDate(r.at), ' ', time.format(r.at)),
        el('td', { role: 'cell' }, r.conceptTitle), el('td', { role: 'cell', class: 'preview', title: r.text }, r.text || r.problemId),
        el('td', { role: 'cell' }, phases[r.phase] ?? r.phase), el('td', { role: 'cell' }, r.correct ? '○' : '×')));
    }
    more.hidden = body.childElementCount >= answers.length;
  }
  appendRows(shown || pageSize);
  return el('section', {}, el('h2', {}, '解答の一覧'),
    !answers.length ? 'まだ記録がありません' : el('table', { class: 'records answers', role: 'table' },
      el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ['日時', '項目', '問題文', '種類', '正誤'].map(t => el('th', { scope: 'col', role: 'columnheader' }, t)))), body), more);
}

function note(lesson, field, label) {
  const text = el('div', { class: 'note' });
  text.textContent = lesson[field] || '—';
  if (Array.from(text.textContent).length > CONFIG.view.foldLength) {
    const key = 'note:' + lesson.lessonId + ':' + field;
    return el('details', { 'data-open-key': key }, el('summary', { 'data-focus-key': key }, label), text);
  }
  return el('div', {}, el('strong', {}, label), text);
}

function reflections(lessons) {
  return el('section', {}, el('h2', {}, '授業ごとの振り返り'),
    !lessons.length && 'まだ記録がありません',
    lessons.map(l => el('div', { class: 'lesson' }, el('h3', {}, l.date, '　', l.title, '　自己評価 ', l.level ?? '—'),
      note(l, 'learned', '分かったこと'), note(l, 'question', '疑問'), note(l, 'memo', 'メモ'))));
}

export function render(root, ctx) {
  const { state } = ctx;
  const { analysis: a, classData } = state;
  const { sid } = ctx.route.params;
  const pos = a.students.findIndex(s => s.sid === sid);
  const st = a.students[pos];
  if (!st) {
    root.replaceChildren(el('section', {}, home(), el('p', {}, 'この生徒は、このクラスにいません')));
    return;
  }
  const { answers } = studentDetail(a, classData, sid);
  const shown = root.querySelector('.answers tbody')?.childElementCount;
  root.replaceChildren(el('div', { class: 'dashboard' }, heading(state, st, pos),
    evidence(a, sid), timeline(state, sid), trace(a, sid), answersTable(answers, shown),
    reflections(a.selfEval[sid].lessons), studentBox(ctx, sid)));
}
