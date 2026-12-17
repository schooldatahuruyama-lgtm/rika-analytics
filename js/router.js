import { supportGroups } from './lesson-logic.js';

const filters = new Set(['support', 'unmeasured', 'unscored', ...supportGroups.map(([id]) => id)]);

export function parseRoute(hash) {
  const home = { name: 'home', params: {} };
  if (!hash.startsWith('#/')) return home;
  const [name, ...parts] = hash.slice(2).split('/');
  if (!parts.length && ['growth', 'ai', 'map', 'students'].includes(name)) return { name, params: {} };
  if (parts.includes('')) return home;
  try {
    const [first, second] = parts.map(decodeURIComponent);
    if (name === 'students' && parts.length === 1 && filters.has(first)) return { name, params: { filter: first } };
    if (name === 'map' && parts.length === 1) return { name, params: { unitId: first } };
    if (name === 'student' && parts.length === 1) return { name, params: { sid: first } };
    if ((name === 'concept' || name === 'map') && parts.length === 2) return { name, params: { unitId: first, conceptId: second } };
  } catch {
    return home;
  }
  return home;
}

export function routeHash(name, params = {}) {
  if (name === 'students' && filters.has(params.filter)) return '#/students/' + params.filter;
  if (name === 'student') return '#/student/' + encodeURIComponent(params.sid);
  if (name === 'concept' || (name === 'map' && params.unitId && params.conceptId)) {
    return '#/' + name + '/' + [params.unitId, params.conceptId].map(encodeURIComponent).join('/');
  }
  if (name === 'map' && params.unitId) return '#/map/' + encodeURIComponent(params.unitId);
  return ['map', 'growth', 'ai', 'students'].includes(name) ? '#/' + name : '#/';
}
