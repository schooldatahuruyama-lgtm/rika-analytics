import { CONFIG } from '../config.js';

function exercises(problems, concepts, group) {
  const min = CONFIG.ai[group + 'Min'];
  const max = CONFIG.ai.out[group];
  const titles = new Map(concepts.map(c => [c.key, c.title]));
  const rows = [];
  function add(question, answer, conceptKey) {
    if (!rows.some(row => row.question === question)) rows.push({ question, answer, conceptKey });
  }
  for (const p of problems) {
    if (!titles.has(p.concept)) continue;
    add('「' + p.text + '」を解くには、どの項目を見直すとよいでしょうか。',
      '「' + titles.get(p.concept) + '」を見直してみましょう。', p.concept);
    if (rows.length === max) return rows;
  }

  // まちがいがないときや、項目が一つだけのときも別の問いで補う。
  const topics = concepts.length ? concepts : [{ title: '今回の学習内容', key: '' }];
  const prompts = [
    ['を、図を使って自分の言葉で説明しましょう。', '図に言葉や矢印を添え、何を表すか説明できれば正解です。'],
    ['が身近な場面に表れる例を挙げましょう。', '具体的な場面と、学んだこととのつながりを書ければ正解です。'],
    ['について、実験で確かめたいことを書きましょう。', '何を変えて何を調べるかが分かるように書ければ正解です。']
  ];
  for (const [prompt, answer] of prompts) {
    for (const c of topics) {
      if (rows.length >= min) return rows;
      add('「' + c.title + '」' + prompt, answer, c.key);
    }
  }
  return rows;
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
      tasks: exercises(data.wrongProblems ?? [], concepts, 'tasks'),
      feedback: { text: topic + 'を自分の言葉で説明してみましょう。迷ったところは一緒に考えましょう。' }
    };
  }
  const problems = [...(data.problems ?? [])].sort((a, b) => a.rate - b.rate);
  return {
    findings, nextLesson: [suggestion],
    reviewQuestions: exercises(problems, concepts, 'reviewQuestions'),
    improvements: [{ text: '図の横に、考えた理由を書く欄を作ってみてはどうでしょうか。', evidence }]
  };
}
