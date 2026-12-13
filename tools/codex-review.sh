#!/bin/bash
# Codex にレビューを頼む（Linux・クラウド用。Windows では tools/codex-review.ps1）。読み取り専用。
#   bash tools/codex-review.sh <round 1|2> "<対象>" ["<補足>"]
# 結果は .ai-review/YYYYMMDD-HHMMSS_round<N>.md。round 2 は、いちばん新しい round1 の結果を渡す。
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
round="${1:?round（1 か 2）を指定してください}"; target="${2:-作業ツリーの変更（git diff HEAD）}"; note="${3:-なし}"
case "$round" in 1|2) ;; *) echo "round は 1 か 2 だけです（3 回目のレビューはしません）" >&2; exit 2 ;; esac
command -v codex > /dev/null || { echo "codex がありません" >&2; exit 3; }
out="$root/.ai-review/$(date +%Y%m%d-%H%M%S)_round$round.md"
prev=""; [ "$round" = 2 ] && prev="$(ls "$root"/.ai-review/*_round1*.md 2>/dev/null | tail -1)"
python3 - "$root/tools/codex-review-prompt.md" "$target" "$note" "$round" "$prev" <<'PY' | codex exec --sandbox read-only --ephemeral --color never -C "$root" -o "$out" - > /dev/null
import sys
tpl, target, note, rnd, prev = open(sys.argv[1], encoding='utf-8').read(), *sys.argv[2:6]
previous = round2 = ''
if rnd == '2' and prev:
    previous = '## 前回（round 1）の結果\n\n' + open(prev, encoding='utf-8').read()
    round2 = '## 前回の指摘の確認\n（指摘ごとに「解消した / 解消していない」と根拠）\n\n'
sys.stdout.write(tpl.replace('{{TARGET}}', target).replace('{{NOTE}}', note).replace('{{PREVIOUS}}', previous).replace('{{ROUND}}', rnd).replace('{{ROUND2_SECTION}}', round2))
PY
code=$?
[ $code -eq 0 ] && [ -s "$out" ] || { echo "Codex のレビューに失敗しました（終了コード $code）" >&2; exit 1; }
echo "Review saved: $out"
