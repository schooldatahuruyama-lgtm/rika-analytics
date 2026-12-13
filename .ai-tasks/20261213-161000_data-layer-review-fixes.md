# 修正の指示書: データを読む部分のレビュー指摘（.ai-review/20261213-160500_round1.md）

## 目的
作業 4 の Codex レビュー（High 2・Medium 6・Low 2）を直す。レビューの本文と修正案を先に読むこと。

## 変更するファイル
`js/repo.js`、`js/cache.js`、`js/auth.js`、`js/config.js`、`js/demo/demo-source.js`（必要なら）、`tools/dummy/make-demo.mjs`、`tests/repo.test.js`、`tests/cache.test.js`（無ければ作る）、`tests/auth.test.js`、`tests/net.test.js`、`tests/demo.test.js`、`tests/config.test.js`

## 変更内容
1. **H1**: 取り置きに世代番号を持たせる。`clear()`（と `clearLocal()`）で番号を進め、古い世代で始まった読みこみからの `putChunks` は何もしない。保存と消去の順も守る（消去のあとに古い保存が走らない）。
2. **H2**: `readLog` は、`shallow` の一覧を読めたあとに通信が切れたら、一覧にある名前のうち手元にあるものだけを使う。一覧そのものを読めなかったときだけ、取り置きの全部を使う。
3. **M1**: `students/<sid>` の読みこみは 1 人ずつ失敗を受ける。失敗した生徒は `uids[sid]` を `null` にせず、`ClassData` に `uidErrors: { <sid>: 'offline' | 'denied' | 'server' }` を足して区別し、`problems` に `N番の生徒の情報を読みこめませんでした` を足す。全員が失敗したときだけ `SourceError` を投げる。`uids[sid]` は `undefined`（鍵なし）にする。`js/analysis.js` は `uids` に鍵が無い生徒を `usesRika: false` として扱うので、変えなくてよい（変えない）。
4. **M2**: `cache` に `async rememberClass(classId, uids: string[]) → 消した uid の配列` を足す。クラスごとの uid の一覧を IndexedDB の別の store（`classes`）に覚え、前の一覧にあって今の一覧に無い uid のうち、ほかのクラスの一覧にも無いものの取り置きを消す。`loadClass` が、uid を全員分読めたとき（`uidErrors` が空のとき）だけ呼ぶ。IndexedDB の版は `CONFIG.cache.version` を 2 に上げ、`onupgradeneeded` で無い store だけ作る。
5. **M3**: `cache.clear()` は失敗したら投げる（ふだんの読み書きは今までどおり投げない）。`clearLocal()` は `SourceError('server')` ではなく、そのまま分かる誤り（`SourceError('local')` を新しく足す）にして投げる。
6. **M4**: かたまりの値が文字でないときは、取り置かず、その生徒の `bad` に 1 を足す。
7. **M5**: 通信切れで、その生徒に出せる取り置きが 1 つも無いときは `N番の理科クエストの記録を読みこめませんでした` を足す。取り置きを出せた生徒が 1 人でもいれば `通信できないため、前に読みこんだ記録を出しています` も足す（1 回だけ）。
8. **M6**: レビューの表のテストをすべて足す。`tests/repo.test.js` のかたまりは、`eid` がちがうものと、わざと重なるものを分ける。
9. **L1**: `js/auth.js` の期限の余裕を `CONFIG.auth.refreshBeforeMs: 60000` に移す（`tests/config.test.js` に足す）。ダミー生成の数値は移さず、`tools/dummy/make-demo.mjs` の上に「ここの数は、判定の基準ではなく、架空のデータの中身」と 1 行書く。
10. **L2**: `tools/dummy/make-demo.mjs` を、中身を作る関数（`export function buildDemoFileText()`）と、ファイルに書く部分（`node tools/dummy/make-demo.mjs` で直接動かしたときだけ）に分ける。`tests/demo.test.js` で、作った文字が `js/demo/demo-data.js` と同じで、400000 バイト以下であることを確かめる。

## 守ること
- 作業 5 で作られた `js/store.js`・`js/main.js`・`js/views/` は、`ClassData` に `uidErrors` が足されても動くこと（読むだけで、変えない。問題があれば報告に書く）。
- `jugyolog:auth` は読むだけ。通行証を誤りの文やログに出さない。
- 完了の条件: `npm test` がすべて成功。
