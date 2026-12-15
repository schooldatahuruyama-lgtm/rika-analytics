import { CONFIG } from '../config.js';

function exercises(problems, concepts) {
  const min = CONFIG.ai.tasksMin;
  const max = CONFIG.ai.out.tasks;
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
  if (kind === 'class') return classMemo(data, first);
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
  if (kind === 'ask') {
    const title = data.memo?.lesson?.[0]?.title;
    if (title) suggestion.text = '準備メモの『' + title + '』をもとに答えます。\n' + suggestion.text;
    return { answer: [{ kind: 'guess', ...suggestion }] };
  }
  if (student) {
    return {
      findings,
      talk: [{ text: topic + 'について、どこまで分かったか教えてくれるかな。' }],
      tasks: exercises(data.wrongProblems ?? [], concepts),
      feedback: { text: topic + 'を自分の言葉で説明してみましょう。迷ったところは一緒に考えましょう。' }
    };
  }
}

const excerpt = text => [...text.trim()].slice(0, CONFIG.ai.demoQuestionChars).join('');

function lightMemo(concepts) {
  const keys = new Set(concepts.map(c => c.key));
  const refract = ['c:light/refract-dir'].filter(key => keys.has(key));
  const reflect = ['c:light/reflect-law', 'c:light/mirror-image'].filter(key => keys.has(key));
  const [draw, compare, explain] = CONFIG.ai.demoMinutes.refract;
  const [predict, verify] = CONFIG.ai.demoMinutes.mirror;
  return {
    lesson: [{
      title: '屈折の向きを、法線から考え直す',
      why: '水面と法線のどちらから角度を測るかで、曲がる向きの説明が逆になるためです。',
      prep: '水面と法線だけの図',
      steps: [
        { minutes: draw, teacher: '空気中から水面へ斜めに入る光を描きます。', students: '水中での光の進み方を予想して矢印で描きます。' },
        { minutes: compare, teacher: '法線に近づく図と遠ざかる図を並べます。', students: '法線と光の間に弧を描き、入射角と屈折角を比べます。' },
        { minutes: explain, teacher: '水中で法線に近づく光の道筋を示します。', students: '予想を直し、どの角が小さくなるか隣の人に説明します。' }
      ],
      ask: '今、小さくなったと言った角度は、どの線とどの線の間かな？',
      check: '法線を指し、空気から水に入ると屈折角が入射角より小さくなると言えるか。', evidence: refract
    }, {
      title: '鏡に映る像の位置を作図で確かめる', why: '鏡の面と像の位置を区別するためです。',
      prep: '鏡の面と光源の点を描いた方眼紙、定規',
      steps: [
        { minutes: predict, teacher: '光源から鏡へ向かう光の線を二本示します。', students: '像の位置を予想し、反射の法則で反射光を描きます。' },
        { minutes: verify, teacher: '反射光を鏡の奥に点線で延ばします。', students: '交点を印し、鏡から光源と像までの距離を比べます。' }
      ],
      ask: '鏡の奥のどこから光が来たように見えるかな？', check: '像の位置が光源と鏡の面に対して対称になっているか。', evidence: reflect
    }],
    improvements: [{ target: '板書の図', change: '水面に垂直な法線を色で入れ、角度を弧で示します。',
      reason: '角度を測り始める線を見分けやすくするためです。', evidence: refract }]
  };
}

function activity(first, doubt) {
  const topic = first?.title ?? '今回の観察';
  const question = doubt ? excerpt(doubt.question) : 'どの観察結果からそう言えるかな？';
  const evidence = [first?.key, doubt?.key].filter(Boolean);
  const [choose, write] = CONFIG.ai.demoMinutes.activity;
  return {
    lesson: [{
      title: '「' + topic + '」の説明に使える観察結果を探す',
      why: '「' + question + '」に、記録をもとに答えるためです。',
      prep: '「' + topic + '」の教科書の図と、観察の記録を並べておきます。',
      steps: [
        { minutes: choose, teacher: '「' + question + '」と板書します。', students: '答えの手がかりになる図の部分を囲みます。' },
        { minutes: write, teacher: '板書を「見えたこと」と「考えたこと」に分けます。', students: '囲んだ部分と記録を比べ、「〜だから」と理由を添えて答えを書きます。' }
      ],
      ask: '図のどこを指せば、その理由が伝わるかな？', check: '観察したことと自分の考えを分けて説明できるか。', evidence
    }],
    improvements: [{ target: '「' + topic + '」のプリント', change: '図の横に「根拠にした記録」の欄を作ります。',
      reason: '疑問への答えを記録と結び付けるためです。', evidence }]
  };
}

function classMemo({ unit, concepts = [], reflections = [], plan }, first) {
  const doubts = reflections.filter(r => r.question?.trim());
  const light = unit?.title === '光の世界' && concepts.some(c => c.key.startsWith('c:light/'));
  const memo = light ? lightMemo(concepts) : activity(first, doubts[0]);
  if (plan) memo.lesson[0].why = '先生の予定に合わせました。' + memo.lesson[0].why;

  const summary = [];
  const notes = [...doubts, ...reflections.filter(r => !r.question?.trim() && (r.learned?.trim() || r.memo?.trim()))];
  for (const row of notes) {
    const quote = row.question?.trim() || row.learned?.trim() || row.memo;
    const sentence = '『' + excerpt(quote) + '』' + (row.question?.trim() ? 'という疑問' : 'という記録') + 'があります。';
    if (!summary.includes(sentence)) summary.push(sentence);
    if (summary.length >= CONFIG.ai.demoFindingsMax) break;
  }
  if (reflections.length && !summary.length) summary.push('振り返りの文は空欄です。');
  if (summary.length === 1) {
    const learned = reflections.find(r => r.learned?.trim());
    summary.push(learned && doubts.length ? '分かったことには『' + excerpt(learned.learned) + '』と書かれています。'
      : doubts.length ? '疑問のどこまで解決できたかは、振り返りだけでは分かりません。'
        : '疑問の欄に記入はありません。');
  }

  const students = [];
  const lost = reflections.find(r => r.student && !r.learned?.trim() && Number.isFinite(r.level) && r.level <= CONFIG.insight.lowSelfEvalLevel);
  if (lost) {
    const note = lost.question?.trim() || lost.memo?.trim();
    students.push({ student: lost.student, kind: 'lost', evidence: [lost.key],
      seen: 'この生徒は、' + (note ? '『' + excerpt(note) + '』とあり、' : '') + '分かったことをまだ言葉にできない可能性があります。',
      action: 'この生徒に「覚えている場面から一緒にたどってみようか」と声をかけます。' });
  }
  const used = new Set();
  for (const row of doubts) {
    if (!row.student || row.student === lost?.student || used.has(row.student)) continue;
    students.push({ student: row.student, kind: 'support', evidence: [row.key],
      seen: 'この生徒には『' + excerpt(row.question) + '』という疑問が残っている可能性があります。', action: 'この生徒に「どこまでは自分で説明できそうかな？」と聞きます。' });
    used.add(row.student);
    if (used.size >= CONFIG.ai.demoFindingsMax) break;
  }
  return { summary, ...memo, students };
}
