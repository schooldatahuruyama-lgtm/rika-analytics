## 実装完了

学習内容マップを樹形図に変更しました。全体図・単元図・項目の詳細を行き来でき、前提の道すじの強調表示や「次に学ぶ項目」の追加・削除に対応しています。既存の保存処理は維持しました。

## 変更ファイル（17件）

- **新規** — `js/map-diagram-logic.js`、`tests/map-diagram-logic.test.js`
- **画面・処理** — `js/views/map.js`、`js/map-logic.js`、`js/router.js`、`js/config.js`、`js/lib/dom.js`、`js/main.js`、`js/trail.js`、`css/app.css`
- **テスト** — `tests/` 内の `config.test.js`、`map-logic.test.js`、`map-view.test.js`、`router.test.js`、`trail.test.js`
- **文書** — `README.md`、`docs/superpowers/specs/2026-12-13-rika-analytics-stage1-design.md`

## テスト結果

**408件すべて成功（15件増加）**

- 実装前にテストの失敗を確認済み。
- `npm test` は全27ファイル成功。個別実行でも408件成功。
- 実データの全20単元、130項目、単元内の前提105本に抜けがないことを確認。
- `git diff --check` 成功。

## 指示書との差異・心配な点

- CSSにリンクの最低高さ44px、スマホでの箱の左寄せ、削除行の配置を追加しました。
- ブラウザ確認は指示どおり未実施です。390px幅での表示、線と箱の位置、スクロールの維持はClaude Codeによる確認が残っています。
- Gitの状態を変える操作やパッケージの追加は行っていません。