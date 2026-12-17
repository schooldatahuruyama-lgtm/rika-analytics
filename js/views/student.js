import { questionComposer, notebookSnapshot } from './notebook.js';
import { backLink } from './shell.js';
import { studentBox } from './ai.js';
import { CONFIG, stageInfo } from '../config.js';
import { studentDetail } from '../analysis.js';
import { conceptByKey } from '../map-data.js';
import { evidenceLines, formatDate, gapLabel, groupTrace, rikaStatus, studentTimeline, weekLabel } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { lineChart, stageCell } from '../lib/charts.js';
import { lessonLabel } from '../lesson-logic.js';

const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const phases = { main: 'ふつう', retry: 'やり直し', check: '確認', review: '復習' };
const points = n => n == null ? '未測定' : n + ' 点';

function jump(label, section) {
  const title = section.querySelector('h2');
  title.setAttribute('tabindex', '-1');
  return el('button', { 'data-focus-key': 'jump:' + label, onClick: () => {
    section.scrollIntoView({ block: 'start' });
    title.focus({ preventScroll: true });
  } }, label);
}

function heading({ state, back }, st, pos, sections) {
  const a = state.analysis;
  const link = (s, key, label) => s && el('a', {
    'data-focus-key': 'nav:' + key, href: routeHash('student', { sid: s.sid })
  }, label + '（' + s.label + '）');
  const status = rikaStatus(state.classData, st);
  const score = a.unitScores[st.sid].score;
  const self = a.selfEval[st.sid];
  return el('section', {},
    el('div', { class: 'items' }, backLink(back), link(a.students[pos - 1], 'prev', '前の生徒'), link(a.students[pos + 1], 'next', '次の生徒')),
    el('h2', {}, state.index.classes[state.classId].name, '　', st.label, '　', el('small', {}, st.sid)),
    el('p', { class: 'scope-label' }, '振り返りの対象：', lessonLabel(a.lesson)),
    status === 'unread' && el('p', {}, '生徒の情報を読みこめませんでした'),
    status === 'unused' && el('p', {}, '理科クエストを使っていません'),
    el('strong', {}, a.unit.title, '　単元の点 ', points(score), score != null && '（解答から計算）',
      a.lesson ? '　この授業の自己評価（100点換算） ' : '　自己評価の平均 ', points(self.avg)),
    self.gap && el('p', {}, gapLabel(self.gap)),
    el('div', { class: 'items jump' }, sections.map(([label, section]) => jump(label, section))));
}

