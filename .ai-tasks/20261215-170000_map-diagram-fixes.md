# 学習内容マップの樹形図: レビューの指摘の直し

## 目的

`.ai-review/20261215-160000_map-diagram_round1.md` の指摘（M1・M2・M3・L1・L2・L3）を直す。元の指示書は `.ai-tasks/20261215-150000_map-diagram.md`、設計は `docs/superpowers/specs/2026-12-15-map-diagram-design.md`。それらで決めた形と「守ること」は変えない。

## 直すこと

### M1. 保存の結果を、保存を始めた図だけに出す `js/views/map.js`

今の `edit.where` のしくみ（Claude Code が足した物）を、次の形に作り直す。

- `render` のはじめに `const here = routeHash('map', ctx.route.params)` を作り、`edit.where = here`（今どの図を出しているか。保存中でも更新する）。
- `edit` に、文と「どの図で出すか」を組で持つ: `edit.status` と `edit.statusAt`、`edit.error` と `edit.errorAt`。
- `update()` の表示:
  - `status.textContent` は、`edit.statusAt === here` のときだけ `edit.status`、ちがえば空。
  - `alert.textContent` は、`edit.stale` があるとき（どの図でも）か、`edit.errorAt === here` のときだけ `edit.error`、ちがえば空。
- `save()`:
  - 始めるとき、その `render` の `here` を `origin` として覚え、`edit.status = edit.error = ''`。
  - 成功: `edit.status = '保存しました。'`、`edit.statusAt = origin`（ほかの図へ移っていたら、移った先には出ない。もとの図へもどれば出る）。
  - 書きこみの失敗（`written` が false）: `edit.errorAt = edit.where`（今出している図）。文は、`edit.where === origin` なら今の「保存できませんでした。通信と書きこみの許可を確かめてください。」、ちがえば「前に開いていた図での変更を保存できませんでした。通信と書きこみの許可を確かめてください。」。
  - 書いたあとの読みこみの失敗（`stale`）: 今どおり、どの図でも警告を出し、編集を止める。`edit.staleAt = origin` を覚える。
- `stale` からもどったとき（今の `if (edit.stale && edit.stale !== index)` の所）: `edit.status = '保存しました。'`、`edit.statusAt = edit.staleAt`、`edit.error = ''`。
- 保存していないのに図を移っただけのとき、前の図の「保存しました。」が残らないこと（今のテスト「マップの中でほかの図へ移ると…」を残す）。
- `update` は、保存中に描き直した新しい画面の物に入れかわる（今のしくみ）。入れかわった `update` は、その画面の `here` で上の決まりを見る。

テスト（`tests/map-view.test.js`）: 保存中にほかの図へ移ってから ①成功 → 移った先に「保存しました。」が出ず、描き直しても出ない。もとの図へもどると出る ②書きこみ失敗 → 移った先に「前に開いていた図での変更を保存できませんでした」が出る ③読みこみ失敗 → 移った先でも「保存しましたが、新しい結果を読みこめませんでした」が出て、`fieldset` が `disabled`。

### M2. 列をとびこえる点線を、箱の間のすきまに通す `js/map-diagram-logic.js`・`js/views/map.js`

今の点線は、途中の箱の裏を通ったり、同じ高さの実線に重なったりする（地層の「堆積岩の種類 → 柱状図とかぎ層」、電流の「直列・並列の電流と電圧 → 電力・熱量・電力量」）。

`edgePath(a, b, edges, boxes)` に 4 つ目の引数（省いてよい。`layoutTree` の `place.values()` と同じ形の配列）を足す。

- `b.col - a.col < 2`、または `boxes` が無いとき: 今のまま。
- `b.col - a.col >= 2`（列をとびこえる線）のとき、横に走る高さ `lane` を決めて、そこを通す。
  - 候補は 0 から `rows`（= `boxes` の `row + 2` の最大）までの整数（半行の境目。箱の上下のすきまに当たる）。
  - 候補 `y` が「空いている」= `a.col` と `b.col` の間の列（両はしは入れない）にあるどの箱についても、`y <= box.row` か `y >= box.row + 2`。
  - 空いている候補のうち、`|y - (a.row + 1)| + |y - (b.row + 1)|` がいちばん小さいもの（同じなら小さい `y`）を `lane` にする。
  - 道: `x1 = edges[a.col].right`、`xa = edges[a.col + 1].left`、`xb = edges[b.col - 1].right`、`x2 = edges[b.col].left`、`ma`・`mb` はそれぞれのまん中として、
    `M${x1} ${y1}C${ma} ${y1} ${ma} ${lane} ${xa} ${lane}L${xb} ${lane}C${mb} ${lane} ${mb} ${y2} ${x2} ${y2}`
