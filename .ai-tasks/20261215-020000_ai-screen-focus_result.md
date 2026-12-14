## 実装結果

AI の画面を「質問する」と「復習問題」中心に変更しました。

- 採用・却下・メモの操作を削除しました。
- 質問を先頭に配置し、過去の質問は最新3件を表示します。
- クラスは復習問題、生徒は個別の課題を先頭にしました。
- Worker の指示文と練習モードの見本を、振り返り重視に変更しました。

## テスト結果

**367件すべて成功、失敗0件。** 実装前のテスト失敗も確認済みです。`git diff --check` も成功しました。

## 変更ファイル（15件）

- 画面・保存・設定：`js/views/ai.js`、`js/views/ai-box.js`、`js/repo.js`、`js/config.js`、`css/app.css`
- AI：`worker/ai-worker.js`、`js/demo/demo-ai.js`
- テスト：`tests/ai-view.test.js`、`tests/ai-worker.test.js`、`tests/demo.test.js`、`tests/repo.test.js`
- 文書：`README.md`、`docs/setup/ai.md`、`docs/setup/rules.md`、第2弾設計書

## 指示書との差異・注意点

- `demo-source.js` は保存処理を `repo.js` と共有しているため、変更不要でした。
- `noteMax` は Worker の `LIMITS` にもあるため、上限維持の指定に従って残しました。
- 送信データ、schema、`cleanResult`、Firebase の規則は変更していません。
- ブラウザと本物の AI での動作は未確認です。**新しい指示文を反映するには、Cloudflare Worker の貼り直しが必要です。**

Git の状態を変える操作は行っていません。