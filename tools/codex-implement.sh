#!/bin/bash
# Codex に実装を頼む（Linux・クラウド用。Windows では tools/codex-implement.ps1）。
#   bash tools/codex-implement.sh .ai-tasks/<指示書>.md
# Codex はこのフォルダの中だけ書きこめる。報告は <指示書>_result.md に残る。
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
task="${1:?指示書を指定してください}"
case "$task" in /*) ;; *) task="$root/$task" ;; esac
case "$task" in "$root/.ai-tasks/"*.md) ;; *) echo "指示書は .ai-tasks/ の中の .md にしてください" >&2; exit 2 ;; esac
[ -f "$task" ] || { echo "指示書がありません: $task" >&2; exit 2; }
out="${task%.md}_result.md"
[ -e "$out" ] && { echo "報告がもうあります: $out（新しい指示書を書いてください）" >&2; exit 5; }
command -v codex > /dev/null || { echo "codex がありません" >&2; exit 3; }
rel="${task#"$root"/}"
python3 - "$root/tools/codex-implement-prompt.md" "$task" "$rel" <<'PY' | codex exec --sandbox workspace-write --ephemeral --color never -C "$root" -o "$out" - > /dev/null
import sys
tpl = open(sys.argv[1], encoding='utf-8').read()
sys.stdout.write(tpl.replace('{{TASK_FILE}}', sys.argv[3]).replace('{{TASK}}', open(sys.argv[2], encoding='utf-8').read()))
PY
code=$?
[ $code -eq 0 ] && [ -s "$out" ] || { echo "Codex の実装に失敗しました（終了コード $code）" >&2; exit 1; }
echo "Result saved: $out"
