// HEAD の公開用ファイルだけで pages を進める。push は手で行う。
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { root: { type: 'string' }, 'dry-run': { type: 'boolean' } } });
const cwd = values.root ? resolve(values.root) : join(dirname(fileURLToPath(import.meta.url)), '..');
const ref = 'refs/heads/pages';
const env = { ...process.env };
for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];

function printLine(line) {
  writeSync(1, line + '\n');
}

function git(...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trimEnd();
}

if (git('worktree', 'list', '--porcelain').split(/\r?\n/).includes('branch ' + ref)) {
  printLine('pages ブランチを開いている作業フォルダがあります。別のブランチに切り替えてから、もう一度行ってください。');
  process.exit(1);
}
if (git('--no-optional-locks', 'status', '--porcelain')) {
  printLine('コミットしていない変更は公開に入りません');
}
const head = git('rev-parse', 'HEAD');
const short = git('rev-parse', '--short', head);
// 名前と mode・オブジェクト番号をまとめて読む。空白を含む名前もそのまま使う。
const entries = git('ls-tree', '-rz', head, '--', 'index.html', 'css', 'js')
  .split('\0').filter(Boolean).map(line => {
    const tab = line.indexOf('\t');
    const [mode, , oid] = line.slice(0, tab).split(' ');
    return { mode, oid, name: line.slice(tab + 1) };
  });
const names = [...entries.map(entry => entry.name), '.nojekyll'];
if (values['dry-run']) {
  printLine(`files ${names.length}`);
  printLine(names.slice(0, 10).join('\n'));
} else {
  const dir = mkdtempSync(join(tmpdir(), 'rika-pages-'));
  try {
    env.GIT_INDEX_FILE = join(dir, 'index');
    const parent = git('for-each-ref', '--format=%(objectname)', ref);
    for (const { mode, oid, name } of entries) {
      git('update-index', '--add', '--cacheinfo', mode, oid, name);
    }
    // 標準入力は閉じてあるので空のファイルになる。
    const empty = git('hash-object', '-w', '--stdin');
    git('update-index', '--add', '--cacheinfo', '100644', empty, '.nojekyll');
    const tree = git('write-tree');
    const commit = git('commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'pages: ' + short);
    git('update-ref', ref, commit, parent || '0'.repeat(head.length));
    printLine(`pages branch updated: ${commit} (HEAD ${short}, files ${names.length})`);
    printLine('git push origin pages');
    printLine('最初の 1 回は GitHub の Settings → Pages → Branch: pages / (root)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
