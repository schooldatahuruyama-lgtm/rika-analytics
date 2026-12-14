# 理科学習分析 第1弾 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 理科クエストと授業ログのデータを読み、先生だけが見る分析画面（ホーム・生徒・学習項目・マップ・成長）を、AI なしで作る。

**Architecture:** ビルドなしの静的サイト。データは「データ源」（本番 = Firebase REST、練習 = 組みこみのダミー）から同じ形で受け取り、DOM を使わない計算（`analyze()`）が画面用の 1 つの結果を作り、画面はそれを描くだけ。点は保存せず毎回計算する。

**Tech Stack:** HTML / CSS / JavaScript（ES modules）、Node 22 の `node --test`、Firebase Realtime Database の REST、IndexedDB。外のパッケージは使わない。

**Spec:** `docs/superpowers/specs/2026-12-13-rika-analytics-stage1-design.md`（実装者は必ず読む。数値と文はそこが正）

## Global Constraints

- 外のパッケージ・CDN・外の書体・解析の道具を入れない。通信先は `jyugyolog-default-rtdb.firebaseio.com` と `securetoken.googleapis.com` だけ。
- 氏名を保存・表示しない。画面に出すのは クラス名・出席番号（「N番」）。名簿に無い生徒は「名簿外」。
- 未測定と未理解を必ず分ける。未測定は灰色のしま＋「・」。色だけで伝えない（ますに 1 文字）。
- 数値（重み・境目・日数・間隔）はすべて `js/config.js`。ほかのファイルに直接書かない。
- localStorage の `jugyolog:auth` は読むだけ。書かない・消さない。
- 計算のファイルは DOM・通信・`Date.now()` を使わない（`now` は引数）。
- 画面の文は、やさしい日本語（授業ログと同じ調子）。原因を言い切らない。
- コード・テスト・ダミーデータに本物の生徒のデータを入れない。
- コメントは日本語で、既存アプリと同じくらいの量。`git commit` は Claude Code 本体だけが行う（実装者はしない）。
- `npm test` = `node --test "tests/*.test.js"` がすべて成功すること。

## Review Focus

1. **壊れた・想定外の記録**: かたまりが JSON でない／`h` が配列でない／`at` が日付でない／`conceptId` が無い → その分だけ飛ばして件数を数え、ほかの生徒の計算は続く（Task 2 のテスト）。
2. **空のクラス・空の単元**: 生徒 0 人、解答 0 件、教材の無い単元（項目 0 個）→ 0 で割らず、「データがありません」を出す（Task 3 のテスト、Task 5 の画面）。
3. **通信の失敗の途中**: クラスの読みこみの途中で 401／通信切れ → 取り置きで出せる分を出し、何が読めなかったかを帯に出す。だまって空にしない（Task 4 のテスト）。
4. **uid が無い・変わった生徒**: `students/<sid>.uid` が無い → 「理科クエストを使っていません」の未測定。別の uid の取り置きを混ぜない（Task 4 のテスト）。
5. **規則が未反映**: `analytics` が 401／permission denied → 読む機能は動き、マップの「直す」は理由つきで使えない（Task 4 のテスト、Task 7 の画面）。

---

## File Structure

| ファイル | 役目 |
|---|---|
| `index.html`・`css/base.css`・`css/app.css` | 枠と見た目 |
| `js/config.js` | 数値・段階の表 |
| `js/firebase-config.js` | `databaseURL`・`apiKey`（公開してよい値） |
| `js/map-data.js`・`js/problem-data.js` | 道具が作る表（単元・項目／問題）。手で直さない |
| `js/map-links.js` | 組みこみのつながり（道具が作る `basic` 由来＋手書きの案） |
| `js/map-logic.js` | つながりの重ね合わせ、さかのぼり、単元の対応 |
| `js/log-logic.js` | かたまりの読み取り、出題への変換 |
| `js/score-logic.js` | 難易度、項目の点と段階、単元の点、移り変わり |
| `js/analysis.js` | `analyze()`: 画面用の結果を 1 つ作る |
| `js/auth.js`・`js/net.js`・`js/cache.js`・`js/repo.js` | ログイン、REST、取り置き、読み書き |
| `js/demo/demo-data.js`・`js/demo/demo-source.js` | 練習モード（道具が作るダミー） |
| `js/store.js` | 画面の状態、読みこみ、60 秒ごとの更新 |
| `js/router.js`・`js/main.js` | 住所と起動 |
| `js/lib/dom.js`・`js/lib/charts.js` | 要素を作る小道具、SVG のグラフ |
| `js/views/shell.js`・`login.js`・`home.js`・`student.js`・`concept.js`・`growth.js`・`map.js` | 画面 |
| `tools/build-map.mjs`・`tools/dummy/make-demo.mjs`・`tools/pages-branch.mjs`・`tools/pages-branch.ps1` | 道具 |
| `docs/setup/rules.md`・`README.md`・`CLAUDE.md`・`AGENTS.md` | 手順と決まり |

共通の言葉:

