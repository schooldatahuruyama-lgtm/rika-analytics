import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../tools/pages-branch.mjs', import.meta.url));

function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'rika pages-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];
  const options = { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] };
  const git = (...args) => execFileSync('git', args, options).trimEnd();
  const run = (...args) => execFileSync(process.execPath, [tool, '--root', cwd, ...args], {
    ...options, cwd: process.cwd()
  });
  git('init', '-q');
  git('config', 'commit.gpgSign', 'false');
  git('config', 'user.name', 'Pages Test');
  git('config', 'user.email', 'pages@example.invalid');
  for (const name of ['index.html', 'css/a.css', 'js/a.js', 'docs/x.md', 'tests/t.js']) {
    const path = join(cwd, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, name);
  }
  chmodSync(join(cwd, 'js/a.js'), 0o755);
  git('add', '.');
  git('update-index', '--chmod=+x', 'js/a.js');
  git('commit', '-qm', 'initial');
  return { cwd, git, run };
}

test('公開の予行ではファイル数と一覧を出し、pages は作らない', t => {
  const { git, run } = repository(t);
  const output = run('--dry-run');
  assert.match(output, /files 4/);
  assert.match(output, /index\.html/);
  assert.doesNotMatch(output, /docs\/|tests\/|コミットしていない/);
  assert.equal(git('branch', '--list', 'pages'), '');
});

test('HEAD の公開ファイルだけを使い、作業中の変更と index を保って pages を進める', t => {
  const { cwd, git, run } = repository(t);
  writeFileSync(join(cwd, 'index.html'), 'staged');
  git('add', 'index.html');
  writeFileSync(join(cwd, 'index.html'), 'working');
  writeFileSync(join(cwd, 'js/local.js'), 'local');
  function snapshot() {
    const files = readdirSync(cwd, { recursive: true, withFileTypes: true })
      .filter(f => f.isFile() && !f.parentPath.split(/[\\/]/).includes('.git'))
      .map(f => join(f.parentPath, f.name)).sort();
    return {
      head: git('rev-parse', 'HEAD'), status: git('status', '--porcelain'),
      index: git('ls-files', '--stage'), files: files.map(path => [path, readFileSync(path, 'utf8')])
    };
  }
  const before = snapshot();
  const output = run();
  assert.match(output, /コミットしていない変更は公開に入りません/);
  const first = git('rev-parse', 'pages');
  const short = git('rev-parse', '--short', 'HEAD');
  assert.ok(output.includes(`pages branch updated: ${first} (HEAD ${short}, files 4)`));
  assert.equal(git('log', '-1', '--format=%s', 'pages'), 'pages: ' + short);
  assert.equal(git('log', '-1', '--format=%P', 'pages'), '');
  assert.equal(git('ls-tree', '-r', '--name-only', 'pages'), '.nojekyll\ncss/a.css\nindex.html\njs/a.js');
  assert.equal(git('cat-file', '-s', 'pages:.nojekyll'), '0');
  const paths = ['--', 'index.html', 'css', 'js'];
  assert.equal(git('ls-tree', '-r', 'pages', ...paths), git('ls-tree', '-r', 'HEAD', ...paths));
  assert.deepEqual(snapshot(), before);
  run();
  assert.equal(git('log', '-1', '--format=%P', 'pages'), first);
  assert.deepEqual(snapshot(), before);
});

test('別の作業フォルダで pages を開いていたら更新せずに止める', t => {
  const { git, run } = repository(t);
  git('worktree', 'add', '-q', '-b', 'pages', 'other');
  const before = git('rev-parse', 'pages');
  assert.throws(() => run(), e => e.status === 1 &&
    e.stdout.includes('pages ブランチを開いている作業フォルダがあります。別のブランチに切り替えてから、もう一度行ってください。'));
  assert.equal(git('rev-parse', 'pages'), before);
  assert.equal(git('-C', 'other', 'status', '--porcelain'), '');
});
