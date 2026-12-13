import { CONFIG } from './config.js';
import { FIREBASE } from './firebase-config.js';

export class AuthError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

const valid = v => typeof v === 'string' && v.trim() !== '';

export function createAuth({ storage, fetch, config = CONFIG, apiKey = FIREBASE.apiKey, now }) {
  let session = null;

  // 授業ログでのログアウトやアカウントの切り替えも反映する
  function read() {
    let saved;
    try {
      saved = JSON.parse(storage.getItem(config.auth.key));
    } catch {
      saved = null;
    }
    if (!valid(saved?.uid) || !valid(saved.refreshToken)) session = null;
    else if (saved.uid !== session?.uid || saved.refreshToken !== session.refreshToken) {
      session = { uid: saved.uid, refreshToken: saved.refreshToken };
    }
    return session;
  }

  async function refresh(current) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.auth.timeoutMs);
    try {
      const response = await fetch(config.auth.tokenUrl + '?key=' + encodeURIComponent(apiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: current.refreshToken }).toString(),
        signal: controller.signal
      });
      if ([400, 401, 403].includes(response.status)) throw new AuthError('expired');
      if (!response.ok) throw new AuthError('server');
      const data = await response.json();
      const seconds = Number(data?.expires_in);
      if (!valid(data?.id_token) || data.user_id !== current.uid || !Number.isFinite(seconds) || seconds <= 0) {
        throw new AuthError('expired');
      }
      if (read() !== current) throw new AuthError('signed-out');
      const expiry = new Date(now());
      expiry.setUTCSeconds(expiry.getUTCSeconds() + seconds);
      current.refreshAt = expiry.setUTCMinutes(expiry.getUTCMinutes() - 1);
      current.token = data.id_token;
      return current.token;
    } catch (e) {
      if (e instanceof AuthError) throw e;
      throw new AuthError(e instanceof SyntaxError ? 'expired' : 'offline');
    } finally {
      clearTimeout(timer);
    }
  }

  async function token() {
    const current = read();
    if (!current) throw new AuthError('signed-out');
    if (now() < current.refreshAt) return current.token;
    // 同時に名簿を読んでも取り直しは 1 回だけ
    current.pending ??= refresh(current).finally(() => { current.pending = null; });
    return current.pending;
  }

  return { token, uid: () => read()?.uid ?? null, signedIn: () => read() !== null };
}
