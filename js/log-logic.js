// 記録のかたまりの読み取りと、出題（Opp）への変換。DOM・通信・Date.now() は使わない。

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// かたまり（'{"h":[...],"x":[...]}'）を読む。壊れていれば 1 件の bad にする
export function parseChunk(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { entries: [], bad: 1 };
  }
  if (!isObject(data) || !Array.isArray(data.h)) return { entries: [], bad: 1 };
  const entries = data.h.filter(isObject);
  return { entries, bad: data.h.length - entries.length };
}

// eid が同じものは 1 つにする。eid の無い古い記録はそのまま全部残す
export function mergeEntries(lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const e of list) {
      if (e && e.eid !== undefined && e.eid !== null) {
        if (seen.has(e.eid)) continue;
        seen.add(e.eid);
      }
      out.push(e);
    }
  }
  return out;
}

// 履歴 → 出題。点に使わない phase は除く（bad には数えない）。読めない記録は捨てて数える
export function toOpps(entries, keyOfConceptId, config) {
  const opps = [];
  let bad = 0;
  for (const e of entries) {
    if (!isObject(e)) { bad++; continue; }
    if (config.excludedPhases.includes(e.phase)) continue;
    const at = typeof e.at === 'string' ? Date.parse(e.at) : NaN;
    if (!Number.isFinite(at) || typeof e.conceptId !== 'string' || !e.conceptId ||
        typeof e.problemId !== 'string' || !e.problemId || typeof e.correct !== 'boolean') {
      bad++;
      continue;
    }
    const retry = e.phase === 'retry';
    const value = !e.correct ? 0 : retry ? config.score.retry : config.score.firstTry;
    opps.push({ at, conceptKey: keyOfConceptId(e.conceptId), problemId: e.problemId, phase: e.phase, retry, value });
  }
  opps.sort((a, b) => a.at - b.at);
  return { opps, bad };
}
