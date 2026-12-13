# 理科学習分析 第2弾（AI 指導支援） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 先生が押したときだけ、伏せた学習データを専用の Cloudflare Worker 経由で AI に送り、クラス・生徒ごとの指導の下書きと質問への答えを、根拠つきで出して保存する。

**Architecture:** ブラウザの純粋な関数（`js/ai-logic.js`）が送るデータを作り・伏せ・受け取った結果を整える。`js/ai-client.js` が Worker（`worker/ai-worker.js`）を呼ぶ。Worker は先生かどうかを確かめ、決めた欄だけを OpenAI の Responses API に渡す。結果は `analytics/ai/...` に保存し、画面（`#/ai` と生徒の画面の箱）が出す。練習モードは見本を出し、外へ送らない。

**Tech Stack:** ビルドなしの JavaScript（ES modules）、`node --test`、Firebase Realtime Database（REST）、Cloudflare Workers、OpenAI Responses API。外のパッケージなし。

**Spec:** `docs/superpowers/specs/2026-12-13-rika-analytics-stage2-design.md`（第1弾: `…stage1-design.md`）

## Global Constraints

- 氏名・学年・組・クラス名・出席番号・生徒 ID・uid・学校名を AI に送らない。生徒は依頼ごとの呼び名「生徒A」…（27 人目からは「生徒AA」…）、生徒ごとの分析では「この生徒」。
- 送るのは、先生がボタンを押し、小窓で「送る」を押したときだけ。自動の更新・描き直し・練習モードでは送らない。小窓に出したデータをそのまま送る。
- 文の伏せ方は授業ログと同じ: 生徒 ID の形（`s`＋数字 2 けた＋`-`＋数字 3 けた。大文字・全角も）→「（ID）」、メールの形 →「（メール）」、10 けた以上続く数字（間のハイフン・空白も）→「（番号）」。
- AI の文は必ず「AI の案」と分かる形で、`textContent` で出す。`innerHTML` を使わない。原因は言い切らない。未測定を未理解として送らない・出さない。
- 送ったデータに無い根拠の鍵は捨てる。根拠が残らない `fact` は `guess` にする。
- 数値（文字数・件数・時間の上限）は `js/config.js` の `ai` だけ。Worker は先頭の `LIMITS` に同じ数を持ち、テストで同じことを確かめる。
- 鍵（API キー）をコード・テスト・文書の例に書かない。Worker は鍵・印・生徒の文を記録に出さない。
- 通信先は、授業ログの Firebase・Firebase のログイン・`js/ai-config.js` の `url`（最初は空）だけ。
- `jugyolog:auth` は読むだけ。理解度の点・段階は AI の結果で変えない。理科クエスト・授業ログのコードは変えない。
- 第1弾の決まり（`CLAUDE.md`）はすべて続く。完了の条件はどの作業も `npm test` 成功。

## Review Focus

1. 生徒が振り返りに自分の ID・メール・電話番号を書いた（全角もふくむ）→ 伏せてから送られ、小窓にも伏せた形で出る。
2. AI が、送っていない根拠の鍵・送っていない呼び名（「生徒Z」）・長すぎる文・余分な欄・`<script>` を返した → 捨てる・切る・文字として出すだけで、落ちない。
3. 「作る」を 2 回続けて押した・送信中に画面が 60 秒の更新で描き直された・送信中にクラスや単元を切り替えた → 二重に送らず、結果は依頼したクラス・単元にだけ保存される。
4. 規則が未反映（保存が `denied`）・Worker が未設定・鍵がだめ・混んでいる・時間切れ → それぞれの文が出て、第1弾の画面は動く。前に保存した結果は消えない。
5. 生徒が 0 人・測定ずみ 0 人・振り返り 0 件・生徒が 27 人以上・振り返りが上限より多い → 押せない／呼び名が重ならない／切ったことが小窓に出る。

---

## File Structure

| ファイル | 役割 |
|---|---|
| `js/config.js`（直す） | `ai: { … }` の上限を足す |
| `js/ai-config.js` | `export const AI = { url: '' }`（Worker の住所。空なら未設定） |
| `js/ai-logic.js` | 送るデータを作る・伏せる・呼び名・結果を整える・保存用に直す。DOM・通信なし |
| `js/ai-client.js` | Worker を呼ぶ（時間切れ・失敗の種類） |
| `worker/ai-worker.js` | Cloudflare Worker（1 ファイル。import なし） |
| `js/repo.js`・`js/demo/demo-source.js`（直す） | AI の結果の読み書き |
| `js/demo/demo-ai.js` | 練習モードの見本 |
| `js/views/ai.js`・`js/views/ai-box.js` | 画面 |
| `js/views/student.js`・`shell.js`・`js/router.js`・`js/main.js`・`css/app.css`（直す） | 箱・上の並び・住所 |
| `docs/setup/ai.md`・`docs/setup/rules.md`・`README.md`・`CLAUDE.md` | 手順書・規則・説明 |

