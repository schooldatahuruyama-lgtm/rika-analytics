import { CONFIG, STAGES, stageInfo } from '../config.js';
import { evidenceLines, rikaStatus } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';
import { dashboardBoxes } from './ai.js';
import { lessonLabel, reflectionRows } from '../lesson-logic.js';
import { historyPanel, historySnapshot } from './lesson-history.js';

function shortcuts(root, hasAi) {
  return el('div', { class: 'workflow-shortcuts', 'aria-label': '授業後の確認手順' },
    [['疑問を見る', '.lesson-focus'], ...(hasAi ? [['補足を決める', '.dashboard-ai']] : []), ['声かけを確認', '.lesson-support']]
      .map(([label, selector]) => el('button', { class: 'secondary', 'data-focus-key': 'flow:' + selector, onClick: () => {
        const title = root.querySelector(selector)?.querySelector('h2');
        if (!title) return;
        title.setAttribute('tabindex', '-1');
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } }, label)));
}

function lessonFocus(a) {
  if (!a.lesson) return el('section', { class: 'lesson-focus' }, el('h2', {}, '単元全体を表示しています'),
    el('p', {}, a.lessons?.length ? '上の「授業」で対象を選ぶと、その授業の疑問から次の準備へ進めます。'
      : 'この単元に対応する授業がありません。学習内容マップで授業ログの単元との対応を確認してください。'));
  const rows = reflectionRows(a);
  const submitted = new Set(rows.map(r => r.sid));
  const missing = a.students.filter(s => !submitted.has(s.sid));
  const questions = rows.filter(r => r.record.question?.trim());
  const line = ({ sid, label, record }) => el('article', { class: 'question-record' },
    studentLink({ sid, label }, 'question', 'の原文 →'), el('p', { class: 'note' }, record.question));
  const rest = questions.slice(CONFIG.view.reflectionFirst);
  return el('section', { class: 'lesson-focus' },
    el('div', { class: 'scope-label' }, lessonLabel(a.lesson)), el('h2', {}, '1　この授業の疑問を見る'),
    el('p', { class: 'lesson-counts' }, `振り返り ${submitted.size} / ${a.students.length} 人　疑問の記入 ${questions.length} 人`),
    el('p', { class: 'panel-description' }, '疑問の記入は学びの手がかりです。疑問があることだけで、理解不足とは判断しません。'),
    questions.length ? questions.slice(0, CONFIG.view.reflectionFirst).map(line)
      : el('p', {}, submitted.size ? 'この授業では、疑問の欄に記入がありません。分かったことも生徒画面で確認できます。' : 'この授業の振り返りはまだありません。'),
    rest.length > 0 && el('details', { 'data-open-key': 'questions:more' },
      el('summary', { 'data-focus-key': 'questions:more' }, `残り ${rest.length} 人の疑問を見る`), rest.map(line)),
    missing.length > 0 && el('details', { 'data-open-key': 'lesson:missing' },
      el('summary', { 'data-focus-key': 'lesson:missing' }, `この授業の記録なし（${missing.length} 人）`),
      el('p', {}, '未提出・欠席などの理由は、この記録からは分かりません。未理解という判定ではありません。'),
      el('div', { class: 'items' }, missing.map(s => studentLink(s, 'missing')))));
}

function lessonSupport(a) {
  if (!a.lesson) return null;
  return el('section', { class: 'lesson-support' }, el('h2', {}, '3　声をかける生徒を確認する'),
    el('p', { class: 'panel-description' }, 'この授業の低い自己評価と、単元累積の解答記録から挙げた候補です。番号を押すと同じ授業の原文を確認できます。'),
    a.support.length ? supportItems(a.support) : el('p', {}, '現在の条件に当てはまる候補はいません。'),
    el('a', { href: routeHash('students'), 'data-focus-key': 'lesson:students' }, '全員の振り返りを見る →'));
}

function studentLink(st, area, extra = '') {
  return el('a', { 'data-focus-key': area + ':student:' + st.sid, href: routeHash('student', { sid: st.sid }) }, st.label, extra);
}

function conceptLink(c, area) {
  const [unitId, conceptId] = c.key.split('/');
  return el('a', { 'data-focus-key': area + ':concept:' + c.key, href: routeHash('concept', { unitId, conceptId }) }, c.title);
}

function row(name, ...items) {
  return el('div', { class: 'insight' },
    el('strong', {}, name), el('div', { class: 'items' }, ...items));
}

