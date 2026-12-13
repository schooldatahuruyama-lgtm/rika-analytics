import { CONFIG } from '../config.js';

function exercises(problems, concepts, max) {
  const titles = new Map(concepts.map(c => [c.key, c.title]));
  return problems.filter(p => titles.has(p.concept)).slice(0, max).map(p => ({
    question: '「' + p.text + '」を解くには、どの項目を見直すとよいでしょうか。',
    answer: '「' + titles.get(p.concept) + '」を見直してみましょう。',
    conceptKey: p.concept
  }));
}

export function demoResult(kind, data) {
  const context = data.context ?? data;
  const { concepts = [], reflections = [] } = context;
  const student = kind === 'student';
  const field = student ? 'score' : 'understoodRate';
  const [first, second] = concepts.filter(c => Number.isFinite(c[field]))
    .sort((a, b) => a[field] - b[field]);
  const findings = [first, second].filter(Boolean).map(c => ({
    kind: 'fact', evidence: [c.key],
    text: '「' + c.title + '」は、' + (student ? c.score + ' 点です。' : '理解以上の割合が ' + c.understoodRate + '% です。')
  }));
  if (reflections.length) {
    findings.push({ kind: 'guess', evidence: [reflections[0].key],
      text: '振り返りをもとに、まだ気になることを聞いてみるとよいかもしれません。' });
  }
  const evidence = findings.flatMap(f => f.evidence);
  const topic = first ? '「' + first.title + '」' : '授業で気になったこと';
  const suggestion = { text: topic + 'を図にして、ペアで説明し合ってみてはどうでしょうか。', evidence };
  if (kind === 'ask') return { answer: [...findings, { kind: 'guess', ...suggestion }] };
  if (student) {
    return {
      findings,
      talk: [{ text: topic + 'について、どこまで分かったか教えてくれるかな。' }],
      tasks: exercises(data.wrongProblems ?? [], concepts, CONFIG.ai.out.tasks),
      feedback: { text: topic + 'を自分の言葉で説明してみましょう。迷ったところは一緒に考えましょう。' }
    };
  }
  const problems = [...(data.problems ?? [])].sort((a, b) => a.rate - b.rate);
  return {
    findings, nextLesson: [suggestion],
    reviewQuestions: exercises(problems, concepts, CONFIG.ai.out.reviewQuestions),
    improvements: [{ text: '図の横に、考えた理由を書く欄を作ってみてはどうでしょうか。', evidence }]
  };
}
