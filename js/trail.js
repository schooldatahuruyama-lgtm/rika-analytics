import { CONFIG } from './config.js';
import { parseRoute } from './router.js';

export function createTrail() {
  const pages = [];
  const last = () => pages.at(-1) ?? null;

  function move(from, hash) {
    if (last()?.hash === hash) return pages.pop();
    // となりの生徒やマップの中に移っても、もどる先は変えない。
    const { name } = parseRoute(from.hash);
    if ((name === 'student' || name === 'map') && parseRoute(hash).name === name) return null;
    pages.push(from);
    if (pages.length > CONFIG.view.backMax) pages.shift();
    return null;
  }

  return { move, last, clear() { pages.length = 0; } };
}