## 共通の形

```js
// config.js
ai: { timeoutMs: 60000, maxBodyBytes: 200000, textMax: 400, reflectionsMaxStudents: 60, reflectionsMaxChars: 24000,
      problemsMax: 20, wrongProblemsMax: 10, questionMax: 500, historyTurns: 6, chatKeep: 20,
      resultMaxChars: 60000, noteMax: 200,
      out: { findings: 8, nextLesson: 5, reviewQuestions: 5, improvements: 5, talk: 3, tasks: 4, answer: 6, textMax: 600, evidenceMax: 6 } }

// 依頼（ブラウザ → Worker の data）。kind ごと
ClassData   = { unit: { title, grade }, concepts: [{ key:'c:<項目の鍵>', title, counts:{applied,retained,understood,partial,none,unmeasured}, understoodRate|null }],
                problems: [{ key:'p:<問題ID>', concept:'c:…', text, n, rate }], weeks: [{ key:'w:<番号>', end:'YYYY-MM-DD', avg|null }],
                prereqs: [{ key:'c:…', title, unitTitle, counts }],
                lessons: [{ index, date:'YYYY-MM-DD', title }],
                reflections: [{ key:'r:<呼び名>:<授業の番号>', student:'生徒A', lesson:<番号>, level|null, learned, question, memo }],
                truncated: boolean }
StudentData = { truncated?: boolean, unit: { title, grade }, concepts: [{ key, title, stage, score|null, count, firstTryCount, firstTryCorrect, retryCount, retryCorrect, retained }],
                wrongProblems: [{ key:'p:…', concept:'c:…', text }], trace: [{ key:'c:…', title, unitTitle, stage, targets:[title…] }],
                weeks: [{ key, end, score|null }], selfEval: { avg|null, gap|null },
                reflections: [{ key:'r:この生徒:<番号>', lesson, date, title, level|null, learned, question, memo }] }
AskData     = { context: ClassData, question, history: [{ question, answer }] }

// 結果（Worker → ブラウザ。整えたあと）
ClassResult   = { findings:[{kind:'fact'|'guess', text, evidence:[key…]}], nextLesson:[{text,evidence}], reviewQuestions:[{question,answer,conceptKey:'c:…'|''}], improvements:[{text,evidence}] }
StudentResult = { findings:[…], talk:[{text}], tasks:[{question,answer,conceptKey}], feedback:{text} }
AskResult     = { answer:[{kind,text,evidence}] }

// 保存（Firebase）
analytics/ai/class/<classId>/<unitId>   = { createdAt:number, model:string, result:string(JSON), review?:{ '<区分>-<番号>': { state:'adopted'|'rejected', note?:string } } }
analytics/ai/student/<sid>/<unitId>     = 同じ
analytics/ai/chat/<classId>/<unitId>/<id> = { at:number, question:string, answer:string(JSON の AskResult) }   // id は /^q-[a-z0-9]{1,40}$/
```

---

### Task 1: 送るデータを作る・伏せる・結果を整える（`js/ai-logic.js`）

**Files:** Create `js/ai-logic.js`, `tests/ai-logic.test.js`. Modify `js/config.js`, `tests/config.test.js`.

