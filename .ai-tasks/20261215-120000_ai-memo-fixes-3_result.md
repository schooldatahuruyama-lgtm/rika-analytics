## 実装完了

版2の準備メモから、しるしによる番号の保存・復元処理を削除しました。文中の呼び名は「ある生徒」、本人の行では「この生徒」に置き換えます。

### 変更ファイル（12件）

- `js/ai-logic.js`
- `js/view-logic.js`
- `js/views/ai-box.js`
- `js/repo.js`
- `js/demo/demo-ai.js`
- `worker/ai-worker.js`
- `tests/` 内の関連テスト5件
- `docs/superpowers/specs/2026-12-15-ai-memo-design.md`

### テスト結果

- 実装前に12件の失敗を確認
- `npm test` 全26ファイル成功
- 個別集計 **392件成功、失敗0件**
- `git diff --check` 成功

### 指示書と違う点

ありません。

### 心配な点

- 旧形式のしるしが保存済みの文にある場合は、指示どおり普通の文字として残ります。
- 実ブラウザと本物のAIでは未確認です。Workerの変更は再配置後に反映されます。

Gitの状態を変える操作は行っていません。