function weakItems(a) {
  if (!a.weak.length) return '測定ずみの人数が足りません';
  return el('div', {}, a.weak.slice(0, CONFIG.view.weakTop).map((c, i) => {
    const counts = a.distribution[c.key];
    const stages = ['none', 'partial', 'unmeasured'].filter(id => counts[id])
      .map(id => stageInfo(id).label + ' ' + counts[id] + ' 人');
    return el('div', { class: i === 0 ? 'lead' : null }, conceptLink(c, 'weak'),
      `　理解以上 ${c.understoodRate}%`, stages.length > 0 && '　' + stages.join('・'));
  }));
}

function supportItems(support) {
  const line = s => el('div', {}, studentLink(s, 'support'), '　', s.reasons.join('。'));
  const rest = support.slice(CONFIG.view.supportTop);
  return el('div', {}, support.slice(0, CONFIG.view.supportTop).map(line),
    rest.length > 0 && el('details', { 'data-open-key': 'support-more' },
      el('summary', { 'data-focus-key': 'support-more' }, `残り ${rest.length} 人を見る`), rest.map(line)));
}

function insights(a, classData) {
  const gaps = a.students.filter(s => a.selfEval[s.sid]?.gap);
  const unread = a.students.filter(s => rikaStatus(classData, s) === 'unread');
  return el('section', { class: 'insights' }, el('h2', {}, '今、確かめること'),
    a.concepts.length > 0 && [
      row('クラスで弱い項目', weakItems(a)),
      !a.lesson && row(`要支援の候補（${a.support.length} 人）`, supportItems(a.support)),
      row('自己評価と差が大きい生徒', `${gaps.length} 人`,
        gaps.map(s => studentLink(s, 'gap', a.selfEval[s.sid].gap === 'over' ? '（自己評価のほうが高い）' : '（自己評価のほうが低い）'))),
      row('未測定が多い生徒', `${a.unmeasuredMany.length} 人`,
        a.unmeasuredMany.map(s => studentLink(s, 'many')), 'データ不足です。未理解ではありません')
    ],
    unread.length > 0 && row('生徒の情報を読みこめませんでした', unread.map(s => studentLink(s, 'unread'))));
}

function records(a, classData) {
  const unused = a.students.filter(s => rikaStatus(classData, s) === 'unused');
  const rows = [
    unused.length > 0 && row('理科クエストを使っていません', unused.map(s => studentLink(s, 'unused'))),
    a.unknownConcepts.length > 0 && row('マップに無い項目', a.unknownConcepts.join('、')),
    a.unmappedLessonUnits.length > 0 && row('結べない単元',
      el('a', { 'data-focus-key': 'map', href: routeHash('map') }, a.unmappedLessonUnits.map(u => u.name).join('、')), '対応が決まっていません'),
    a.badLogs.length > 0 && row('読めなかった記録', a.badLogs.map(s => studentLink(s, 'bad', `（${s.count} 件）`)))
  ].filter(Boolean);
  if (!rows.length) return null;
  return el('section', {}, el('details', { 'data-open-key': 'records' },
    el('summary', { 'data-focus-key': 'records' }, `記録と設定の確認（${rows.length} 件）`), rows));
}

function overview(a) {
  const o = a.overview;
  const pct = n => n == null ? '—' : n + '%';
  const metric = (name, value, note, symbol, tone = '') => el('section', { class: 'metric ' + tone },
    el('div', {}, el('h2', {}, name), el('div', { class: 'metric-value' }, value), el('p', {}, note)),
    el('span', { class: 'metric-mark', 'aria-hidden': 'true' }, symbol));
  return el('div', { class: 'metrics' },
    metric('平均正答率', pct(o.rate), '単元累積・1 回目 ' + pct(o.firstTryRate), '↗'),
    metric('要支援候補', a.support.length + ' 人', a.lesson ? '声をかける候補と理由を下で確認' : '理由を「今、確かめること」で確認', '!', 'metric-attention'),
    metric('測定ずみの生徒', `${o.measured} / ${o.total} 人`, '単元の点を出せる人数', '▦', 'metric-measured'));
}

function distribution(a) {
  return el('section', { class: 'understanding-panel' }, el('h2', {}, '学習内容別の理解度'),
    el('p', { class: 'panel-description' }, '解答記録から見た、学習項目ごとの段階と人数'),
    el('div', { class: 'legend' }, STAGES.map(s => el('span', {}, stageCell({ stage: s.id }), s.label))),
    a.concepts.map(c => {
      const counts = a.distribution[c.key];
      const bar = stackedBar(counts);
      return el('div', { class: 'distribution', title: bar.getAttribute('aria-label') }, conceptLink(c, 'distribution'), bar);
    }));
}

