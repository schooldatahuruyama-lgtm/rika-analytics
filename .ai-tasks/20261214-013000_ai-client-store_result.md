## 実装報告 — 第2弾 Task 3

AI の呼び出し、結果・判断・質問の保存、練習モードの見本、Firebase 規則を実装しました。

### 変更ファイル

- **新規4件** — `js/ai-config.js`、`js/ai-client.js`、`js/demo/demo-ai.js`、`tests/ai-client.test.js`
- **変更8件** — `js/repo.js`、`js/demo/demo-source.js`、`js/main.js`、`docs/setup/rules.md`、`tests/{repo,demo,static,map-logic}.test.js`

### テスト結果

- 実装前に対象5ファイルの失敗を確認しました。
- `npm test` は **24ファイルすべて成功**。個別集計でも **295件成功、失敗0件** です。
- `git diff --check` も成功しました。

### 指示書との差・心配な点

- `CONFIG.ai` に該当する設定がなく、設定ファイルは変更対象外のため、モデル名の100字制限は正規表現で確認しています。練習モードの0.3秒待機は未実装です。
- Worker の住所は指定どおり空です。**本物のAIとFirebaseへの保存は未確認**です。
- Git の状態を変える操作、パッケージの追加は行っていません。