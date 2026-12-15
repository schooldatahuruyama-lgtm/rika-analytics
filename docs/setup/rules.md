# 学習内容マップと AI の案の保存を有効にする

授業ログと同じ Firebase プロジェクト `jyugyolog` の Realtime Database を使います。作業は授業ログ側で行います。マップの変更、AI の案、先生の判断とメモ、質問と答えは先生全員で共有します。

すでに `analytics` がある場合は、その中の `map` と同じ所に、下の `ai` だけを足してください。この規則を足さないと、AI の案は作れても保存できません（画面に『保存できませんでした』と出ます）。

授業別のAI保存では、下の `$unitId` の位置に `lesson-` とSHA-256の16進表記を合わせた71文字のキーを使います。単元IDと授業IDの組から作るため、別の授業や単元の結果は混ざりません。`class`・`student`・`chat` に共通で、この規則の100文字以内という条件に適合します。単元全体の従来のキー・内容は残します。比較画面は `analytics/ai/class/<クラスID>` のキー一覧（`shallow=true`）と、選んだ1授業のメモを読みます。授業別保存のための規則変更はありません。

## 授業ログ側で直すファイル

1. `docs/setup/rules.json` の `rules` 直下に、次の JSON の `analytics` を追加します。外側の波かっこを除いた中身を `rika` と同じ階層に貼り、隣の項目との間にカンマを入れます。既存の規則は残します。
2. `tests/rules-shape.test.js` のいちばん上の名前の一覧に `analytics` を追加します。
3. 「規則の確認」の手順書に、下の「反映後の確認」を追加します。

```json
{
  "analytics": {
    ".read": "auth != null && root.child('teacherList').child(auth.uid).val() === true",
    ".write": "auth != null && root.child('teacherList').child(auth.uid).val() === true",
    ".validate": "newData.hasChildren()",
    "map": {
      ".validate": "newData.hasChildren()",
      "links": {
        ".validate": "newData.hasChildren()",
        "$id": {
          ".validate": "$id.matches(/^c-[a-z0-9]{1,60}$/) && newData.hasChildren(['from','to','kind'])",
          "from": { ".validate": "newData.isString() && newData.val().matches(/^[a-z0-9-]{1,40}\\/[a-z0-9-]{1,60}$/)" },
          "to": { ".validate": "newData.isString() && newData.val().matches(/^[a-z0-9-]{1,40}\\/[a-z0-9-]{1,60}$/)" },
          "kind": { ".validate": "newData.val() === 'prereq' || newData.val() === 'related' || newData.val() === 'advanced'" },
          "by": { ".validate": "newData.isString()" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "$other": { ".validate": false }
        }
      },
      "removed": {
        ".validate": "newData.hasChildren()",
        "$id": { ".validate": "$id.matches(/^b-[a-z0-9~-]+$/) && newData.val() === true" }
      },
      "unitOf": {
        ".validate": "newData.hasChildren()",
        "$unitId": { ".validate": "$unitId.length <= 100 && newData.isString() && newData.val().matches(/^[a-z0-9-]{1,40}$/)" }
      },
      "$other": { ".validate": false }
    },
    "ai": {
      ".validate": "newData.hasChildren()",
      "class": {
        ".validate": "newData.hasChildren()",
        "$classId": {
          ".validate": "$classId.length <= 100 && newData.hasChildren()",
          "$unitId": {
            ".validate": "$unitId.length <= 100 && newData.hasChildren(['createdAt','model','result'])",
            "createdAt": { ".validate": "newData.isNumber()" },
            "model": { ".validate": "newData.isString() && newData.val().length <= 100" },
            "result": { ".validate": "newData.isString() && newData.val().length <= 60000" },
            "review": {
              ".validate": "newData.hasChildren()",
              "$key": {
                ".validate": "$key.matches(/^[a-z]{1,20}-[0-9]{1,2}$/) && newData.hasChildren(['state'])",
                "state": { ".validate": "newData.val() === 'adopted' || newData.val() === 'rejected'" },
                "note": { ".validate": "newData.isString() && newData.val().length <= 200" },
                "$other": { ".validate": false }
              }
            },
            "$other": { ".validate": false }
          }
        }
      },
      "student": {
        ".validate": "newData.hasChildren()",
        "$sid": {
          ".validate": "$sid.length <= 100 && newData.hasChildren()",
          "$unitId": {
            ".validate": "$unitId.length <= 100 && newData.hasChildren(['createdAt','model','result'])",
            "createdAt": { ".validate": "newData.isNumber()" },
            "model": { ".validate": "newData.isString() && newData.val().length <= 100" },
            "result": { ".validate": "newData.isString() && newData.val().length <= 60000" },
            "review": {
              ".validate": "newData.hasChildren()",
              "$key": {
                ".validate": "$key.matches(/^[a-z]{1,20}-[0-9]{1,2}$/) && newData.hasChildren(['state'])",
                "state": { ".validate": "newData.val() === 'adopted' || newData.val() === 'rejected'" },
                "note": { ".validate": "newData.isString() && newData.val().length <= 200" },
                "$other": { ".validate": false }
              }
            },
            "$other": { ".validate": false }
          }
        }
      },
      "chat": {
        ".validate": "newData.hasChildren()",
        "$classId": {
          ".validate": "$classId.length <= 100 && newData.hasChildren()",
          "$unitId": {
            ".validate": "$unitId.length <= 100 && newData.hasChildren()",
            "$id": {
              ".validate": "$id.matches(/^q-[a-z0-9]{1,40}$/) && newData.hasChildren(['at','question','answer'])",
              "at": { ".validate": "newData.isNumber()" },
              "question": { ".validate": "newData.isString() && newData.val().length <= 500" },
              "answer": { ".validate": "newData.isString() && newData.val().length <= 60000" },
              "$other": { ".validate": false }
            }
          }
        }
      },
      "$other": { ".validate": false }
    },
    "manual": { ".validate": true },
    "$other": { ".validate": false }
  }
}
```