function showEvidence(dialog, a, sid, key) {
  const st = a.students.find(s => s.sid === sid);
  const concept = a.concepts.find(c => c.key === key);
  if (!st || !concept) {
    dialog.close();
    return;
  }
  const result = a.cells[sid][key];
  dialog.dataset.sid = sid;
  dialog.dataset.key = key;
  const heading = st.label + '　' + concept.title;
  const stage = stageInfo(result.stage).label;
  dialog.setAttribute('aria-label', heading);
  dialog.querySelector('div').replaceChildren(el('h2', {}, heading),
    el('strong', {}, stage, result.score == null ? '　データ不足です。未理解ではありません' : `　${result.score} 点`),
    ...evidenceLines(result).map(line => el('p', {}, line)));
  if (!dialog.open) dialog.showModal();
}

const cellKey = (sid, key) => 'cell:' + sid + ':' + key;

function heatmap(a, dialog) {
  const header = el('tr', {}, el('th', { scope: 'col' }, '生徒'),
    a.concepts.map(c => el('th', { scope: 'col' }, conceptLink(c, 'heatmap'))));
  const rows = a.students.map(st => el('tr', {},
    el('th', { scope: 'row' }, studentLink(st, 'heatmap')),
    a.concepts.map(c => el('td', {}, stageCell(a.cells[st.sid][c.key], {
      focusKey: cellKey(st.sid, c.key), title: st.label + '　' + c.title,
      onClick: () => showEvidence(dialog, a, st.sid, c.key)
    })))));
  return el('section', { class: 'heatmap-panel' },
    el('div', { class: 'panel-heading' }, el('h2', {}, '生徒 × 学習項目'),
      el('a', { href: routeHash('students'), 'data-focus-key': 'home:students' }, '生徒一覧 →')),
    el('p', { class: 'panel-description' }, 'ますを押すと判定の根拠が出ます。灰色のしま（・）は未測定です。'),
    el('div', { class: 'heatmap' }, el('table', { 'aria-label': '生徒 × 学習項目' },
      el('thead', {}, header), el('tbody', {}, rows))));
}

export function snapshot(root) {
  const table = root.querySelector('.heatmap');
  return { heatLeft: table?.scrollLeft ?? 0, heatTop: table?.scrollTop ?? 0, ...historySnapshot(root) };
}

export function render(root, ctx) {
  const { analysis: a, classData } = ctx.state;
  if (!a.students.length) {
    root.replaceChildren(el('section', {}, 'このクラスには生徒がいません'));
    return;
  }
  const top = insights(a, classData);
  const checks = records(a, classData);
  if (!a.concepts.length) {
    root.replaceChildren(...[lessonFocus(a),
      ...(ctx.source ? [dashboardBoxes(ctx)] : []), lessonSupport(a), historyPanel(ctx),
      el('section', {}, 'この単元は、理科クエストの教材がまだありません'), top].filter(Boolean));
    if (checks) root.append(checks);
    return;
  }

  // 更新時にも小窓を閉じず、同じ生徒・項目の根拠を出し直す
  let dialog = root.querySelector('dialog');
  if (!dialog) {
    dialog = el('dialog', { onClose: () => {
      const key = cellKey(dialog.dataset.sid, dialog.dataset.key);
      const cell = [...root.querySelectorAll('.heatmap button')].find(n => n.dataset.focusKey === key);
      cell?.focus({ preventScroll: true });
    } }, el('div'), el('button', { 'data-focus-key': 'dialog-close', onClick: () => dialog.close() }, '閉じる'));
    root.replaceChildren(el('div', { class: 'dashboard' }), dialog);
  }
  const position = ctx.restore ?? snapshot(root);
  const dashboard = root.querySelector('.dashboard');
  dashboard.replaceChildren(...[a.lesson && shortcuts(root, !!ctx.source), lessonFocus(a),
    ...(ctx.source ? [a.lesson && el('h2', { class: 'workflow-heading' }, '2　次の授業の補足を決める'), dashboardBoxes(ctx)] : []),
    lessonSupport(a), historyPanel(ctx),
    el('h2', { class: 'workflow-heading' }, '単元全体の学習状況'), overview(a),
    ...(a.overview.rate === null ? [el('p', {}, 'この単元には、まだ解答のデータがありません。')] : []),
    el('div', { class: 'dashboard-middle' }, distribution(a), heatmap(a, dialog)),
    top].filter(Boolean));
  root.querySelector('.heatmap').scrollLeft = position.heatLeft;
  root.querySelector('.heatmap').scrollTop = position.heatTop;
  if (checks) dashboard.append(checks);
  if (dialog.open) showEvidence(dialog, a, dialog.dataset.sid, dialog.dataset.key);
}
