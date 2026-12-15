// 学習内容マップの計算（DOM・通信なし）
import { UNITS, conceptByKey, unitById } from './map-data.js';

const KINDS = ['prereq', 'related', 'advanced'];

// 組みこみのつながりに、先生が直した分（クラウド）を重ねる。
// cloud = { links: { <id>: { from, to, kind } }, removed: { <組みこみの id>: true } }
// 種類が不正なもの・マップに無い項目・自分自身へのもの・重なり（同じ from/to/kind。related は向きを問わない）は除く。
export function mergeLinks(builtin, cloud) {
  const removed = cloud?.removed ?? {};
  const added = Object.entries(cloud?.links ?? {}).map(([id, l]) => ({ id, from: l?.from, to: l?.to, kind: l?.kind }));
  const out = [];
  const seen = new Set();
  const candidates = [...builtin.filter(l => !Object.hasOwn(removed, l.id) || removed[l.id] !== true), ...added];
  for (const l of candidates) {
    if (!KINDS.includes(l.kind) || !conceptByKey(l.from) || !conceptByKey(l.to) || l.from === l.to) continue;
    const ends = l.kind === 'related' ? [l.from, l.to].sort() : [l.from, l.to];
    const k = ends.join('>') + ':' + l.kind;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ id: l.id, from: l.from, to: l.to, kind: l.kind });
  }
  return out;
}

// ある項目のまわりのつながり。related は両向き、advanced は key から先
export function linksOf(links, key) {
  const r = { prereq: [], related: [], advanced: [] };
  const push = (list, k) => { if (!list.includes(k)) list.push(k); };
  for (const l of links) {
    if (l.kind === 'prereq' && l.to === key) push(r.prereq, l.from);
    else if (l.kind === 'related' && l.from === key) push(r.related, l.to);
    else if (l.kind === 'related' && l.to === key) push(r.related, l.from);
    else if (l.kind === 'advanced' && l.from === key) push(r.advanced, l.to);
  }
  return r;
}

// この項目を前提にしている項目
export function nextOf(links, key) {
  return [...new Set(links.filter(l => l.kind === 'prereq' && l.from === key).map(l => l.to))];
}

// 前提を幅優先でさかのぼる（近い順）。同じ項目は 1 回で、輪になっていても止まる
export function traceBack(links, key, maxDepth) {
  const result = [];
  const seen = new Set([key]);
  let frontier = [key];
  for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
    const next = [];
    for (const k of frontier) {
      for (const l of links) {
        if (l.kind !== 'prereq' || l.to !== k || seen.has(l.from)) continue;
        seen.add(l.from);
        result.push({ key: l.from, depth });
        next.push(l.from);
      }
    }
    frontier = next;
  }
  return result;
}

// 授業ログの単元 → 理科クエストの単元 id。先生の対応（unitOf）が先、無ければ名前が同じもの
export function rikaUnitOfLesson(lesson, units, unitOf) {
  const id = lesson?.unitId;
  if (typeof id !== 'string') return null;
  if (unitOf && Object.hasOwn(unitOf, id) && unitById(unitOf[id])) return unitOf[id];
  if (!units || !Object.hasOwn(units, id)) return null;
  const name = units[id]?.name?.trim();
  if (!name) return null;
  return UNITS.find(u => u.title.trim() === name)?.id ?? null;
}
