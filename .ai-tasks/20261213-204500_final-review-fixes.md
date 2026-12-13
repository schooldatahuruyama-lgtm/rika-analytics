# 修正の指示書: 最後のレビューの指摘（第 1 弾）

レビュー: `.ai-review/20261213-203000_round1.md`（本文・再現の手順・修正案と、末尾の「Claude Code の対応」を先に読む）。

## 変更するファイル
`js/store.js`、`js/main.js`、`js/auth.js`、`js/repo.js`、`js/cache.js`、`js/log-logic.js`、`js/score-logic.js`、`js/views/map.js`、`js/views/shell.js`、`js/demo/demo-source.js`（要るなら）、`css/app.css`（要るなら）、`tools/pages-branch.mjs`、`tools/pages-branch.ps1`、`docs/setup/rules.md`、`README.md`、`tests/` の対応するテスト

## 直すこと
1. **H1**: `store.refresh()` は、一覧（`loadIndex`）とクラスの読みこみの結果を返す（例 `{ indexOk: boolean, classOk: boolean }`。途中でクラスの切り替えが入っても、一覧の読みこみが失敗したら `indexOk: false`）。`views/map.js` は、案内の文ではなくこの値で「保存しました。」か「保存しましたが、新しい結果を読みこめませんでした。「更新」を押してください。」かを決める。テスト: レビューの表の順。
2. **H2**: `store` は、今の結果を読んだときの uid（`source.uid?.()`。`repo` と練習モードの source に `uid()` を足す。`auth.uid()` を返すだけ）を覚える。`refresh` の最初に、今の uid が覚えた uid とちがう（ログアウトをふくむ）なら、**通信の前に** `emptyState()` に戻して `clearLocal()` を呼ぶ（そのあと、ふつうに読みこむ。失敗したら前の結果は無いので `status: 'error'` か `signed-out`）。`main.js` は `window` の `storage` イベント（鍵 `jugyolog:auth`）で `store.refresh()` を呼ぶ。`jugyolog:auth` は読むだけ。テスト: レビューの順（先生 → 別の uid → 先生の確かめが通信エラー）で、前の分析と名簿が残らず、`clearLocal` が呼ばれる。
3. **H3**: `log-logic.js` の `toOpps` は、`at` が ISO 8601 の形（`YYYY-MM-DDTHH:MM:SS(.sss)?(Z|±HH:MM)`）で、年月日が実在し（`2026-02-30` は不可）、`config` に足す `log.minYear`（2020）以上の年のものだけを出題にする。合わないものは `bad` に数える（理科クエストは `new Date().toISOString()` で保存している）。`score-logic.js` の `scoreConcept` は、重みの合計が 0 か有限でないとき `score: null`・`stage: 'unmeasured'`。テスト: レビューの表の 3 つ（`bad` が増え、段階が変わらない）、ふつうの `toISOString()` の値は通る。`js/config.js` に `log: { minYear: 2020 }` を足してよい（`tests/config.test.js` も）。
4. **M1**: `docs/setup/rules.md` の規則: `from`・`to` は `/^[a-z0-9-]{1,40}\/[a-z0-9-]{1,60}$/` に合う文字列（`js/map-data.js` の今の全項目の鍵が通ることをテストで確かめる。通らない鍵があれば正規表現のほうを合わせる）。`unitOf/$unitId` の鍵は 100 文字まで（`$unitId.length <= 100`）。文書に「実在する単元・項目かどうかは、画面の側で確かめます」と 1 行。
5. **M2**: `tools/pages-branch.mjs`・`.ps1`: `git worktree list --porcelain` に `branch refs/heads/pages` があれば、「pages ブランチを開いている作業フォルダがあります。別のブランチに切り替えてから、もう一度行ってください。」を出して、何も変えずに終わる（終了コード 1）。テストを足す。
6. **M3**: `repo.loadIndex` が成功したとき、`cache.pruneClasses(今あるクラスの id の配列)` を呼ぶ: 1 つの書きこみトランザクションで、`classes` の中の、もう無いクラスの名簿を消し、残った名簿のどこにもいない uid の `chunks` を消す。取り置きが使えないとき・失敗したときは、読みこみを止めない。テスト: クラス A（uid x）とクラス B（uid y）→ A が無くなる → x の取り置きと A の名簿が消え、y は残る。
7. **M4**: `views/shell.js` に「この端末のデータを消す」ボタンを足す（画面のいちばん下の小さい行。`data-focus-key="clear-local"`）。押すと `confirm('この端末に取り置いた記録を消しますか？（記録そのものは消えません）')` → `store.clearLocal()`（`store` に足す。`source.clearLocal()` を呼び、成功なら `notices` に `この端末に取り置いた記録を消しました。`、失敗なら今ある「消せませんでした…」の文）。読みこみ中に押したときは、今の読みこみの保存が残らないこと（世代のしくみで足りるはず。テストで確かめる）。練習モードでは「練習モードでは、端末に記録を取り置いていません。」と出すだけでよい。
8. **M5**: 一部の生徒だけ取り置きを出したとき、案内を `N番・M番: 通信できないため、前に読みこんだ記録を出しています（いつの記録かは分かりません）` の形（出席番号の順、1 つの文）にする。今の、番号の無い文は使わない。テストを足す。
9. **L1**: `README.md` の「さかのぼりの候補について」の並びの説明を「多くのつまずきに関係する項目を先に、同じ数なら近い順に」に直す。7 で足すボタンのことを「個人情報について」に 1 行足す。
10. **L3**: 使っていない `main.js` の `go`、`auth.js` の `signedIn`、`cache.js` の `dropExcept` を消す（テストも合わせる。6 で要るなら形を変えて使ってよい）。`score-logic.js` の `STAGE_IDS` は `config.js` の `STAGES` から作る。

## 守ること
- 氏名を出さない。`jugyolog:auth` に書かない・消さない。数値は `js/config.js`。`innerHTML` を使わない。`console.log` を使わない。通行証を記録に出さない。
- ここに無いファイルは変えない（要ると思ったら報告に書く）。`git add`・`git commit` はしない。
- 完了の条件: `npm test` がすべて成功。報告に 1〜10 の対応と、ブラウザで確かめてほしい点を書く。