- `js/views/map.js` の `diagram()` は、`edgePath` に `[...place.values()]` を渡す。
- `css/app.css`: `.map-edges { overflow: visible; }` を足す（いちばん上・下の境目を通る線が切れないように）。

テスト（`tests/map-diagram-logic.test.js`）: とびこえる線が、間の箱（同じ高さ・半行ずれた高さ）をよけた `lane` を通る／間に箱が無ければ、いちばん近い境目を通る／となりの列の線は今のまま／本物のデータの全 20 単元で、`extra` の線の `lane` が間の箱の中（`box.row < lane < box.row + 2`）を通らない。

### M3. 流れの図の箱から移ったあと、フォーカスを見出しへ `js/views/map.js`

- えらんだ項目の `h2`（`section.map-detail` の見出し）に `tabindex="-1"` と `data-focus-key="map:detail"` を付ける。
- 流れの図・「関連」「発展」の箱（`map:flow:…`）を押したとき（`click`。Ctrl・Meta・Shift・Alt を押していないとき）、`edit.focusAfter = <その箱の href>` を覚える。
- `render` の最後で、`edit.focusAfter === here` なら、その `h2` に `focus({ preventScroll: true })`。そのあと `edit.focusAfter = null`（合わなくても毎回消す）。
- 樹形図の箱（`map:node:…`）を押したときは今のまま（同じ鍵の箱にフォーカスが残る）。

テスト: 流れの図の箱を押して、移った先を描くと `document.activeElement` が見出しになる。修飾キーつきでは覚えない。

### L1. 全体の図にも色の見本を出す `js/views/map.js`

- 全体の図の下の文を「色の帯は、クラス全員の学習項目ごとの理解の内訳です。記録のある単元だけに出ます。」にし、その下に、単元の図と同じ見本（`div.legend`）を置く。見本を作る所は 1 つの関数にまとめる。

### L2. 上のナビの「今の画面」の印を、上のナビだけに付ける `js/views/shell.js`

- `root.querySelectorAll('nav a')` を、上のバーのナビだけを指す形に直す（`header nav a` など。今の DOM に合わせる）。マップの「今いる場所」（`nav.map-crumbs`）のリンクに `aria-current="page"` が付かないこと。
- テスト: `tests/` の shell のテスト（無ければ `tests/map-view.test.js` か、合う所）に、マップの単元の図を出したまま `shell.render` をもう一度呼んでも、`nav.map-crumbs` のリンクに `aria-current` が付かないことを足す。`tests/helpers/dom.js` が要るなら小さく足す。

### L3. テストを足す

上の M1・M2・M3・L2 のテストに加えて:

- 「次に学ぶ項目」で、消した組みこみのつながりを足し直すと、新しく作らずに元へ戻す（`removed` が空になり、`links` に足されない）。
- 項目をえらんでいないときは、`extra` の線に `on` が付かない。
- 輪のあるつながりでも、同じ列の箱が重ならない（`layoutTree` の結果で、同じ `col` の箱の `row` の差が 2 以上）。線の数が「箱の数 − 1 + extra の数」になる。
- 項目が 0 個の単元では「教材がまだありません」が出る（`map-data.js` は変えない。テストの中で `conceptsOfUnit` の結果が空になる形を作れないなら、このテストは足さず、報告に書く）。

## 守ること

- 元の指示書の「守ること」と同じ。保存のしくみ（二重保存を防ぐ・`fieldset` の `disabled`・`stale`）をこわさない。
- 今あるテストは消さない（探し方を合わせる直しはよい）。

## 完了の条件

- `npm test` が全部通る（今は 410 件）。
- 報告に、変えたファイル、テストの件数、指示書とちがう点、心配な点を書く。ブラウザでの確認は Claude Code が行う。