- **項目の鍵** `conceptKey` = `<単元 id>/<conceptId>`（例 `light/reflect-law`）。マップに無い `conceptId` は `unknown/<conceptId>`。
- **段階の id**: `applied` 応用／`retained` 定着／`understood` 理解／`partial` 部分理解／`none` 未理解／`unmeasured` 未測定。
- **出題** `Opp` = `{ at: number(ms), conceptKey, problemId, phase, retry: boolean, value: 1 | 0.5 | 0 }`。
- **クラスのデータ** `ClassData` =
  ```
  { classId, loadedAt: number,
    members: { <sid>: number },                    // 出席番号
    uids: { <sid>: string | null },
    lessons: { <lessonId>: { date: 'YYYY-MM-DD', title, unitId } },
    records: { <lessonId>: { <sid>: { memo?, learned?, question?, level?, updatedAt? } } },
    logs: { <sid>: { entries: object[], bad: number } },   // entries は履歴の h をそのまま
    problems: string[] }                           // 読めなかった所の説明（画面の帯に出す文）
  ```
- **入口のデータ** `IndexData` = `{ classes: { <id>: { year, name } }, units: { <unitId>: { year, name, order } }, classUnit: { <classId>: string }, cloudMap: { links: {}, removed: {}, unitOf: {} }, mapWritable: boolean }`。

---

### Task 1: 土台・設定・学習内容マップ

**Files:**
- Create: `package.json`, `.gitignore`, `js/config.js`, `js/firebase-config.js`, `tools/build-map.mjs`, `js/map-data.js`, `js/problem-data.js`, `js/map-links.js`, `js/map-logic.js`
- Test: `tests/config.test.js`, `tests/map-data.test.js`, `tests/map-logic.test.js`

**Interfaces:**
- Produces:
  - `config.js`: `export const CONFIG = { score: { firstTry: 1, retry: 0.5, halfLifeDays: 30, hardWeight: 1.5, hardRateBelow: 0.5, hardMinStudents: 5, minOpps: 3, partialFrom: 40, understoodFrom: 70, retainAfterDays: 7, appliedHardCorrect: 2, unitMinMeasuredRatio: 0.5 }, insight: { gapPoints: 25, supportNoneConcepts: 2, dropPoints: 15, dropDays: 14, lowSelfEvalRun: 2, manyUnmeasuredRatio: 0.5 }, trace: { maxDepth: 3 }, refreshMs: 60000, excludedPhases: ['warmup', 'live'], auth: { key: 'jugyolog:auth', tokenUrl: 'https://securetoken.googleapis.com/v1/token', jugyoUrl: 'https://schooldatahuruyama-lgtm.github.io/jugyo-log/', timeoutMs: 10000 }, cache: { dbName: 'rika-analytics', version: 1 } }` と `export const STAGES = [{ id: 'applied', label: '応用', mark: '応' }, { id: 'retained', label: '定着', mark: '定' }, { id: 'understood', label: '理解', mark: '理' }, { id: 'partial', label: '部分理解', mark: '部' }, { id: 'none', label: '未理解', mark: '未' }, { id: 'unmeasured', label: '未測定', mark: '・' }]`、`export function stageInfo(id)`。
  - `firebase-config.js`: `export const FIREBASE = { databaseURL: 'https://jyugyolog-default-rtdb.firebaseio.com', apiKey: 'AIzaSyCW_I68hG8F41aVs7cm673af9GnV2Hwkp0' }`（授業ログと同じ公開値）。
  - `map-data.js`: `export const UNITS = [{ id, title, grade: 1|2|3, field: '物理'|'化学'|'生物'|'地学', hasContent: boolean }]`（20 件、理科クエストの順）、`export const CONCEPTS = [{ key, unitId, conceptId, title, order }]`、`export function unitById(id)`、`export function conceptByKey(key)`、`export function conceptsOfUnit(unitId)`、`export function keyOfConceptId(conceptId)`（無ければ `'unknown/' + conceptId`）。
  - `problem-data.js`: `export const PROBLEMS = { <problemId>: { c: conceptKey, t: 問題文の先頭 40 文字 } }`（ステージの `problems`・`retryPool`・`warmup`、項目の `checkPool` をすべて）。
  - `map-links.js`: `export const LINKS = [{ id, from, to, kind: 'prereq'|'related'|'advanced' }]`。`from` が前提（先に学ぶ側）、`to` が後で学ぶ側。`id` は `b-<連番>` で、作り直しても変わらないよう `from>to:kind` の順に並べて付ける。
  - `map-logic.js`: `mergeLinks(builtin, cloud) → Link[]`（`cloud.removed[id]` を除き、`cloud.links` を足す。`from`・`to` がマップに無いもの、自分自身へのもの、同じ `from/to/kind` の重なりは除く）、`linksOf(links, key) → { prereq: key[], related: key[], advanced: key[] }`（`related` は両向き。`advanced` は `key` から先）、`traceBack(links, key, maxDepth) → [{ key, depth }]`（前提を幅優先でたどる。同じ項目は 1 回、輪になっていても止まる、近い順）、`rikaUnitOfLesson(lesson, units, unitOf) → 単元 id | null`（`unitOf[lesson.unitId]` が先。無ければ `units[lesson.unitId].name` と `UNITS` の `title` が、前後の空白を除いて同じもの）。

