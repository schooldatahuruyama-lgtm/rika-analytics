# 実装指示書: 公開の道具・静的なテスト・README（作業 8）

## 目的
第 1 弾を公開できる形にする。GitHub Pages 用の `pages` ブランチを作る道具、決まりを機械で確かめるテスト、先生向けの README を足す。

## 作るファイル
`tests/static.test.js`、`tools/pages-branch.mjs`、`tools/pages-branch.ps1`、`tests/pages-branch.test.js`、`README.md`
（`CLAUDE.md`・`AGENTS.md`・`.ai-tasks/.gitkeep`・`.ai-review/.gitkeep` は、もうある。変えない）

## 1. `tests/static.test.js`
`node --test` で、リポジトリの中のファイルを読んで確かめる（外のパッケージなし）。
- `index.html`・`css/`・`js/` の中に `http://`・`https://` で始まる文字が、`js/firebase-config.js` と `js/config.js` 以外に無い（SVG の名前空間 `http://www.w3.org/2000/svg` と `http://www.w3.org/1999/xhtml` だけは許す）。`js/problem-data.js`・`js/demo/demo-data.js` も対象に入れる。
- `js/firebase-config.js` と `js/config.js` にある住所の host が、`jyugyolog-default-rtdb.firebaseio.com`・`securetoken.googleapis.com`・`schooldatahuruyama-lgtm.github.io`（授業ログへのリンク）だけ。ほかにあれば失敗（実際の中身を読んで、今ある host と合わなければ、テストを通すためにコードを変えず、報告に書く）。
- `index.html` と `js/` の中の `import … from '…'`・`import '…'`・`<script src>`・`<link href>` の相対の先が、すべてファイルとしてある。`import()`（動的）も見る。
- `js/`・`index.html` に `innerHTML`・`outerHTML`・`insertAdjacentHTML`・`document.write`・`eval(`・`new Function` が無い。
- `js/` の中で `localStorage.setItem`・`localStorage.removeItem`・`localStorage.clear` を使っていない（`jugyolog:auth` は読むだけ）。
- `js/` の中に `console.log` が無い（`console.error`・`console.warn` は許す）。
- `index.html` に、外の `<script>`・`<link>`・`<img>`・フォントの読みこみが無い。

## 2. `tools/pages-branch.mjs` と `tools/pages-branch.ps1`
- 授業ログの `tools/pages-branch.ps1` と同じ考え方: **作業フォルダとふつうの index を変えずに**、HEAD の `index.html`・`css/`・`js/` と、空の `.nojekyll` だけを持つコミットを作り、`refs/heads/pages` を進める（前の `pages` があれば親にする）。コミットの文は `pages: <HEAD の短い番号>`。`js/version.js` などは作らない。
- `.mjs` は Node だけで動く（`node:child_process` の `execFileSync('git', …)`、一時の index は `GIT_INDEX_FILE` を `os.tmpdir()` の下に置き、最後に消す）。`git ls-tree -r HEAD --name-only -- index.html css js` で出たファイルを `git update-index --add --cacheinfo` で入れる。ファイルの mode は `ls-tree` の値を使う。
- 引数 `--dry-run` のときは、入れるファイルの数と一覧の先頭だけを出し、`refs/heads/pages` を変えない。
- 作業フォルダにコミットしていない変更があるときは、「コミットしていない変更は公開に入りません」と 1 行出す（止めない）。
- `git push` はしない。終わりに `pages branch updated: <commit> (HEAD <短い番号>, files <数>)` と、次にすること（`git push origin pages`。最初の 1 回は GitHub の Settings → Pages → Branch: pages / (root)）を出す。
- `.ps1` は同じことを PowerShell で行う（授業ログのものと同じ書き方。英語のコメント。`$paths = @("index.html", "css", "js")`）。
- `tests/pages-branch.test.js`: 一時フォルダ（`os.tmpdir()`）に小さい git のリポジトリを作り（`git init`、`user.name`・`user.email` をそのリポジトリだけに設定、`index.html`・`css/a.css`・`js/a.js`・`docs/x.md`・`tests/t.js` をコミット）、`tools/pages-branch.mjs` を **そのフォルダを対象に** 動かして（道具は `--root <フォルダ>` を受ける。無ければ道具のあるリポジトリ）、`pages` の中身が `index.html`・`css/a.css`・`js/a.js`・`.nojekyll` だけ、作業フォルダと `git status` が変わらない、2 回目は親が 1 回目のコミット、`--dry-run` では `pages` ができない、を確かめる。サンドボックスで `git` を動かせないときは、テストは書いたうえで、動かせなかったことを報告に書く。

