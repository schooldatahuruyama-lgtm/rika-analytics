import { CONFIG, STAGES, stageInfo } from '../config.js';
import { evidenceLines, rikaStatus } from '../view-logic.js';
import { routeHash } from '../router.js';
import { el } from '../lib/dom.js';
import { stackedBar, stageCell } from '../lib/charts.js';
import { dashboardBoxes } from './ai.js';
import { lessonHome } from './lesson.js';
import { notebookSnapshot } from './notebook.js';
import { historyPanel, historySnapshot } from './lesson-history.js';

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
    metric('平均正答率', pct(o.rate), a.lesson ? '単元累積・やり直しを含む' : '単元累積・1 回目 ' + pct(o.firstTryRate), '↗'),
    a.lesson ? metric('初回正答率', pct(o.firstTryRate), '単元累積・やり直しを除く', '◎')
      : metric('要支援候補', a.support.length + ' 人', '理由を「今、確かめること」で確認', '!', 'metric-attention'),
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
  return { heatLeft: table?.scrollLeft ?? 0, heatTop: table?.scrollTop ?? 0, ...historySnapshot(root), ...notebookSnapshot(root) };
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
    root.replaceChildren(...[lessonHome(root, ctx),
      ctx.source && dashboardBoxes(ctx), historyPanel(ctx),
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
  dashboard.replaceChildren(...[lessonHome(root, ctx),
    ctx.source && dashboardBoxes(ctx), historyPanel(ctx),
    el('h2', { class: 'workflow-heading' }, '単元全体の学習状況'), overview(a),
    ...(a.overview.rate === null ? [el('p', {}, 'この単元には、まだ解答のデータがありません。')] : []),
    el('div', { class: 'dashboard-middle' }, distribution(a), heatmap(a, dialog)),
    top].filter(Boolean));
  root.querySelector('.heatmap').scrollLeft = position.heatLeft;
  root.querySelector('.heatmap').scrollTop = position.heatTop;
  if (checks) dashboard.append(checks);
  if (dialog.open) showEvidence(dialog, a, dialog.dataset.sid, dialog.dataset.key);
}