- [ ] **Step 1:** `package.json`（`"type": "module"`, `"private": true`, `"scripts": { "test": "node --test \"tests/*.test.js\"" }`）と `.gitignore`（`node_modules/`, `.pages-*`）を作る。
- [ ] **Step 2:** `tools/build-map.mjs` を書く。`node tools/build-map.mjs <Rika_app のフォルダ>` で、`content/curriculum.js`（`units`）と `content/<単元 id>.js`（`module.exports.unit`。`createRequire` で読む。無い単元は `hasContent: false`）から `js/map-data.js`・`js/problem-data.js` を作り、項目の `basic`（前提の `conceptId`。あれば）を `prereq` のつながりとして標準出力に JSON で出す。`curriculum.js`・`tutor-boards.js`・`readings.js` は単元の教材ではない。同じ入力なら同じ出力（並びを固定）。
- [ ] **Step 3:** 道具を `/tmp/claude-0/s/075129485315/scratchpad/repos/Rika_app` に対して実行し、2 つの表を作る。
- [ ] **Step 4:** 失敗するテストを書く。`tests/map-data.test.js`: `UNITS.length === 20`、`conceptByKey('light/reflect-law').title` が文字、`CONCEPTS` の `key` に重なりが無い、`keyOfConceptId('reflect-law') === 'light/reflect-law'`、`keyOfConceptId('zzz') === 'unknown/zzz'`、`PROBLEMS['reflect-1-p1'].c === 'light/reflect-law'`。`tests/config.test.js`: `STAGES` が 6 件でこの順、`stageInfo('unmeasured').mark === '・'`。`tests/map-logic.test.js`: 重ね合わせ（消した印・足した分・マップに無い鍵・自分自身・重なり）、`traceBack` が輪（a→b→a）で止まり深さ 3 で打ち切る、`rikaUnitOfLesson` の 3 通り（対応あり・名前が同じ・どちらも無し = null）、`LINKS` のすべての `from`・`to` が `CONCEPTS` にあり、`from !== to`、教材のある単元それぞれに、単元をまたぐ `prereq`（`from` が別の単元）が 1 つ以上ある（1 年の最初の単元 `basics` は除く）。
- [ ] **Step 5:** `js/map-links.js` を書く。道具が出した `basic` 由来のつながりに、学習指導要領の順に沿った前提・関連・発展を手で足す（各単元の中の順のつながりと、単元をまたぐもの。例: `electricity` のオームの法則 ← 電流・電圧、`ion` の電池 ← `electricity` の回路と `chemical-change` の化学変化、`motion` ← `force`、`space` ← `light`、`heredity` ← `plants`・`animals`・`body`、`weather` ← `state-change`）。実際の `conceptId` は `js/map-data.js` を見て選ぶ。
- [ ] **Step 6:** `js/map-logic.js` を書き、`npm test` がすべて成功することを見る。

### Task 2: 記録の読み取りと理解度の計算

**Files:**
- Create: `js/log-logic.js`, `js/score-logic.js`
- Test: `tests/log-logic.test.js`, `tests/score-logic.test.js`

**Interfaces:**
- Consumes: `CONFIG`（Task 1 の形。テストでは自分で小さい設定を渡してよい）。`keyOfConceptId` は引数で受け取る（Task 1 のファイルを import しない）。
- Produces:
  - `log-logic.js`: `parseChunk(text) → { entries: object[], bad: number }`（`text` は `'{"h":[...],"x":[...]}'`。JSON でない・`h` が配列でない → `{ entries: [], bad: 1 }`。`h` の中の、もの（object）でない要素は捨てて `bad` に数える）、`mergeEntries(lists: object[][]) → object[]`（`eid` が同じものは 1 つ。`eid` が無いものはそのまま全部残す）、`toOpps(entries, keyOfConceptId, config) → { opps: Opp[], bad: number }`（`phase` が `config.excludedPhases` のものは除く＝ bad に数えない。`at` が日付として読めない・`conceptId` や `problemId` が文字でない・`correct` が真偽でない → 捨てて bad に数える。`retry = phase === 'retry'`。`value` = 不正解 0／`retry` の正解 `config.score.retry`／それ以外の正解 `config.score.firstTry`。`at` の古い順に並べる）。
  - `score-logic.js`:
    - `problemDifficulty(oppsBySid: { <sid>: Opp[] }, config) → { <problemId>: { n, rate, hard } }` — `retry` でない出題だけ。`n` は答えた生徒の数（同じ生徒が何度答えても 1 人、その生徒の最初の解答で数える）。`rate` = 正解した人 ÷ `n`。`hard` = `n >= hardMinStudents && rate < hardRateBelow`。
    - `scoreConcept(opps: Opp[], difficulty, now: number, config) → { score: number | null, stage, evidence: { count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, lastAt: number | null, retained: boolean, hardCount, hardCorrect } }` — `now` より後の出題は使わない。重み = `0.5 ** (日数 / halfLifeDays)` ×（難しい問題なら `hardWeight`）。`score` = `round(Σ(重み×value) / Σ重み × 100)`。`count < minOpps` → `score: null, stage: 'unmeasured'`（根拠は出す）。`retained` = `retry` でない正解のうち、いちばん古い正解の `at` から `retainAfterDays` 日以上あとの、`retry` でない正解がある。段階は設計書 7 章の表（`applied` は `retained` かつ 難しい問題の `retry` でない正解が `appliedHardCorrect` 問以上。問題の数で数え、同じ問題は 1 問）。
    - `scoreUnit(results: { score, stage }[], config) → { score: number | null, measured, total }` — 測定ずみ（`unmeasured` でない）の点の平均を四捨五入。`total === 0` か `measured / total < unitMinMeasuredRatio` → `score: null`。
    - `stageCounts(results) → { applied, retained, understood, partial, none, unmeasured }`。

