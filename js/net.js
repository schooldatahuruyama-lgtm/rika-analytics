import { CONFIG } from './config.js';
import { FIREBASE } from './firebase-config.js';

export class NetError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

export function createNet({ fetch, auth, databaseURL = FIREBASE.databaseURL, timeoutMs = CONFIG.auth.timeoutMs }) {
  async function request(method, path, value, shallow) {
    const token = await auth.token();
    const key = path.split('/').map(encodeURIComponent).join('/');
    const url = databaseURL.replace(/\/$/, '') + '/' + key + '.json?auth=' + encodeURIComponent(token)
      + (shallow ? '&shallow=true' : '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const options = { method, signal: controller.signal };
      if (method === 'PUT') {
        options.body = JSON.stringify(value);
        options.headers = { 'Content-Type': 'application/json' };
      }
      const response = await fetch(url, options);
      if ([401, 403].includes(response.status)) throw new NetError('denied');
      if (!response.ok) throw new NetError('server');
      if (method === 'GET') return await response.json();
    } catch (e) {
      if (e instanceof NetError) throw e;
      throw new NetError(e instanceof SyntaxError ? 'server' : 'offline');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get: (path, { shallow } = {}) => request('GET', path, undefined, shallow),
    put: (path, value) => request('PUT', path, value),
    remove: path => request('DELETE', path)
  };
}
