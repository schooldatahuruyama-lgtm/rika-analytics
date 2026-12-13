# 修正の指示書: analyze() のレビュー指摘（.ai-review/20261213-071223_round2.md）

## 目的
作業 3（`js/analysis.js`）のレビューで残った指摘を直す。

## 変更するファイル
- `js/analysis.js`、`js/score-logic.js`、`tests/analysis.test.js`、`tests/score-logic.test.js`

## 変更内容
1. **H1**: `studentDetail` の名簿の判定を `Object.hasOwn` にする（`members` と `uids` の両方。`uids[sid] == null` も空）。同じ理由で、`js/analysis.js` の中で `sid` や鍵で引く所（`members`・`uids`・`logs`・`records[lessonId]` など）に、`in` や継承した性質を拾う読み方が無いかを見て、あれば `Object.hasOwn` で確かめてから読む。テスト: 名簿に無いが `uids` と `logs` に残っている生徒（例 `zz`）で空、`sid === 'constructor'` で空。
2. **M1**: `no-such-unit` のテストに、`problems` が `{}`、各生徒の `cells[sid]` が `{}`、`trace[sid]` が `{}`（または無い。実装に合わせて 1 つに決めて確かめる）、`unitScores[sid]` が `{ score: null, measured: 0, total: 0 }` を足す。
3. **L1**: 3 人中 2 人が（`retry` でなく）正解する問題を作り、`problems[key]` のその問題の `rate === 67` を確かめるテストを足す。
4. **範囲外の指摘**: `problemDifficulty(oppsBySid, config, now)` に 3 つ目の引数 `now` を足し（省略したら全部使う）、`at > now` の出題を使わない。`analyze` は `now` を渡す（週ごとの計算でも、難易度は `analyze` の `now` で 1 回だけ計算したものを使う。これは変えない）。テスト: 未来の解答が `n`・`rate` に入らない。
5. `tests/score-logic.test.js` に境目のテストを足す: ちょうど 7 日後の正解で `retained: true`、7 日に 1 ミリ秒足りないと false／6 人中 3 人正解（0.5）で `hard: false`／重みを通した 69 点が `partial`、70 点が `understood`（値は自分で計算して作る）。

## 守ること
- ほかのファイルは変えない。数値は `config` から読む。
- 完了の条件: `npm test` がすべて成功。