function evidence(a, sid) {
  return el('section', {}, el('h2', {}, '学習項目ごとの判定と根拠'),
    el('p', {}, '項目を押すと、判定の根拠が出ます。'),
    a.concepts.map(c => {
      const result = a.cells[sid][c.key];
      const key = 'evidence:' + c.key;
      return el('details', { class: 'evidence', 'data-open-key': key },
        el('summary', { 'data-focus-key': key }, c.title,
          el('span', { class: 'legend' }, stageCell(result), stageInfo(result.stage).label,
            result.score != null && '　' + points(result.score))),
        evidenceLines(result).map(line => el('div', {}, line)),
        el('a', { 'data-focus-key': 'concept:' + c.key, href: routeHash('concept', conceptByKey(c.key)) },
          'この項目のクラスの様子を見る'));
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
  return el('section', {}, el('h2', {}, '再確認の候補'), items.length ? items : '候補はありません');
}

function answersTable(answers, shown) {
  // スマホでは表を縦に並べ直すので、読み上げ用の役割を明示する
  const body = el('tbody', { role: 'rowgroup' });
  const pageSize = CONFIG.view.answerPageSize;
  const more = el('button', { 'data-focus-key': 'answers-more', onClick: () => appendRows(pageSize) });
  function appendRows(count) {
    const start = body.childElementCount;
    for (const r of answers.slice(start, start + count)) {
      body.append(el('tr', { role: 'row' }, el('td', { role: 'cell' }, formatDate(r.at), ' ', time.format(r.at)),
        el('td', { role: 'cell' }, r.conceptTitle), el('td', { role: 'cell', class: 'preview', title: r.text }, r.text || r.problemId),
        el('td', { role: 'cell' }, phases[r.phase] ?? r.phase), el('td', { role: 'cell' }, r.correct ? '○' : '×')));
    }
    const remaining = answers.length - body.childElementCount;
    more.hidden = !remaining;
    more.textContent = `もっと見る（残り ${remaining} 件）`;
  }
  appendRows(shown || CONFIG.view.answerFirst);
  const range = answers.length >= CONFIG.detail.maxAnswers
    ? `新しい順に ${CONFIG.detail.maxAnswers} 件まで` : `全 ${answers.length} 件`;
  return el('section', {}, el('h2', {}, `解答の一覧（${range}）`),
    !answers.length ? 'まだ記録がありません' : el('table', { class: 'records answers', role: 'table' },
      el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ['日時', '項目', '問題文', '種類', '正誤'].map(t => el('th', { scope: 'col', role: 'columnheader' }, t)))), body), more);
}

function note(lesson, field, label) {
  if (!String(lesson[field] ?? '').trim()) return null;
  const text = el('div', { class: 'note' }, lesson[field]);
  if (Array.from(text.textContent).length > CONFIG.view.foldLength) {
    const key = 'note:' + lesson.lessonId + ':' + field;
    return el('details', { 'data-open-key': key }, el('summary', { 'data-focus-key': key }, label), text);
  }
  return el('div', {}, el('strong', {}, label), text);
}

function reflectionPanel(ctx, st) {
  const a = ctx.state.analysis;
  const lessons = a.selfEval[st.sid].lessons;
  const panel = reflections(lessons);
  if (!a.lesson || !lessons.length) return panel;
  const group = a.support.find(s => s.sid === st.sid)?.group;
  const hints = {
    self: 'できたところと、まだ気になっているところを一つずつ教えてくれる？',
    both: 'どこまでは自分の考えと合っていた？ その先を一緒に確かめよう。',
    answers: '今日の内容を図や言葉で説明すると、どうなるかな？'
  };
  const hint = a.unitScores[st.sid].score === null ? '今日、どこまで試せたか教えてくれる？'
    : hints[group] ?? '次はどんな条件で試してみたい？';
  panel.append(el('div', { class: 'saved-text' }, el('strong', {}, '声かけの例　'), hint));
  if (lessons[0].question?.trim()) questionComposer(ctx)?.compose(panel, st);
  return panel;
}

function reflections(lessons) {
  return el('section', {}, el('h2', {}, '授業ごとの振り返り'),
    !lessons.length && 'まだ記録がありません',
    [...lessons].reverse().map(l => {
      const notes = [note(l, 'learned', '分かったこと'), note(l, 'question', '疑問'), note(l, 'memo', 'メモ')].filter(Boolean);
      return el('div', { class: 'lesson' }, el('h3', {}, l.date, '　', l.title, '　自己評価 ', l.level ?? '—'),
        notes.length ? notes : '記入なし');
    }));
}

export function snapshot(root) {
  return { ...notebookSnapshot(root), answers: root.querySelector('.answers tbody')?.childElementCount };
}

export function render(root, ctx) {
  const { state } = ctx;
  const { analysis: a, classData } = state;
  const { sid } = ctx.route.params;
  const pos = a.students.findIndex(s => s.sid === sid);
  const st = a.students[pos];
  if (!st) {
    root.replaceChildren(el('section', {}, backLink(ctx.back), el('p', {}, 'この生徒は、このクラスにいません')));
    return;
  }
  const { answers } = studentDetail(a, classData, sid);
  const shown = ctx.restore?.answers ?? snapshot(root).answers;
  const sections = [
    ['振り返り', reflectionPanel(ctx, st)],
    ['AI の案', studentBox(ctx, sid)],
    ['判定と根拠', evidence(a, sid)], ['点の移り変わり', timeline(state, sid)],
    ['解答', answersTable(answers, shown)]
  ];
  root.replaceChildren(el('div', { class: 'dashboard' }, heading(ctx, st, pos, sections),
    sections.map(([, section]) => section), trace(a, sid)));
}