## 3. `README.md`
先生が読む。やさしい日本語、短い文。授業ログの README と同じ書き方（見出し・番号つきの手順・表）。次の順で書く。
1. **理科学習分析**: 何をするアプリか（理科クエストと授業ログの記録を読むだけで、生徒の理解度を出す。先生だけが使う。記録は書きかえない）。
2. **いまの状態**: 第 1 弾（記録を集める土台と、分析・見える化。AI は使わない）を作った。**実際のデータでは、まだ確かめていない**（下の「公開後の確認」が済むまで）。
3. **開き方**: 授業ログに先生としてログインした同じブラウザで、公開されたページを開く（ログインの画面は無い。ログインしていないときは授業ログへの案内が出る）。住所は `https://schooldatahuruyama-lgtm.github.io/rika-analytics/`（公開したあと）。
4. **画面**: ホーム（クラスのまとめ・生徒 × 学習項目の表・今、確かめること）／生徒／学習項目／成長と定着／学習内容マップ を 1〜2 行ずつ。
5. **理解度の決め方**: 設計書 7 章と `js/config.js` の今の値を **読んで** 表にする（出題の点、新しさの重み、難しい問題の重み、段階の境目、定着・応用の条件、未測定＝出題が足りない、自己評価とのずれ、手助けが要りそうな生徒の条件）。「数値は `js/config.js` だけにある。変えたいときは Claude Code に伝える」と書く。段階は 6 つ（未測定・未理解・部分理解・理解・定着・応用）で、未測定は「分からない」ではなく「まだ測れていない」。
6. **さかのぼりの候補について**: つながり（前提）から出した「再確認の候補」であって、原因を決めるものではない。
7. **第 1 弾で出ないもの**: まちがえた答えの中身（理科クエストが残していない）、先生の手入力の評価、AI による分析・文章の読み取り（第 2 弾以降で別に設計）、氏名（出すのはクラス名と出席番号だけ）。
8. **練習モード**: `?demo=1` を付けて開くと、架空のデータで動く（Firebase につながない）。手元で開くには `python -m http.server 8000` などでこのフォルダを配り、`http://localhost:8000/?demo=1`。ダミーの作り方は `tools/dummy/README.md`。
9. **先生の作業（最初の 1 回）**: 学習内容マップの編集（つながりを足す・消す、単元の対応）を保存するには、授業ログの規則に `analytics` を足す（`docs/setup/rules.md`）。足すまでは、見ることはできるが保存は「許可がありません」になる。
10. **公開の手順**: `node tools/pages-branch.mjs`（Windows は `powershell -NoProfile -ExecutionPolicy Bypass -File tools/pages-branch.ps1`）→ `git push origin pages` → 最初の 1 回だけ GitHub の Settings → Pages → Branch: `pages` / `(root)`。
11. **公開後の確認**: `CLAUDE.md` の 3 つを表にする（列: 確認すること・結果・日付）。結果の欄は 3 つとも「まだ」。
12. **個人情報について**: 氏名を保存・表示しない。通信先は授業ログの Firebase と Firebase のログインだけ。理解度の点は保存しない（開くたびに計算）。端末に取り置くのは理科クエストの解答の記録だけで、ログアウトすると消す。このリポジトリは公開なので、本物の生徒のデータを入れない。
13. **作り方（開発する人へ）**: ビルドなし。`npm test`。決まりは `CLAUDE.md`・`AGENTS.md`、設計は `docs/superpowers/specs/`。

実際のコードと食いちがうことを書かない（書く前に `js/config.js`・`js/views/`・`docs/setup/rules.md` を読む）。分からない点は「未確認」と書き、報告にも書く。

## 守ること
- `js/`・`css/`・`index.html` は変えない（静的なテストが失敗する所を見つけたら、変えずに報告に書く）。
- 外のパッケージを入れない。`git add`・`git commit`・`git push` をしない（テストの中の一時リポジトリは別）。
- 完了の条件: `npm test` がすべて成功（静的なテストがコードの問題で失敗する場合は、その出力を報告に書く）。
