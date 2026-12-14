import { replaceMemoMarks } from './ai-logic.js';
import { CONFIG } from './config.js';
import { parseRoute } from './router.js';
import { CONCEPTS, conceptByKey } from './map-data.js';

const mapOrder = new Map(CONCEPTS.map((c, i) => [c.key, i]));
const date = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function formatDate(ms) {
  return date.format(ms);
}

export function weekLabel(ms) {
  return formatDate(ms).split('/').slice(1).join('/');
}

export function evidenceLines(result) {
  const e = result.evidence;
  const lines = [
    `出題 ${e.count} 回（1 回目 ${e.firstTryCount} 回中 ${e.firstTryCorrect} 回正解、やり直し ${e.retryCount} 回中 ${e.retryCorrect} 回正解）`,
    '最後に答えた日 ' + (e.lastAt == null ? 'なし' : formatDate(e.lastAt)),
    '定着の確認: ' + (e.retained ? 'あり' : 'まだ'),
    `難しい問題: ${e.hardCount} 問中 ${e.hardCorrect} 問正解`
  ];
  if (result.stage === 'unmeasured') {
    lines.unshift(`データが足りません（あと ${CONFIG.score.minOpps - e.count} 回の出題が必要です）`);
  }
  return lines;
}

export function groupTrace(traceOfStudent, concepts) {
  const groups = new Map();
  for (const c of concepts) {
    for (const item of traceOfStudent[c.key] ?? []) {
      if (!groups.has(item.key)) groups.set(item.key, { ...item, targets: [] });
      const row = groups.get(item.key);
      row.depth = Math.min(row.depth, item.depth);
      row.targets.push(c.title);
    }
  }
  return [...groups.values()].sort((a, b) => b.targets.length - a.targets.length
    || a.depth - b.depth || mapOrder.get(a.key) - mapOrder.get(b.key));
}

export function gapLabel(gap) {
  if (gap === 'over') return '自己評価のほうが高い（自己評価 > 解答からの点）';
  if (gap === 'under') return '自己評価のほうが低い（自己評価 < 解答からの点）';
  return '';
}

export function rikaStatus(classData, student) {
  if (Object.hasOwn(classData.uidErrors ?? {}, student.sid)) return 'unread';
  return student.usesRika ? 'ok' : 'unused';
}

export function studentTimeline(analysis, sid) {
  if (!Object.hasOwn(analysis.unitScores, sid)) return [];
  return analysis.weeks.map(({ end, scores }) => ({ end, score: scores[sid] }));
}

export function backLabel(hash, students) {
  const { name, params } = parseRoute(hash);
  if (name === 'student') {
    const student = students.find(s => s.sid === params.sid);
    return student ? student.label + 'の学習状況' : '前の画面';
  }
  if (name === 'concept') return conceptByKey(params.unitId + '/' + params.conceptId)?.title ?? '前の画面';
  return { home: 'ホーム', growth: '成長と定着', map: '学習内容マップ', ai: 'AI の案' }[name];
}

// 画面とコピーで合計時間や空欄の扱いをそろえる。
export function lessonLines(row) {
  const total = row.steps.reduce((sum, step) => sum + step.minutes, 0);
  return {
    title: row.title + (total ? `（計 ${total} 分）` : ''),
    before: [row.why && 'なぜ: ' + row.why, row.prep && '準備: ' + row.prep].filter(Boolean),
    steps: row.steps.map(step => step.teacher + (step.students ? '\n生徒: ' + step.students : '')
      + (step.minutes ? `（${step.minutes} 分）` : '')),
    ask: row.ask && `問いかけ: 「${row.ask}」`,
    check: row.check && '見届けること: ' + row.check
  };
}

export function axisText(result) {
  const lines = [`クラスのようす（振り返り ${result.people} 人分から）`];
  if (result.truncated) lines.push('（一部の振り返りを使っています）');
  lines.push(...result.summary);
  for (const row of result.lesson) {
    const { title, before, steps, ask, check } = lessonLines(row);
    lines.push('', title, ...before, '進め方', ...steps.map((step, i) => `${i + 1}. ${step}`));
    if (ask) lines.push(ask);
    if (check) lines.push(check);
  }
  if (result.improvements.length) lines.push('', '教材・教え方の改善');
  for (const row of result.improvements) {
    lines.push(row.target + ': ' + row.change);
    if (row.reason) lines.push('なぜ: ' + row.reason);
  }
  // 文の中に呼び名や根拠の鍵がまぎれた場合もコピーしない。
  const text = lines.join('\n').replace(/r:[^:\s]+:\d+|[cpw]:[\w./-]+/g, '');
  return replaceMemoMarks(text, () => 'ある生徒');
}
