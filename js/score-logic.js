// 理解度の計算（設計書 7 章）。数値は config から受け取る。DOM・通信・Date.now() は使わない。

import { STAGES } from './config.js';

const DAY = 86400000;
const STAGE_IDS = STAGES.map(s => s.id);

// 問題ごとの難しさ。retry でない出題だけを、生徒の最初の解答で数える
export function problemDifficulty(oppsBySid, config, now = Infinity) {
  const s = config.score;
  const tally = Object.create(null);
  for (const opps of Object.values(oppsBySid)) {
    const first = Object.create(null);
    for (const o of opps) {
      if (o.retry || o.at > now) continue;
      if (!first[o.problemId] || o.at < first[o.problemId].at) first[o.problemId] = o;
    }
    for (const [pid, o] of Object.entries(first)) {
      const t = tally[pid] || (tally[pid] = { n: 0, ok: 0 });
      t.n++;
      if (o.value > 0) t.ok++;
    }
  }
  const out = Object.create(null);
  for (const [pid, t] of Object.entries(tally)) {
    const rate = t.ok / t.n;
    out[pid] = { n: t.n, rate, hard: t.n >= s.hardMinStudents && rate < s.hardRateBelow };
  }
  return out;
}

// 1 人・1 項目の点と段階。now より後の出題は使わない
export function scoreConcept(opps, difficulty, now, config) {
  const s = config.score;
  const used = opps.filter(o => o.at <= now);
  const firstTry = used.filter(o => !o.retry);
  const retries = used.filter(o => o.retry);
  const correctFirst = firstTry.filter(o => o.value > 0);

  // 定着: 最初に正解した時刻から retainAfterDays 日以上あとに、1 回目で正解している
  const earliest = correctFirst.length ? Math.min(...correctFirst.map(o => o.at)) : null;
  const retained = earliest !== null &&
    correctFirst.some(o => o.at - earliest >= s.retainAfterDays * DAY);

  // 難しい問題は問題の数で数える（同じ問題は 1 問）
  const isHard = o => !!(difficulty[o.problemId] && difficulty[o.problemId].hard);
  const hardTried = new Set(used.filter(isHard).map(o => o.problemId));
  const hardOk = new Set(correctFirst.filter(isHard).map(o => o.problemId));

  const evidence = {
    count: used.length,
    firstTryCount: firstTry.length,
    firstTryCorrect: correctFirst.length,
    retryCount: retries.length,
    retryCorrect: retries.filter(o => o.value > 0).length,
    lastAt: used.length ? Math.max(...used.map(o => o.at)) : null,
    retained,
    hardCount: hardTried.size,
    hardCorrect: hardOk.size
  };

  if (used.length < s.minOpps) return { score: null, stage: 'unmeasured', evidence };

  let sum = 0;
  let wsum = 0;
  for (const o of used) {
    const w = 0.5 ** ((now - o.at) / DAY / s.halfLifeDays) * (isHard(o) ? s.hardWeight : 1);
    sum += w * o.value;
    wsum += w;
  }
  if (!Number.isFinite(wsum) || wsum === 0) return { score: null, stage: 'unmeasured', evidence };
  const score = Math.round(sum / wsum * 100);

  let stage;
  if (score < s.partialFrom) stage = 'none';
  else if (score < s.understoodFrom) stage = 'partial';
  else if (!retained) stage = 'understood';
  else stage = hardOk.size >= s.appliedHardCorrect ? 'applied' : 'retained';
  return { score, stage, evidence };
}

// 単元の点: 測定ずみの項目の平均。測定ずみが少なければ null
export function scoreUnit(results, config) {
  const measuredList = results.filter(r => r.stage !== 'unmeasured' && r.score !== null);
  const total = results.length;
  const measured = measuredList.length;
  if (total === 0 || measured / total < config.score.unitMinMeasuredRatio || measured === 0) {
    return { score: null, measured, total };
  }
  const avg = measuredList.reduce((a, r) => a + r.score, 0) / measured;
  return { score: Math.round(avg), measured, total };
}

// 段階ごとの数
export function stageCounts(results) {
  const out = Object.fromEntries(STAGE_IDS.map(id => [id, 0]));
  for (const r of results) if (r.stage in out) out[r.stage]++;
  return out;
}
