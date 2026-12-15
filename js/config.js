// 数値・段階の表。重み・境目・日数・間隔はすべてここに置き、ほかのファイルには直接書かない。
export const CONFIG = {
  // 理解度の点の決め方（設計書 7 章）
  score: {
    firstTry: 1,              // 1 回目の正答の重み
    retry: 0.5,               // やり直しで正答したときの重み
    halfLifeDays: 30,         // 古い解答の重みが半分になる日数
    hardWeight: 1.5,          // 難しい問題の重み
    hardRateBelow: 0.5,       // 正答率がこれ未満なら「難しい問題」
    hardMinStudents: 5,       // 難易度を決めるのに必要な最低人数
    minOpps: 3,               // 点を出すのに必要な最低の出題数
    partialFrom: 40,          // 部分理解の境目（点）
    understoodFrom: 70,       // 理解の境目（点）
    retainAfterDays: 7,       // 定着とみなす日数
    appliedHardCorrect: 2,    // 応用に必要な、難しい問題の正答数
    unitMinMeasuredRatio: 0.5 // 単元の点を出すのに必要な、測定済みの項目の割合
  },
  // 気づきの決め方
  insight: {
    gapPoints: 25,            // 自己評価と実力の差
    supportNoneConcepts: 2,   // 手助けが要る目安の未理解の項目数
    dropPoints: 15,           // 下がったとみなす点
    dropDays: 14,             // 下がりを見る日数
    lowSelfEvalRun: 2,        // 自己評価が低い回の連続数
    manyUnmeasuredRatio: 0.5, // 未測定が多いとみなす割合
    weakMinMeasured: 3,       // 「つまずきやすい項目」に出すのに必要な測定ずみの人数
    lowSelfEvalLevel: 2       // 自己評価が「低い」とみなす段階（これ以下）
  },
  selfEval: { min: 1, max: 4 }, // 自己評価の段階の範囲
  weeks: { max: 12 },           // 移り変わりに出す週の数（新しい方を残す）
  detail: { maxAnswers: 300 },  // 生徒の解答の一覧の最大件数
  view: {
    backMax: 20, answerFirst: 5, answerPageSize: 30, supportTop: 5, weakTop: 3, foldLength: 120, reflectionFirst: 5,
    map: { inset: 0.07, overviewWeights: [2, 7] }
  },
  demo: { retryRate: 0.5, retryCorrectRate: 0.8, retryDelayMs: 30000, extraRate: 0.2, extraDelayMs: 60000 },
  ai: {
    memoVersion: 2,
    demoMinutes: { refract: [2, 3, 3], mirror: [2, 3], activity: [2, 3] },
    chatShow: 3, demoFindingsMax: 2, demoQuestionChars: 30,
    demoDelayMs: 300, maxDateMs: 8.64e15, // ブラウザだけで使う待ち時間と日時の上限
    timeoutMs: 60000, maxBodyBytes: 200000, envelopeBytes: 200, textMax: 400, reflectionsMaxStudents: 60, reflectionsMaxChars: 24000,
    problemsMax: 20, wrongProblemsMax: 10, questionMax: 500, planMax: 300, historyTurns: 6, chatKeep: 20,
    resultMaxChars: 60000, noteMax: 200,
    tokenMax: 4096, maxOutputTokens: 8192, materialMax: 200, conceptsMax: 100, weeksMax: 60, lessonsMax: 100,
    historyAnswerMax: 800, scanRowsFactor: 5, scanTextFactor: 4, tasksMin: 2,
    out: { summary: 3, lesson: 3, steps: 5, students: 12, minutesMax: 50, improvements: 2, findings: 8, talk: 3, tasks: 4, answer: 6, textMax: 600, evidenceMax: 6 }
  },
  // 前提のさかのぼり
  trace: { maxDepth: 3 },
  refreshMs: 60000,           // 画面を開いている間の更新の間隔
  log: { minYear: 2020 },
  excludedPhases: ['warmup', 'live'], // 点に使わない出題の段階
  auth: {
    key: 'jugyolog:auth',     // 授業ログのログイン情報（読むだけ）
    tokenUrl: 'https://securetoken.googleapis.com/v1/token',
    jugyoUrl: 'https://schooldatahuruyama-lgtm.github.io/jugyo-log/',
    timeoutMs: 10000,
    refreshBeforeMs: 60000
  },
  cache: { dbName: 'rika-analytics', version: 1 }
};

// 理解度の段階（id・表示名・ますに入れる 1 文字）
export const STAGES = [
  { id: 'applied', label: '応用', mark: '応' },
  { id: 'retained', label: '定着', mark: '定' },
  { id: 'understood', label: '理解', mark: '理' },
  { id: 'partial', label: '部分理解', mark: '部' },
  { id: 'none', label: '未理解', mark: '未' },
  { id: 'unmeasured', label: '未測定', mark: '・' }
];

export function stageInfo(id) {
  return STAGES.find(s => s.id === id);
}
