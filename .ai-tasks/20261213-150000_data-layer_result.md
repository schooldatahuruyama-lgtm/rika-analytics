## Task 4 実装報告

指定された12ファイルを新規作成しました。

### 変更ファイル

- 認証・通信・取り置き・データ取得  
  `js/auth.js`、`js/net.js`、`js/cache.js`、`js/repo.js`
- 練習モード  
  `js/demo/demo-source.js`、`js/demo/demo-data.js`
- ダミー生成  
  `tools/dummy/make-demo.mjs`、`tools/dummy/README.md`
- テスト  
  `tests/auth.test.js`、`tests/net.test.js`、`tests/repo.test.js`、`tests/demo.test.js`

### テスト結果

**全103件成功・失敗0件（新規15件）**

- 実装前にテストの失敗を確認済み。
- `npm test` は全10ファイル成功。
- 練習データは246,312バイト。再生成時の内容一致も確認済み。
- `analyze()` で指定された全ケースを確認済み。

### 指示書との差異・心配な点

- `js/config.js` は変更対象外のため、認証期限の1分前の判定とダミー生成固有の数値は各実装ファイルに記載しました。
- 日付の移動は日本時間を基準にしました。
- 実際のFirebaseとブラウザのIndexedDBでは未確認です。テストには偽物を使用しました。

Gitの状態を変更する操作、パッケージの追加、指定外ファイルの編集は行っていません。