`by` と `updatedAt` は任意です。`manual` も親の `analytics` と同じく先生だけが読み書きできます。手動評価のデータ形式は次の段階で決めます。

クラスと生徒の案の下の `review` は今は使っていません（前に作った印が残っていることがあります）。

実在する単元・項目かどうかは、画面の側で確かめます。

## Firebase に反映する

1. 授業ログ側で規則のテストを実行し、成功を確認します。
2. Firebase コンソールで `jyugyolog` を選び、Realtime Database の「ルール」を開きます。現在の規則を控え、追加前のファイルと差があれば先に確認します。
3. 変更後の `docs/setup/rules.json` の全文を貼ります。このページの抜粋だけで全体を置き換えると、授業ログなどの規則が失われます。
4. 変更が `analytics` または `analytics/ai` の追加だけであることを確認し、ルールのシミュレーションで下記の権限と形式を確認してから「公開」を押します。

## 反映後の確認

- ルールのシミュレーションで、`teacherList/<uid>` が真の先生だけが `analytics/map`、`analytics/ai`、`analytics/manual` を読み書きでき、生徒・未ログインではすべて拒否されることを確認します。
- シミュレーションでは架空のデータを使い、次の操作を先生で試します。生徒と未ログインでも同じ場所の読み取り・保存・上書き・削除を試し、すべて拒否されることを確認します。
  - `analytics/ai/class/test/light` と `analytics/ai/student/test/light` の両方で、`{"createdAt":1,"model":"見本","result":"{}"}` の保存と、`createdAt` を変えた上書きが通ることを確認します。`result` の文字列は 60000 字なら通り、60001 字なら拒否されます。
  - それぞれの案の下の `review/findings-0` に `{"state":"adopted","note":"次回"}` を追加し、`state` を `rejected` に変更してから、印を削除できることを確認します。`note` は 200 字なら通り、201 字なら拒否されます。それ以外の `state` や余分な欄も拒否されます。
  - `analytics/ai/chat/test/light/q-1` に `{"at":1,"question":"復習は？","answer":"{\"answer\":[]}" }` を保存し、古い質問を削除できることを確認します。`question` は 500 字なら通り、501 字なら拒否されます。
  - 各文字数を試すときは、ほかの欄を正しい値のままにし、対象の欄だけに指定した数の半角英字を入れます。印の操作は親の案がある状態で試します。
- `analytics/map` も今までどおり先生で読み書きできることを、次の例で確認します。
- 先生で `analytics/map/links/c-test` に `{"from":"light/straight","to":"light/reflect-law","kind":"prereq"}` を書けること、空の項目名、不正な種類、余分な鍵が拒否されることを確認します。鍵は `c-` に続く英小文字・数字が 1〜60 文字のものだけです。`links/test` や `links/c-X` は拒否されます。
- `removed/b-light~straight--light~reflect-law--prereq` には真偽値の `true` が通り、`false` は拒否されます。鍵は `b-` に続く英小文字・数字・`~`・`-` だけで、`removed/c-test` は拒否されます。印を削除して元に戻せることも確認します。
- `unitOf/test` には `"light"` が通り、`"Light!"` は拒否されます。画面では対応先を理科クエストの単元に限ります。
- 練習モードを外し、先生で理科学習分析の「学習内容マップ」を開いて「読み直す」を押します。「マップを直すには」で始まる注意が消え、項目を選ぶと「つながりを足す」が押せれば、規則の読み取りが反映されています。書き込みの可否はシミュレーションでも確認してください。
