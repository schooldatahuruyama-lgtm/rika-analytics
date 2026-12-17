// 先生が書いた文だけをタブに保存する。生徒の原文・ID・AIの回答は保存対象外。
import { CONFIG } from './config.js';

export const outcomes = ['実施した', '一部実施', '見送った'];
export const decisions = ['もう一度扱う', '次に進む'];
const blank = () => ({ draft: '', saved: '', review: '', outcome: '', next: '', previousId: null });
function readEntry(row) {
  const text = v => typeof v === 'string' ? v.slice(0, CONFIG.ai.planMax) : '';
  return {
    draft: text(row?.draft), saved: text(row?.saved), review: text(row?.review),
    outcome: outcomes.includes(row?.outcome) ? row.outcome : '',
    next: decisions.includes(row?.next) ? row.next : '',
    previousId: typeof row?.previousId === 'string' ? row.previousId : null
  };
}

export function createNotebook({ demo, uid }, getStorage = () => sessionStorage) {
  const key = 'rika-analytics:notes:v1:' + (demo ? 'demo' : 'teacher');
  let storage, owner, entries = new Map();
  try { storage = getStorage(); } catch { /* 保存禁止の端末ではページ内だけで使う */ }

  function clear() {
    entries = new Map();
    owner = undefined;
    try { storage?.removeItem(key); } catch { storage = null; }
  }

  function forLesson(state, lesson = state.lessonId) {
    const current = demo ? 'demo' : uid?.();
    if (!current || !lesson) return null;
    if (owner !== current) {
      entries = new Map();
      owner = current;
      try {
        const data = JSON.parse(storage?.getItem(key) ?? 'null');
        if (data?.owner === current && Array.isArray(data.rows)) {
          for (const [id, row] of data.rows) entries.set(id, readEntry(row));
        } else storage?.removeItem(key);
      } catch { clear(); owner = current; }
    }
    const id = JSON.stringify([state.year, state.classId, state.unitId, lesson]);
    if (!entries.has(id)) entries.set(id, blank());
    const entry = entries.get(id);
    return {
      entry, get persistent() { return !!storage; },
      update(change) {
        if (entries.get(id) !== entry || (!demo && uid?.() !== current)) return false;
        Object.assign(entry, readEntry({ ...entry, ...change }));
        if (storage) {
          try {
            const rows = [...entries].filter(([, row]) => row.draft || row.saved || row.review || row.outcome || row.next);
            storage.setItem(key, JSON.stringify({ owner, rows }));
          } catch {
            try { storage.removeItem(key); } catch { /* 取り置き不可 */ }
            storage = null;
          }
        }
        return true;
      }
    };
  }
  return { clear, forLesson };
}