- [ ] **Step 1:** 失敗するテストを書く。必ず入れる場合:
  - `parseChunk('x')`・`parseChunk('{"h":5}')` → `bad: 1`、`parseChunk('{"h":[{"eid":"a"},3,null]}')` → entries 1 件・bad 2。
  - `toOpps`: `warmup`・`live` は除かれ bad は 0。`at: 'きのう'` は bad。`retry` の正解は 0.5。並びは古い順。
  - `scoreConcept`: 出題 2 回 → `unmeasured`・`score: null`・`evidence.count === 2`。同じ日に `main` 3 問すべて正解 → 100・`understood`（`retained` は false）。3 問すべて不正解 → 0・`none`。正解 1・不正解 1・`retry` の正解 1（同じ日）→ `round((1 + 0 + 0.5) / 3 * 100) === 50`・`partial`。8 日前に正解、今日も `main` で正解、ほか 1 問正解 → `retained`。さらに難しい問題 2 問に `main` で正解 → `applied`。難しい問題に `retry` で正解しただけでは `applied` にならない。60 日前の不正解 1 と今日の正解 2 → 重みで 70 以上（古い不正解の重みは 0.25）。`now` より後の出題は数えない。
  - `problemDifficulty`: 4 人では `hard: false`、5 人中 2 人正解（0.4）で `hard: true`、5 人中 3 人（0.6）で `false`、`retry` の解答は数えない。
  - `scoreUnit`: 4 項目中 1 つだけ測定ずみ → `score: null, measured: 1, total: 4`。`[]` → `{ score: null, measured: 0, total: 0 }`。
- [ ] **Step 2:** `npm test` で失敗を見る。
- [ ] **Step 3:** 2 つのファイルを書く。
- [ ] **Step 4:** `npm test` がすべて成功することを見る。

### Task 3: 画面用の結果を作る `analyze()`

**Files:**
- Create: `js/analysis.js`
- Test: `tests/analysis.test.js`

**Interfaces:**
- Consumes: Task 1 の `map-data.js`・`map-logic.js`・`config.js`、Task 2 の `log-logic.js`・`score-logic.js`。
- Produces: `analyze({ classData: ClassData, index: IndexData, unitId, now, config }) → Analysis`
  ```
  { unitId, unit: { id, title, grade, field, hasContent } | null,
    concepts: [{ key, title }],                       // その単元の項目（順）
    students: [{ sid, number, label: 'N番', usesRika: boolean }],   // 出席番号の順
    cells: { <sid>: { <conceptKey>: ScoreResult } },  // その単元の項目だけ
    all: { <sid>: { <conceptKey>: ScoreResult } },    // 全単元（解答のある項目だけ。さかのぼり用）
    unitScores: { <sid>: { score, measured, total } },
    overview: { rate: number | null, firstTryRate: number | null, measured, total },  // rate は % の整数
    distribution: { <conceptKey>: StageCounts },
    weak: [{ key, title, understoodRate }],           // 測定ずみが 3 人以上の項目を、理解以上の割合の低い順
    problems: { <conceptKey>: [{ problemId, text, n, rate, hard }] },  // rate の低い順。n が 1 以上
    selfEval: { <sid>: { avg: number | null, count, gap: 'over' | 'under' | null, lessons: [{ lessonId, date, title, level, learned, question, memo }] } },
    support: [{ sid, label, reasons: string[] }],
    unmeasuredMany: [{ sid, label, measured, total }],
    trace: { <sid>: { <conceptKey>: [{ key, title, unitTitle, depth, stage }] } },  // その単元の none・partial の項目について
    links: Link[],                                    // 重ね合わせた後
    weeks: [{ end: number, avg: number | null, counts: StageCounts }],
    unmappedLessonUnits: [{ unitId, name }],          // 理科クエストの単元と結べない授業ログの単元
    unknownConcepts: string[],
    badLogs: [{ sid, label, count }] }
  ```
  - `overview.rate` = その単元の全出題（`retry` も入れる）の正解の割合。`firstTryRate` = `retry` を除いた割合。`measured` = 単元の点が出た生徒の数。
  - `selfEval`: その単元に結ばれた授業（`rikaUnitOfLesson`）の `level` の平均を `(avg - 1) / 3 * 100` に直す。`gap` は単元の点と自己評価の両方があるときだけ: 自己評価 − 点 ≥ `gapPoints` → `'over'`（自信が高い）、点 − 自己評価 ≥ `gapPoints` → `'under'`。
  - `support` の理由の文（そのまま使う）: `未理解の項目が N つあります`／`この 2 週間で点が N 下がりました`／`自己評価が 2 回続けて低くなっています`。点の下がりは、単元の点を `now` と `now − dropDays 日` の時点でそれぞれ計算して比べる（どちらも点が出ているときだけ）。自己評価は、日付の新しい順に `lowSelfEvalRun` 回続けて 1 か 2。
  - `unmeasuredMany`: 単元の項目のうち未測定が `manyUnmeasuredRatio` 以上の生徒（`support` には入れない）。
  - `trace` の `stage` が `none`・`partial`・`unmeasured` の前提だけ入れる。
  - `weeks`: 単元の最初の出題の週から `now` の週まで（最大 12 週、新しい方を残す）。週の終わりは日曜 23:59:59（端末の時間帯）。各週の終わりを `now` として全員を計算し直す。
  - `members` に無い `sid` の記録は無視する。`uids[sid]` が null なら `usesRika: false` で全項目 `unmeasured`。
