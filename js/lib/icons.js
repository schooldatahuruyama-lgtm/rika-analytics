import { el } from './dom.js';

const paths = {
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16',
  home: 'M3 4a1 1 0 0 1 1-1h6v7H3z M14 3h6a1 1 0 0 1 1 1v6h-7z M3 14h7v7H4a1 1 0 0 1-1-1z M14 14h7v6a1 1 0 0 1-1 1h-6z',
  students: 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 3.4a4 4 0 0 1 0 7.3M22 21v-2a4 4 0 0 0-3-3.9',
  growth: 'M3 3v17a1 1 0 0 0 1 1h17M6 14l5-5 4 3 6-7M16 5h5v5',
  book: 'M6 3h13a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 3v18M2 8h4M2 16h4M12 8h5M12 12h4',
  chat: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2z M8 9h9M8 13h5',
  clip: 'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8.5 14l2.5 2.5 5-5.5',
  star: 'M12 2l3.2 6.5 7.1 1-5.1 5 1.2 7L12 18.2l-6.4 3.3 1.2-7-5.1-5 7.1-1z',
  check: 'M4 12l5 5L20 6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  arrow: 'M4 12h15M13 5l7 7-7 7',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2zM7 3v4M17 3v4M3 10h18',
  edit: 'M13 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-8M17.5 3.5a2.12 2.12 0 0 1 3 3l-10 10-4 1 1-4z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',
  copy: 'M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z M15 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1',
  spark: 'M10 4c.8 7 2.1 8.2 8 9-6 1.1-7 2-8 9-1-7-2.3-8-8-9 5.8-.9 7-2 8-9z M19 2v6m-3-3h6M19 17v4m-2-2h4',
  history: 'M3 4v6h6M3.2 10a9 9 0 1 1 1 7M12 7v5l3 2'
};

export function icon(name) {
  return el('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, el('path', { d: paths[name] }));
}
