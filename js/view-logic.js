import { CONFIG } from './config.js';
import { conceptsOfUnit } from './map-data.js';
import { problemDifficulty } from './score-logic.js';
import { listStudents, groupOpps, buildWeeks, scoreStudent, unitScoreOf } from './analysis.js';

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

export function traceSentence(item, targetTitle) {
  return `「${targetTitle}」のつまずきは、${item.unitTitle}の「${item.title}」が関係している可能性があります。再確認してみてください。`;
}

export function gapLabel(gap) {
  if (gap === 'over') return '自信が高い（自己評価 > 実際）';
  if (gap === 'under') return '自信が低い（自己評価 < 実際）';
  return '';
}

export function rikaStatus(classData, student) {
  if (Object.hasOwn(classData.uidErrors ?? {}, student.sid)) return 'unread';
  return student.usesRika ? 'ok' : 'unused';
}

// 難易度と週の範囲はクラス全体で決め、週末ごとに本人の点を出す
export function studentTimeline(classData, index, sid, unitId, now, config = CONFIG, weeks) {
  const students = listStudents(classData);
  const { bySid, grouped } = groupOpps(classData, students, config);
  if (!grouped[sid]) return [];
  const difficulty = problemDifficulty(bySid, config, now);
  const concepts = conceptsOfUnit(unitId);
  const keys = concepts.map(c => c.key);
  const range = weeks ?? buildWeeks({ students, concepts, grouped, keys, difficulty, now, config });
  return range.map(({ end }) => {
    const cells = scoreStudent(grouped[sid], keys, difficulty, Math.min(end, now), config);
    return { end, score: unitScoreOf(cells, config).score };
  });
}