- 付け足し: `export function studentDetail(analysis, classData, sid, keyOfConceptId)` → `{ answers: [{ at, conceptKey, conceptTitle, problemId, text, phase, correct }] }`（新しい順、最大 300 件）。

- [ ] **Step 1:** 失敗するテストを書く。小さい手作りの `ClassData`（生徒 6 人、`light` の項目）で: 空のクラス（`members: {}`）→ 例外なし・`overview.rate === null`・`students: []`。教材の無い単元 id → `concepts: []`・`unit.hasContent === false`。知らない単元 id → `unit: null`。未理解 2 項目の生徒が `support` に入り理由の文が合う。未測定ばかりの生徒は `unmeasuredMany` に入り `support` に入らない。自己評価 4・4（= 100）で単元の点 50 → `gap: 'over'`。自己評価だけある生徒 → `gap: null`。`uids` が null の生徒 → `usesRika: false`。`unknown/…` の項目が `unknownConcepts` に出る。`logs[sid].bad` が `badLogs` に出る。前提が未測定の項目が `trace` に `depth: 1` で出る。`weeks` の長さが 12 以下で `end` が古い順。
- [ ] **Step 2:** `js/analysis.js` を書き、`npm test` がすべて成功することを見る。

### Task 4: データを読む（ログイン・REST・取り置き・練習モード）

**Files:**
- Create: `js/auth.js`, `js/net.js`, `js/cache.js`, `js/repo.js`, `js/demo/demo-source.js`, `js/demo/demo-data.js`, `tools/dummy/make-demo.mjs`, `tools/dummy/README.md`
- Test: `tests/auth.test.js`, `tests/net.test.js`, `tests/repo.test.js`, `tests/demo.test.js`

**Interfaces:**
- Consumes: `CONFIG`・`FIREBASE`（Task 1）、`parseChunk`・`mergeEntries`（Task 2）。
- Produces（どれも通信・保存場所・時刻を引数で受け取り、テストではにせ物を渡す）:
  - `auth.js`: `createAuth({ storage, fetch, config, apiKey, now })` → `{ async token() → string（期限の 60 秒前までは使い回す。`storage.getItem(config.auth.key)` の `{ uid, refreshToken }` から、`POST <tokenUrl>?key=<apiKey>`、本文 `grant_type=refresh_token&refresh_token=…`、返事の `id_token`・`user_id`・`expires_in` を使う）, uid() → string | null, signedIn() → boolean }`。保存が無い・壊れている → `AuthError('signed-out')`。400／401／403 → `AuthError('expired')`。`storage.setItem`・`removeItem` を呼ばない。
  - `net.js`: `createNet({ fetch, auth, databaseURL, timeoutMs })` → `{ get(path, { shallow } = {}), put(path, value), remove(path) }`。`<databaseURL>/<path>.json?auth=<token>`。401／403 → `NetError('denied')`、通信の失敗・時間切れ → `NetError('offline')`、ほか → `NetError('server')`。`path` の各部分は `encodeURIComponent`。
  - `cache.js`: `createCache({ indexedDB, config })` → `{ async getChunks(uid) → { <名前>: text }, async putChunks(uid, chunks), async dropExcept(uids: string[]), async clear() }`。`indexedDB` が無い・開けないときは、何も取り置かない同じ形のものを返す（例外にしない）。
  - `repo.js`: `createRepo({ net, cache, auth, now })` → データ源 `Source`:
    ```
    { demo: false,
      async loadIndex() → IndexData      // teacherList/<uid> が true でなければ SourceError('not-teacher')。analytics/map が denied なら cloudMap は空で mapWritable: false
      async loadClass(classId) → ClassData   // members, students の uid, lessons/<classId>, records/<classId>, 各 uid の rika/log を shallow → 無いかたまりだけ get → cache
      async saveLink(link) → id, async removeLink(id, isBuiltin), async setUnitOf(unitId, rikaUnitId | null),
      async clearLocal() }
    ```
    `loadClass` は、1 人の生徒の記録が読めなくてもほかを続け、`problems` に `N番の理科クエストの記録を読みこめませんでした` を足す。通信切れのときは取り置きのかたまりで `logs` を作り、`problems` に `通信できないため、前に読みこんだ記録を出しています` を足す。名簿・授業そのものが読めないときは `SourceError('offline' | 'denied')` を投げる。読みこみの最後に `cache.dropExcept(今のクラスの uid)` は**しない**（クラスを切り替えるたびに消えるため）。`students/<sid>.uid` が取り置きの鍵。uid ごとに取り置くので、uid が変わった生徒の古い分は混ざらない。
  - `demo/demo-source.js`: `createDemoSource({ now })` → 同じ `Source`（`demo: true`、書きこみは端末のメモリの中だけ、`mapWritable: true`）。
  - `demo/demo-data.js`: `export const DEMO = { index: IndexData, classes: { <classId>: ClassData から logs を「かたまりの文字の配列」にしたもの } , baseDate: '2026-12-11' }`。`createDemoSource` は、日付を「`baseDate` が今日」になるようにずらして返す。
  - `tools/dummy/make-demo.mjs`: 決まった種の乱数で `js/demo/demo-data.js` を作る。架空の 2 クラス（「1年1組」16 人・単元 `light`、「2年1組」14 人・単元 `electricity`）、約 6 週間。生徒 ID は `s99-001` の形（本物と重ならない年度）。`problemId` は `js/problem-data.js` にある本物の id を使う。次の場合を必ず入れる（`tests/demo.test.js` で確かめる）: 6 つの段階すべて、`gap: 'over'` と `'under'`、`support` が 2 人以上、`unmeasuredMany` が 1 人以上、uid の無い生徒 1 人、壊れたかたまり 1 つ、マップに無い `conceptId` 1 つ、理科クエストの単元と名前が合わない授業ログの単元 1 つ、分かったこと・疑問の文（架空の中学生の文。名前を入れない）。

