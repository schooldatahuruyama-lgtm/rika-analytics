import { rikaUnitOfLesson } from './map-logic.js';

// 同日もID順で固定し、AIの根拠番号と画面の並びを合わせる。
export function unitLessons(classData, index, unitId) {
  return Object.entries(classData.lessons ?? {})
    .filter(([, l]) => rikaUnitOfLesson(l, index?.units, index?.cloudMap?.unitOf) === unitId)
    .map(([id, l]) => ({ id, date: typeof l.date === 'string' ? l.date : '', title: typeof l.title === 'string' ? l.title : '' }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

// undefined は初期選択、null は明示的に選んだ単元全体。
export function resolveLesson(lessons, wanted) {
  if (wanted === null || lessons.some(l => l.id === wanted)) return wanted;
  return lessons.at(-1)?.id ?? null;
}

export function lessonLabel(lesson) {
  return lesson ? `${lesson.date}　${lesson.title || '題名なし'}` : '単元全体';
}

export function reflectionRows(analysis) {
  return analysis.students.flatMap(st => (analysis.selfEval[st.sid]?.lessons ?? [])
    .map(record => ({ ...st, record })));
}

export const supportGroups = [
  ['self', '自己評価のみ'], ['both', '両方に該当'], ['answers', '単元の解答のみ']
];

export function lessonSummary(analysis) {
  const rows = reflectionRows(analysis);
  const levels = rows.map(r => r.record.level).filter(Number.isFinite);
  return {
    questions: rows.filter(r => r.record.question?.trim()),
    submitted: new Set(rows.map(r => r.sid)),
    average: levels.length ? (levels.reduce((a, b) => a + b, 0) / levels.length).toFixed(1) : '—',
    rated: levels.length
  };
}
