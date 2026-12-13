## 実装結果

指示書の第1〜4部を実装しました。追加テストの失敗を確認してから修正しています。

- IndexedDBの世代管理、旧uidの保存防止、無効な取り置きの判定
- 権限拒否時の分析非表示、連続選択の保持、消去失敗の通知
- フォーカス復帰、データ不足の案内、グラフの色指定制限
- ダミーデータへのやり直し・確認・復習の追加
- `CONFIG.view` の追加と生徒詳細画面への適用

## 変更ファイル（20件）

- `js/` — `cache.js`、`repo.js`、`config.js`、`store.js`、`main.js`
- `js/views/` — `shell.js`、`home.js`、`login.js`、`student.js`
- `js/lib/charts.js`、`js/demo/demo-data.js`
- `tools/dummy/make-demo.mjs`
- `tests/` — cache・repo・store・charts・demo・config・home-view のテスト、`helpers/dom.js`

## テスト結果

| 確認項目 | 結果 |
|---|---|
| `npm test` | 全16ファイル成功 |
| 個別テスト集計 | **159件成功、失敗0件** |
| ダミーデータ容量 | 307,199バイト |
| `git diff --check` | 問題なし |

## 指示書との差・心配な点

- `student.js` は変更一覧にはありませんが、第4部の明示指示に従って変更しました。
- 現行の単元表は全単元に教材があるため、教材ゼロのテストには未登録の単元IDを使用しました。
- **ブラウザで確かめること** — 実際の別タブ間のIndexedDB操作、Escキーによる小窓の終了、1280px・768pxでの表示とフォーカス復帰。今回は模擬IndexedDBと簡易DOMで検証しています。

パッケージ追加、Firebaseへの接続、Gitの状態を変更する操作は行っていません。