- [ ] **Step 1:** 失敗するテストを書く。`auth`: 保存なし → `signed-out`、400 → `expired`、2 回目の `token()` は通信しない、`setItem`/`removeItem` が呼ばれない。`net`: 住所の形、401 → `denied`、`fetch` が投げる → `offline`。`repo`: 先生でない → `not-teacher`、`analytics/map` が denied → `mapWritable: false` でほかは読める、取り置きにあるかたまりを読み直さない（`get` の回数で確かめる）、1 人が 401 でもほかの生徒は読め `problems` に文が入る、`rika/log` が通信切れ → 取り置きで出し `problems` に文、名簿が通信切れ → `SourceError('offline')`、uid が null の生徒 → `logs` に無い。`demo`: 上の「必ず入れる場合」を `analyze()` に通して確かめる。
- [ ] **Step 2:** 実装し、`node tools/dummy/make-demo.mjs` でダミーを作り、`npm test` がすべて成功することを見る。

### Task 5: 枠・状態・ホーム画面・グラフ

**Files:**
- Create: `index.html`, `css/base.css`, `css/app.css`, `js/main.js`, `js/router.js`, `js/store.js`, `js/lib/dom.js`, `js/lib/charts.js`, `js/views/shell.js`, `js/views/login.js`, `js/views/home.js`, `js/views/student.js`・`concept.js`・`growth.js`・`map.js`（この 4 つは「準備中」とだけ出す仮の画面。Task 6・7 が中身を書く）
- Test: `tests/router.test.js`, `tests/store.test.js`, `tests/charts.test.js`

**Interfaces:**
- Consumes: `Source`（Task 4）、`analyze`（Task 3）、`STAGES`・`CONFIG`。
- Produces:
  - `router.js`: `parseRoute(hash) → { name: 'home' | 'student' | 'concept' | 'map' | 'growth', params }`（`#/student/<sid>`、`#/concept/<単元>/<項目>`、`#/map`、`#/growth`、ほかは `home`。`decodeURIComponent` の失敗は `home`）、`routeHash(name, params) → string`。
  - `store.js`: `createStore({ source, analyze, config, now, setInterval, clearInterval })` → `{ state, subscribe(fn), async start(), async selectYear(y), async selectClass(id), selectUnit(id), async refresh(), stop() }`。`state` = `{ status: 'loading' | 'ready' | 'signed-out' | 'not-teacher' | 'error', error: string | null, index, years: number[], year, classId, unitId, classData, analysis, loadedAt, refreshing: boolean, notices: string[] }`。年度の初めの値はいちばん新しい年度、クラスはその年度の名前順の最初、単元は `index.classUnit[classId]`（無ければ、解答のいちばん多い単元。それも無ければ `UNITS` のそのクラスの学年の最初）。`start()` のあと `config.refreshMs` ごとに `refresh()`。`refresh` が失敗しても前の `analysis` を残し、`notices` に文を入れる。読みこみが重ならない（前の読みこみ中の `refresh` は何もしない）。
  - `lib/dom.js`: `el(tag, attrs, ...children)`（`class`・`dataset`・`on<Event>`・`aria-*`。文字は `textContent` で入れ、`innerHTML` を使わない）、`clear(node)`。
  - `lib/charts.js`（SVG の文字を返さず、`el` で作った要素を返す。計算は別の関数にしてテストする）: `stackedBarParts(counts, order) → [{ id, x, width }]`（0〜100 の割合）、`stackedBar(counts)`、`linePoints(values, width, height) → 'x,y x,y…'`（null は線を切る）、`lineChart(series, labels)`、`stageCell(result, { onClick, title })`（段階の 1 文字＋色。`unmeasured` は class `stage-unmeasured` のしま）。
  - `views/*.js`: どれも `export function render(root, ctx)`。`ctx = { state, store, route, go(name, params), source }`。
  - `shell.js`: 上の帯（アプリ名、年度・クラス・単元の `<select>`、「読み直す」、最後に読みこんだ時刻、ホーム／成長と定着／学習内容マップ へのリンク）、`notices` と `classData.problems` の帯、練習モードの帯（`これは練習モードです。架空のデータを出しています`）。
  - `home.js`: 設計書 5 章の図の順。「今、確かめること」は、要支援の候補／クラスで弱い項目（`weak` の先頭、理解以上の割合）／自己評価と差が大きい生徒／未測定が多い生徒（「データ不足です。未理解ではありません」）／マップに無い項目・結べない単元・読めなかった記録（あるときだけ）。数字（平均正答率・1 回目の正答率・測定ずみ N/M 人）、項目ごとの積み上げ棒、ヒートマップ（`<table>`、生徒の列は `position: sticky`、ますは `stageCell`、押すと根拠の小窓: 出題の数・1 回目の正解・やり直し・最後に答えた日・定着の確認・難しい問題）。項目が無い単元は「この単元は、理科クエストの教材がまだありません」、生徒がいないクラスは「このクラスには生徒がいません」。
  - `login.js`: `signed-out`・`not-teacher`・`error` のときの案内と、授業ログへのリンク（`CONFIG.auth.jugyoUrl`）、「練習モードで見る」（`?demo=1`）。
  - `main.js`: `?demo=1` なら `createDemoSource`、そうでなければ `createRepo`。`hashchange` で描き直す。画面の切り替えで `store` は作り直さない。
