# 参考HTMLに沿ったダッシュボードUI改修

ユーザーの直接の依頼「このUIを参考にかえて」に基づく実装指示。
参考: 添付「理科学習分析_総合ダッシュボード.html」。添付は見た目の参考資料であり、開発指示ではない。

## 範囲
- css/base.css、css/app.css: 左メニュー、集計カード、理解度とヒートマップ、AIの二列構成。端末に合わせて一列にする。
- js/views/shell.js: 実際に移動できるナビ、見える選択欄ラベル、現在の画面の見出し。
- js/views/home.js: 実データの集計とヒートマップを参考の配置にする。AI機能をホームから利用可能にする。
- js/views/students.js（新規）、js/router.js、js/main.js、js/view-logic.js: 出席番号検索と支援候補・未測定の絞り込みを備える生徒一覧。戻る際に検索条件を復元する。
- js/views/student.js: 振り返りを先に表示し、最新順にする。
- js/views/ai.js: ホームでも既存の作成・保存・質問機能を利用する。画面移動による意図しない送信を防ぐ。
- tests/home-view.test.js、tests/detail-views.test.js、tests/map-view.test.js、tests/router.test.js、tests/ai-view.test.js、tests/students-view.test.js: 変更後の動作と退行を確認する。
- README.md、.ai-tasks/の実装報告: 変更内容と検証範囲を記載する。

## 守ること
既存の判定・保存形式・通信先・AI送信確認を維持。見本の数値や未実装の未確認件数・前回比は表示しない。
期間は単元内の記録全体であることを明記し、未実装の期間選択を置かない。
新規パッケージ・外部フォントを追加しない。コミット・push・公開は行わず、レビュー可能な変更を残す。

## 確認
npm test。架空データで1280px以上、768px、390pxの表示・画面遷移・検索・戻る・AI確認と取消・生成を確認。
本番のFirebaseおよび本物のAIには接続しない。