**Interfaces:**
- Consumes: 第1弾の `analyze()` の結果（`concepts`・`distribution`・`weak`・`problems`・`weeks`・`links`・`trace`・`selfEval`・`cells`・`unitScores`・`students`・`_work`）、`studentDetail`、`conceptSummary`、`linksOf`、`groupTrace`、`CONFIG`。
- Produces:
  - `maskText(text) → string`
  - `studentLabels(sids, random = Math.random) → { bySid: {sid: '生徒A'}, byLabel: {'生徒A': sid} }`（並びをまぜる。27 人目から「生徒AA」）
  - `buildClassData({ analysis, classData, index, config, random }) → { data: ClassData, labels, info: { students, chars, truncated } } | null`（測定ずみ 0 人かつ振り返り 0 件なら `null`）
  - `buildStudentData({ analysis, classData, sid, config }) → { data: StudentData, info } | null`
  - `buildAskData({ classRequest, question, history, numberOf }) → { data: AskData } | null`（`history` の文の「N番」を今回の呼び名に、表に無ければ「ある生徒」に）
  - `evidenceKeys(data) → Set<string>`
  - `cleanResult(kind, raw, data, config) → 結果 | null`（形が合わなければ `null`。余分な欄を捨てる・文を切る・無い根拠を捨てる・根拠なしの `fact` を `guess` に・件数を上限に）
  - `toStored(result, labels, numberOf) → 結果`（文と根拠の鍵の「生徒A」を「3番」に。`numberOf(sid)` は出席番号）
  - `evidenceLink(key) → { type:'concept'|'problem'|'reflection'|'week', label, route? }`（画面用）

- [ ] **Step 1:** `tests/ai-logic.test.js` に、Review Focus の 1・2・5 と次を書く: クラス名・出席番号・`s99-` の ID・uid が `JSON.stringify(buildClassData(...).data)` に出ない／未測定の人数は `counts.unmeasured` に入り `none` に入らない／`problems` は正答率の低い順で 20 件まで／振り返りは新しい授業を優先して上限で切り `truncated: true`／`studentLabels` は 60 人で重ならない／`cleanResult` が `<script>` を文字のまま残し、知らない鍵を捨て、`fact`→`guess`／`toStored` が「生徒A」→「3番」（根拠 `r:生徒A:2` → `r:3番:2`）／`buildAskData` が「3番」→ 今回の呼び名。
- [ ] **Step 2:** `npm test` で失敗を見る。
- [ ] **Step 3:** `js/config.js` に `ai` を足し、`js/ai-logic.js` を書く。
- [ ] **Step 4:** `npm test` 成功。

### Task 2: Worker（`worker/ai-worker.js`）

**Files:** Create `worker/ai-worker.js`, `tests/ai-worker.test.js`.

**Interfaces:**
- Produces: `export const LIMITS`（`CONFIG.ai` と同じ数）、`export async function handleAi(request, env, { fetch }) → Response`、`export default { fetch(request, env) }`。`env`: `OPENAI_API_KEY`・`OPENAI_MODEL`・`DATABASE_URL`・`ALLOWED_ORIGINS?`・`AI_URL?`。
- 入出力は設計書 6 章「Worker」と 12 章の 4・7。OpenAI への本文: `{ model, store: false, max_output_tokens, instructions, input: JSON.stringify(取り出した data), text: { format: { type: 'json_schema', name, strict: true, schema } } }`。答えの読み方は授業ログの GAS と同じ（`status === 'completed'`、`output[].content[]` の `output_text` をつなぐ、`refusal` は失敗）。

- [ ] **Step 1:** `tests/ai-worker.test.js`（模擬の `fetch`）: 住所がちがう `POST` → 403 `denied`／`OPTIONS` に CORS の見出し／`GET /ping`／印の形が悪い・`teacherList` が `true` でない → `denied`（AI を呼ばない）／鍵かモデルが無い → `ai-config`／200KB をこえる → `toobig`／`kind` が知らない・`data` の形が悪い・文が長すぎる → `bad`／AI へ渡す本文に `token`・余分な欄が無い・`store` が `false`／AI が 401→`ai-key`・429→`ai-busy`・500→`ai-failed`・`refusal`→`ai-failed`／成功で `{ ok, result, model }`／`LIMITS` が `CONFIG.ai` と同じ／`console.log` を使っていない。
- [ ] **Step 2〜4:** 失敗を見る → 実装 → `npm test` 成功。

### Task 3: 呼ぶ所・保存・練習モード

**Files:** Create `js/ai-config.js`, `js/ai-client.js`, `js/demo/demo-ai.js`, `tests/ai-client.test.js`. Modify `js/repo.js`, `js/demo/demo-source.js`, `docs/setup/rules.md`, `tests/repo.test.js`, `tests/demo.test.js`, `tests/map-logic.test.js`（規則の形のテストがある所）, `tests/static.test.js`。