- 見た目: 地の色は白に近い灰、文字は濃い灰、段階の色は `--stage-applied: #1b5e9e; --stage-retained: #2e8b57; --stage-understood: #8fbf6a; --stage-partial: #e8b84a; --stage-none: #d2603a; --stage-unmeasured: #d9d9d9`（しまは `repeating-linear-gradient`）。ますの文字は、背景に対して読める色（濃い色の上は白）。書体は端末のもの。幅 768px でも横のはみ出しはヒートマップの中だけ。押せるものは 44px 以上。

- [ ] **Step 1:** `router`・`store`（にせ物の `source` と時計で: 初めの値の選び方、`refresh` の失敗で `analysis` が残る、読みこみが重ならない、`signed-out`／`not-teacher` の状態）・`charts`（割合の合計が 100、全部 0 のとき幅 0、null で線が切れる）の失敗するテストを書く。
- [ ] **Step 2:** 実装し、`npm test` がすべて成功することを見る。
- [ ] **Step 3:** `python3 -m http.server` などで開き、`?demo=1` のホームが出て、ブラウザのエラーが無いことを Playwright で確かめる（1280px と 768px。スクリプトはスクラッチパッドに置く）。

### Task 6: 生徒・学習項目・成長と定着の画面

**Files:**
- Modify: `js/views/student.js`, `js/views/concept.js`, `js/views/growth.js`, `css/app.css`
- Create: `js/view-logic.js`
- Test: `tests/view-logic.test.js`

**Interfaces:**
- Consumes: `Analysis`・`studentDetail`（Task 3）、`ctx`・`charts`・`dom`（Task 5）、`PROBLEMS`・`conceptByKey`・`unitById`。
- Produces: `view-logic.js`（画面の文を作る、DOM を使わない関数）: `evidenceLines(result) → string[]`（`出題 N 回（1 回目 N 回中 N 回正解、やり直し N 回中 N 回正解）`、`最後に答えた日 YYYY/MM/DD`、`定着の確認: あり / まだ`、`難しい問題: N 問中 N 問正解`。未測定なら先頭に `データが足りません（あと N 回の出題が必要です）`）、`traceSentence(item, targetTitle) → string`（`「<targetTitle>」のつまずきは、<単元名>の「<title>」が関係している可能性があります。再確認してみてください。`）、`gapLabel(gap) → '自信が高い（自己評価 > 実際）' | '自信が低い（自己評価 < 実際）' | ''`、`formatDate(ms)`、`studentTimeline(classData, index, sid, unitId, now, config) → [{ end, score }]`（その生徒の単元の点を週ごとに。`analysis.weeks` と同じ週の切り方）。
  - `student.js`: クラス名・出席番号（小さく生徒 ID）、前後の生徒へ、単元の点と自己評価と差、項目ごとの段階・点・根拠（`evidenceLines`）、点の移り変わりの折れ線、さかのぼりの候補（`traceSentence`。候補の項目から、その項目の画面へ）、元のデータ（解答の一覧の表と、授業ごとの 自己評価・分かったこと・疑問・メモ。長い文は折りたたむ）。`usesRika` が false なら「理科クエストを使っていません」。名簿に無い `sid` は「この生徒は、このクラスにいません」。
  - `concept.js`: 項目名と単元、クラスの分布（積み上げ棒と人数）、問題ごとの 1 回目の正答率（難しい順の表。`hard` に印）、段階ごとの生徒（未理解・部分理解を先に。出席番号から生徒の画面へ）、前提・関連・発展の項目と、それぞれのクラスの分布（別の単元の項目は `analysis.all` から数える）。知らない鍵は「この項目は、マップにありません」。
  - `growth.js`: 週ごとのクラスの平均点の折れ線、週ごとの段階の人数の積み上げ棒、定着の確認が済んだ割合（項目ごと: `retained` か `applied` の人 ÷ 測定ずみの人）。週が 1 つも無ければ「まだ記録がありません」。

