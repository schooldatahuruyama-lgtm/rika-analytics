# 修正の指示書: データを読む部分（round 2）と 画面の枠・ホーム（round 1）のレビュー指摘

レビュー: `.ai-review/20261213-164500_round2.md`（本文と修正案、末尾の「Claude Code の対応」を先に読む）。

## 変更するファイル
`js/cache.js`、`js/repo.js`、`js/config.js`、`js/store.js`、`js/main.js`、`js/views/shell.js`、`js/views/home.js`、`js/views/login.js`、`js/lib/charts.js`、`tools/dummy/make-demo.mjs`、`js/demo/demo-data.js`（道具で作り直す）、`tests/` の対応するテスト（`cache`・`repo`・`store`・`charts`・`demo`・`config`、画面のテストを足すなら `tests/home-view.test.js`）

## 第 1 部: データを読む部分
1. **H1**: 取り置きの世代番号を IndexedDB の store `meta`（鍵 `generation`）に置く。`clear()` は同じ書きこみトランザクションで `chunks`・`classes` を空にして世代を 1 進める。`putChunks(uid, chunks, generation)` は、同じ書きこみトランザクションの中で `meta` の世代を読み、読みこみを始めたときの世代とちがえば保存しない。`cache.generation()` で今の世代を読める。テスト: 同じ IndexedDB を開く 2 つの `createCache` で、A が読みこみ中に B が `clear()` → A の保存が捨てられる。
2. **M2**: `loadClass` は、uid を全員分読めたら、記録を読む前に `rememberClass` を呼ぶ。`putChunks` は、同じトランザクションで `classes` を読み、その uid がどのクラスの一覧にも無ければ保存しない。uid を読めなかった生徒がいて `rememberClass` を呼べないときは、そのクラスの前の一覧に今回読めた uid を足すだけにする（消さない）。テスト: レビューの表の順（uid が x → y に変わる間に x の応答が遅れて届く）で、`x` の取り置きが残らない。
3. **版**: IndexedDB の版は 1 に戻し、最初から `chunks`・`classes`・`meta` の 3 つを作る（このアプリはまだ公開していないので、前の版からの移行は要らない。その旨を `js/cache.js` のコメントに 1 行）。
4. **M5**: 「取り置きを出せた」は、`toOpps` を通して 1 件以上の出題になる解答があるとき、とする（`repo.js` は `log-logic.js` の関数を使ってよい。`keyOfConceptId` は恒等の関数でよい）。全部が無効なら、番号つきの `N番の理科クエストの記録を読みこめませんでした`。
5. **L1（第 2 部）**: `loadIndex` は、`classes` の中の、もの（object）でない値を捨てる。`name` が文字でなければ `'（名前なし）'`、`year` が数でなければそのクラスを捨てる。

## 第 2 部: 画面の枠・ホーム
6. **H1**: `store` は、`loadIndex` が `denied` を投げたら `not-teacher` と同じ扱い（分析を隠す）。`loadClass` が `SourceError('denied')` を投げたときも分析を隠して `status: 'error'`、文は `このクラスの記録を読む許可がありません。`。`offline`・`server` は今までどおり前の結果を残す。
7. **M1**: 自動更新（`refresh`）は読みこみ中なら何もしない。`selectYear`・`selectClass` は、読みこみ中なら最後の 1 つを覚え、今の読みこみが終わったら行う（古い読みこみの結果は画面に出さない）。クラスの切り替え中の `selectUnit` は覚えておき、読みこみが終わったら、その単元を選ぶ（`initialUnit` で上書きしない）。`shell.js` は、読みこみ中も 年度・クラス の `<select>` を押せるままにする（「読みこみ中…」は出す）。
8. **M2**: ログアウト・先生でない を見つけたら、先に `analysis`・`classData` を消して画面を切り替え、そのあと `clearLocal()`。失敗したら `state.notices` に `この端末に取り置いた記録を消せませんでした。ブラウザの設定から、このサイトのデータを消してください。` を入れ、`login.js` がそれを出す。
9. **M3**: `main.js` の描き直しで、フォーカスを戻す。押せる要素に `data-focus-key`（例: `cell:<sid>:<conceptKey>`、`student:<sid>`、`concept:<key>`、`support-reasons`、`dialog-close`）を付け、描き直しの前に `document.activeElement` の鍵を覚え、描いたあと同じ鍵の要素に `focus({ preventScroll: true })`。小窓の「閉じる」は作り直さない。
10. **M4**: 生徒も項目もあるが `overview.rate === null` のとき、集計の上に `この単元には、まだ解答のデータがありません。` を出す（ヒートマップは出したまま）。
11. **M5**: 教材の無い単元でも、「今、確かめること」のうち単元によらないもの（マップに無い項目・結べない単元・読めなかった記録・理科クエストを使っていません）は出す。
12. **L2**: `lineChart` の `color` は、`charts.js` の中で決めた名前（例 `'main'`・`'sub'`・段階の id）だけを受け、CSS の class に直す。知らない名前は `'main'`。
13. **M6**: レビューの表のテストを足す。画面のテストは、作業 5 で使った簡易 DOM のやり方をテストに入れられるなら入れる（`tests/helpers/` に小さい DOM を置いてよい。外のパッケージは使わない）。入れられないものは、報告に「ブラウザで確かめること」として書く。

## 第 3 部: ダミーデータ
14. `tools/dummy/make-demo.mjs`: 今のダミーには `retry`（やり直し）の解答が無く、「平均正答率」と「1 回目の正答率」が同じになる。不正解のあとに、同じ項目の別の問題（`retryPool` の問題。id が `-r` を含むもの）への `phase: 'retry'` の解答を、決まった割合で足す。`check`・`review` の解答も少し足す。作り直して `js/demo/demo-data.js` を更新し、`tests/demo.test.js` の「必ず入れる場合」がすべて通ることを確かめる。400000 バイト以下。

## 守ること
- 作業 6 で変わった `js/views/home.js`・`js/view-logic.js`・`js/analysis.js` の今の中身を先に読み、その上に直す（`rikaStatus`・`evidenceLines` を使う形を残す）。
- `jugyolog:auth` は読むだけ。数値は `js/config.js`。`innerHTML` を使わない。
- 完了の条件: `npm test` がすべて成功。

## 第 4 部: 作業 6 の残り
15. `js/config.js` に `view: { answerPageSize: 30, foldLength: 120 }` を足し、`js/views/student.js` の `CONFIG.view?.…` の `?.` を外して必ず読む形にする（`tests/config.test.js` に足す）。
