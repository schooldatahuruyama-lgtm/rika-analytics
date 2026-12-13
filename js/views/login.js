import { CONFIG } from '../config.js';
import { el } from '../lib/dom.js';

export function render(root, ctx) {
  const { status, error } = ctx.state;
  if (status === 'loading') {
    root.replaceChildren(el('p', { role: 'status' }, '読みこみ中…'));
    return;
  }
  root.replaceChildren(el('section', { class: 'login' },
    el('h2', {}, status === 'error' ? error : '授業ログに先生としてログインしてください'),
    ctx.state.notices.map(text => el('p', { role: 'alert' }, text)),
    el('a', { href: CONFIG.auth.jugyoUrl }, '授業ログを開く'),
    el('a', { href: '?demo=1' }, '練習モードで見る')));
}