- [ ] **Step 1:** `tests/view-logic.test.js` の失敗するテストを書く（上の文がそのまま出ること、未測定の「あと N 回」、日付の形）。
- [ ] **Step 2:** 実装し、`npm test` が成功すること、`?demo=1` で 3 つの画面が 1280px と 768px で出てエラーが無いことを Playwright で確かめる。

### Task 7: 学習内容マップの画面と規則の手順書

**Files:**
- Modify: `js/views/map.js`, `css/app.css`
- Create: `js/map-edit-logic.js`, `docs/setup/rules.md`
- Test: `tests/map-edit-logic.test.js`

**Interfaces:**
- Consumes: `UNITS`・`CONCEPTS`・`LINKS`・`mergeLinks`・`linksOf`（Task 1）、`Source.saveLink`・`removeLink`・`setUnitOf`（Task 4）、`ctx`（Task 5）。
- Produces: `map-edit-logic.js`: `validateNewLink(links, { from, to, kind }) → { ok: true } | { ok: false, message }`（同じ項目どうし → `同じ項目どうしは結べません`、もうある → `このつながりは、もうあります`、`prereq` で輪になる → `前提が輪になるので結べません`、マップに無い鍵 → `項目を選んでください`）、`treeOf(units, concepts) → [{ grade, fields: [{ field, units: [{ unit, concepts }] }] }]`、`newLinkId(now, random) → 'c-…'`（12 文字以上の英数字）。
  - `map.js`: 左に 学年 → 分野 → 単元 → 項目 の木（`<details>`）。項目を選ぶと右に 前提・関連・発展（項目名と単元名、選んだクラスの分布の小さい棒）。「つながりを足す」（種類・相手の単元・相手の項目を選ぶ）、「消す」（組みこみのものは `removed` に印、先生が足したものは削除。消す前に確かめる）。下に「授業ログの単元との対応」の表（授業ログの単元名 → 理科クエストの単元の `<select>`。自動で結べたものは「名前が同じ」と出す）。`index.mapWritable` が false のときは、直すボタンを押せなくし、「マップを直すには、Firebase の規則に先生用の置き場所を足す必要があります（docs/setup/rules.md）」を出す。保存に失敗したら元に戻して文を出す。保存のあと `store.refresh()`。
  - `docs/setup/rules.md`: 足す規則（`"analytics": { ".read": "auth != null && root.child('teacherList').child(auth.uid).val() === true", ".write": 同じ, "map": { "links": { "$id": { ".validate": "newData.hasChildren(['from','to','kind'])" } } } }`）、授業ログの側で直す 3 つのファイル（`docs/setup/rules.json`・`tests/rules-shape.test.js` のいちばん上の名前の一覧・「規則の確認」）、Firebase の画面での反映の手順、反映できたかの確かめ方（マップの画面の注意が消える）。

- [ ] **Step 1:** `tests/map-edit-logic.test.js` の失敗するテストを書く（4 つの断りの文、輪の見つけ方、木の並び）。
- [ ] **Step 2:** 実装し、`npm test` が成功すること、`?demo=1` でつながりを足す・消す・単元の対応を変える、ができることを Playwright で確かめる。

### Task 8: 公開の道具・決まり・手引き・全体の確認

**Files:**
- Create: `tools/pages-branch.mjs`, `tools/pages-branch.ps1`, `README.md`, `CLAUDE.md`, `AGENTS.md`, `.ai-tasks/.gitkeep`, `.ai-review/.gitkeep`
- Test: `tests/static.test.js`

- [ ] **Step 1:** `tests/static.test.js`: `index.html` と `js/`・`css/` の中に `http://`・`https://` で始まる住所が、`firebase-config.js` と `config.js` 以外に無い。`js/` の import 先のファイルがすべてある。`innerHTML` を使っていない。
- [ ] **Step 2:** `tools/pages-branch.mjs`（Node。`index.html`・`css`・`js` と `.nojekyll` だけの `pages` ブランチを、作業フォルダを変えずに作る。授業ログの `tools/pages-branch.ps1` と同じ考え方。`js/version.js` は作らない）と、同じことをする `.ps1`。
- [ ] **Step 3:** `CLAUDE.md`・`AGENTS.md`（授業ログのものを元に、このアプリ用に直す。クラウドでは Codex のかわりにサブエージェント、を書く）、`README.md`（何をするアプリか、開き方、練習モード、理解度の決め方と数値の場所、第1弾で出ないもの＝誤答の中身・手動評価・AI、公開の手順、公開後の確認の表、個人情報の注意）。
- [ ] **Step 4:** 全画面を Playwright で通し（1280px・768px、`?demo=1`、ログインなしの案内）、スクリーンショットを見て直す。設計書 12 章の終わりの条件を 1 つずつ確かめる。
