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
