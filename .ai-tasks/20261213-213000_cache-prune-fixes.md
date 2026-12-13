# 修正の指示書: 取り置きの整理と世代（最後のレビュー round 2 の指摘）

レビュー: `.ai-review/20261213-211500_round2.md`（本文・再現の手順・修正案と、末尾の「Claude Code の対応」を先に読む）。

## 変更するファイル
`js/repo.js`、`js/cache.js`、`js/store.js`（要るなら）、`tests/repo.test.js`、`tests/cache.test.js`、`tests/store.test.js`

## 直すこと
1. **H1**: `repo.loadIndex` が `pruneClasses` を呼ぶのは、読んだ `classes` が配列でないもの（object）で、整えたあとの正しいクラスが 1 つ以上あるときだけ。渡すのは **生の一覧の鍵すべて**（年度が数でないなどで画面に出さないクラスも、鍵があれば「ある」とする）。テスト: レビューの表の 5 つ（`null`・`{}`・`[]`・形の悪いクラスが混じる・正しい）。
2. **H2**: `loadIndex` は、通信を始める前に `cache.generation()` を読み、`pruneClasses(ids, generation)` に渡す。`pruneClasses` は、書きこみトランザクションの中で `meta` の世代を読み、ちがえば何もしない。テスト: レビューの順（先生 A の一覧が遅れて届く）で、先生 B の名簿と取り置きが残る。
3. **M1**: 一覧の読みこみを始めたときの世代を、その更新の中の `loadClass` に引きつぐ（`loadIndex` の結果に、列挙されない形か `source` の中の変数で持たせる。`loadClass(classId, { generation })` のように渡してもよい。`store.js` の呼び方を変えるなら、練習モードの source も合わせる）。`loadClass` は、渡された世代があればそれを使い、無いとき（クラスの切り替えだけのとき）は今までどおり自分で読む。テスト: レビューの表（2 つの `store`、同じ IndexedDB。タブ B が一覧を読みこみ中にタブ A が消す → B の応答のあとも取り置きは 0 件）。そのあとの B の次の更新では、ふつうに取り置ける。

## 守ること
- 古い uid の取り置きが戻らないこと・同じタブで読みこみ中に消したとき保存が残らないこと（今あるテスト）を壊さない。
- ここに無いファイルは変えない。`git add`・`git commit` はしない。
- 完了の条件: `npm test` がすべて成功。
