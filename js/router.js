export function parseRoute(hash) {
  const home = { name: 'home', params: {} };
  if (!hash.startsWith('#/')) return home;
  const [name, ...parts] = hash.slice(2).split('/');
  if (!parts.length && (name === 'growth' || name === 'ai' || name === 'map')) return { name, params: {} };
  if (parts.includes('')) return home;
  try {
    const [first, second] = parts.map(decodeURIComponent);
    if (name === 'map' && parts.length === 1) return { name, params: { unitId: first } };
    if (name === 'student' && parts.length === 1) return { name, params: { sid: first } };
    if ((name === 'concept' || name === 'map') && parts.length === 2) return { name, params: { unitId: first, conceptId: second } };
  } catch {
    return home;
  }
  return home;
}

export function routeHash(name, params = {}) {
  if (name === 'student') return '#/student/' + encodeURIComponent(params.sid);
  if (name === 'concept' || (name === 'map' && params.unitId && params.conceptId)) {
    return '#/' + name + '/' + [params.unitId, params.conceptId].map(encodeURIComponent).join('/');
  }
  if (name === 'map' && params.unitId) return '#/map/' + encodeURIComponent(params.unitId);
  return name === 'map' || name === 'growth' || name === 'ai' ? '#/' + name : '#/';
}
