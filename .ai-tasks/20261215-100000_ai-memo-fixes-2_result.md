## 実装完了

レビューの H2・H4・M4 に対応しました。版2の準備メモでは、文中の生徒の呼び名を `⟦N⟧` で保存し、画面・コピー・質問でそれぞれ適切に変換します。

### 変更ファイル（10件）

- `js/ai-logic.js`
- `js/repo.js`
- `js/view-logic.js`
- `js/views/ai-box.js`
- `worker/ai-worker.js`
- `tests/ai-logic.test.js`
- `tests/ai-view.test.js`
- `tests/ai-worker.test.js`
- `tests/repo.test.js`
- `docs/superpowers/specs/2026-12-15-ai-memo-design.md`

### テスト結果

- 実装前に関連テスト11件の失敗を確認
- `npm test` 全26ファイル成功
- 個別テスト集計 **393件成功、失敗0件**
- `git diff --check` 成功

履歴の既存テスト「保存した質問と回答の番号は目や英数字の前でも履歴に残さない」は、空白で区切った全角の「１ ０ ３」を「（番）」に伏せる期待値へ変更しました。

### 指示書との差異・心配な点

- 指示書との差異はありません。
- 指示どおり、しるし導入前の版2にある通常の「N番」はコピー時に置き換えません。
- 実ブラウザと本物のAIでの確認は未実施です。
- Gitの状態を変更する操作は行っていません。