**Interfaces:**
- `createAiClient({ fetch, auth, url = AI.url, config }) → { configured: boolean, request(kind, data) → Promise<{ result, model }> }`。失敗は `AiError(kind)`: `ai-config`（`url` が空・Worker が `ai-config`）・`ai-key`・`ai-busy`・`ai-failed`・`denied`・`offline`（通信切れ・時間切れ）・`toobig`・`bad`。
- Source（`repo`・練習モード）に足す: `ai.configured`、`ai.request(kind, data)`、`loadAi(scope, id, unitId) → 保存したもの | null`（`scope` は `'class'|'student'`）、`saveAi(scope, id, unitId, { createdAt, model, result })`、`saveReview(scope, id, unitId, key, value|null)`、`loadChat(classId, unitId) → [{ id, at, question, answer }]`（新しい順）、`saveChat(classId, unitId, entry)`（20 件をこえた古いものを消す）。鍵の形（`validKey`、`review` の鍵、`q-…`）が合わなければ書かずに `SourceError('server')`。
- 練習モード: `ai.configured = true`、`ai.request` は `demo-ai.js` の見本（送ったデータの根拠の鍵を使って作る。0.3 秒待つ）を返し、`fetch` を呼ばない。保存はメモリの中だけ。
- `docs/setup/rules.md`: `analytics/ai` の規則（先生だけ。`result` は 60000 字までの文字、`model` 文字、`createdAt` 数、`review/$key` の形と `state`・`note`、`chat/$id` の形）。`tests/static.test.js`: `js/ai-config.js` を住所を置いてよいファイルに足し、`url` が空か `https://…workers.dev` の形であることを確かめる。

- [ ] テスト → 実装 → `npm test` 成功。

### Task 4: 画面

**Files:** Create `js/views/ai.js`, `js/views/ai-box.js`, `tests/ai-view.test.js`. Modify `js/views/student.js`, `js/views/shell.js`, `js/router.js`, `js/main.js`, `css/app.css`, `tests/router.test.js`。

**Interfaces:**
- 住所 `#/ai`（`parseRoute` → `{ name: 'ai' }`）。上の並びに「AI の案」。
- `ai-box.js`: `renderResult(kind, stored, { onReview })`（結果の箱。区分ごとの見出し、`[事実]`／`[推定]` の印、根拠のリンク、採用／却下・メモ）、`confirmSend(data, info) → Promise<boolean>`（送る内容の小窓。`<dialog>`。データを見出しつきの読める形と、人数・文字数・切ったかどうかで出す）、`aiMessage(kind) → 文`。
- 画面の状態（送信中・失敗の文・質問の入力中の文）は、描き直しても残る所に置く（マップの画面と同じやり方）。送信中は二重に押せない。結果は、依頼を始めたときのクラス・単元（生徒）に保存し、今の画面がちがうクラス・単元なら出さない。
- 文: 設計書 5 章・7 章のとおり。箱の上に必ず「これは AI の案です。まちがいがあることがあります。元の記録も確かめてください。」。練習モードでは「練習モードの見本です。外へは送っていません。」。
- スマホの幅（600px 以下）で 1 列。

- [ ] `tests/ai-view.test.js`（簡易 DOM）: Review Focus 3・4、小窓に出席番号・クラス名・生徒 ID が出ない、「やめる」で `ai.request` が呼ばれない、未設定で押せない、AI の文の `<b>` が要素にならない、採用 → `saveReview` が呼ばれ印が出る、作り直しの確認。
- [ ] 実装 → `npm test` 成功。ブラウザは Claude Code が確かめる。

### Task 5: 手順書・説明・全体の確認

**Files:** Create `docs/setup/ai.md`. Modify `README.md`, `CLAUDE.md`（通信先に Worker を足す）, `tools/pages-branch.*`（`worker/` を公開に入れないことの確認だけ）。

- [ ] `docs/setup/ai.md`: 知っておくこと（何が送られ、何が送られないか。文の中の名前は伏せられない。費用。鍵はパスワードと同じ。学校の決まりの確認）→ 手順（OpenAI の鍵 → Cloudflare で Worker を作り `worker/ai-worker.js` を貼る → シークレット `OPENAI_API_KEY`、変数 `OPENAI_MODEL`・`DATABASE_URL` → Worker の住所を Claude Code に伝える → 規則 → 確かめる）→ 出る文と見る所の表 → やめるとき。授業ログの `docs/setup/ai-summary.md`・`relay.md` と同じ書き方。
- [ ] `README.md`: 「AI の案」の説明、送るもの・送らないもの、「本物の AI では未確認」、公開後の確認の表に AI の行（まだ）。
- [ ] Claude Code: Playwright で `?demo=1#/ai` と生徒の画面を 1280・768・390px で通す。設計書 10 章を 1 つずつ確かめる。
