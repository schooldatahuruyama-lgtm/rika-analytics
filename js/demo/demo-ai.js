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
  const [first] = concepts.filter(c => Number.isFinite(c[field]))
    .sort((a, b) => a[field] - b[field]);
  const doubts = reflections.filter(r => r.question?.trim()).slice(0, CONFIG.ai.demoFindingsMax);
  const findings = doubts.map(r => ({
    kind: 'fact', evidence: [r.key],
    text: '『' + [...r.question.trim()].slice(0, CONFIG.ai.demoQuestionChars).join('') + '』という疑問が書かれています。'
  }));
  const topic = first ? '「' + first.title + '」' : '授業で気になったこと';
  const evidence = doubts.length ? doubts.map(r => r.key) : first ? [first.key] : [];
  const suggestion = {
    text: doubts.length ? '振り返りの疑問を板書し、ペアで図を描いて答えを説明し合いましょう。'
      : topic + 'を図にして、ペアで説明し合いましょう。',
    evidence
  };
  if (kind === 'ask') return { answer: [{ kind: 'guess', ...suggestion }] };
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
    improvements: [{ text: doubts.length
      ? '振り返りの疑問と、実験で分かったことを並べて書ける欄を作りましょう。'
      : topic + 'の図の横に、考えた理由を書く欄を作りましょう。', evidence }]
  };
}
