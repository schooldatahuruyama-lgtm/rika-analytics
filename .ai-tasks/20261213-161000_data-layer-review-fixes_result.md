## 実装結果

レビュー指摘10件（High 2・Medium 6・Low 2）に対応しました。

### 変更ファイル（12件）

- 本体：`js/repo.js`、`js/cache.js`、`js/auth.js`、`js/config.js`、`js/demo/demo-source.js`
- 生成ツール：`tools/dummy/make-demo.mjs`
- テスト：`tests/repo.test.js`、`tests/cache.test.js`（新規）、`tests/auth.test.js`、`tests/net.test.js`、`tests/demo.test.js`、`tests/config.test.js`

### テスト結果

- `npm test`：全14ファイル成功
- 個別テスト：**134件成功、失敗0件**
- 練習データ：収録版と完全一致、246,312バイト
- `git diff --check`：問題なし

### 指示書との差異・心配な点

- 指示範囲外の変更はありません。
- `uidErrors` の追加後も既存画面は動作します。ただし、生徒情報の取得に失敗した生徒も、ホームでは「理科クエストを使っていません」に含まれます。指定どおり画面側は変更していません。
- IndexedDB は模擬環境で検証しました。実ブラウザーと Firebase での動作確認は未実施です。

Git の状態を変更する操作、パッケージの追加は行っていません。