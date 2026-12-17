# 授業ホームと準備メモの実装結果

対象は rika-analytics の 35379b22ccd474e05856329c5535f67fb62f498c です。

## 変更したファイル

- 画面全体を index.html、css/app.css、css/lesson.css、css/logo.svg、css/lens.svg、css/reflection.svg、css/science.svg、js/lib/icons.js、js/views/shell.js で更新。スマホではメニューを下部に配置した。
- js/analysis.js、js/lesson-logic.js、js/router.js、js/views/home.js、js/views/lesson.js、js/views/students.js、js/views/student.js、js/views/growth.js で、授業の振り返り、声かけ候補の理由別の内訳、該当生徒への移動、前週比と定着割合の表示を実装。理解度や候補の判定条件は維持した。
- js/main.js、js/notebook.js、js/views/notebook.js、js/views/ai.js、js/ai-logic.js で、疑問の下での問いの編集、手動コピー、保存、前回の実施状況と次の方針の記録、送信確認つきの AI 相談を実装。既存の AI 案と履歴を残した。
- js/demo/demo-ai.js、js/demo/demo-source.js、js/demo/demo-data.js、tools/dummy/make-demo.mjs に架空の授業の疑問、発問例と前回の活動例を反映した。
- tests/notebook.test.js、tests/ai-worker.test.js に回帰テストを追加。tests/home-view.test.js、tests/lesson-workflow.test.js の画面の文言と遷移の期待値を更新。README.md に利用方法と保存範囲を記載した。

## 確認

- npm test は 455 件すべて成功。既存の Worker の検証には通信を差し替えたテストを使用した。
- Chromium の練習モードで 320〜1366 px の 25 通りの画面幅で、授業ホーム・生徒別分析・成長と定着・準備メモ・マップ等のはみ出しを確認した。
- 1440、390、320 px で、候補の絞り込み、個人の振り返り、AI 相談の取消と練習例の採用、保存、実施状況の記入、別授業・再読み込み後の復元、端末データの消去を確認した。問いだけのコピーと原文への移動も確認した。
- git diff --check は問題なし。授業ログの実データと実際の AI への通信、実機・読み上げの確認は行っていない。

## 指示書との差と注意点

実装範囲の変更なし。先生による問いと実施記録は授業ごとにこのタブ内で保持する。保存が禁止された端末では再読み込みまで保持する。生徒 ID や原文を自動で保存しないため、元の疑問へのリンクはページを再読み込みすると消える。下書きと手書きの記録は他端末と共有されない。サーバー側の規則や権限には変更なし。本番公開は行っていない。
