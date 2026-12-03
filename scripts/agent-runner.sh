#!/usr/bin/env bash
# Automatic agent runner: Claude Code first, Gemini CLI when Claude hits a usage limit.
# Usage: scripts/agent-runner.sh [--dry] [--loop] [--model-claude sonnet] [--model-gemini <id>]
# One task per invocation unless --loop. Never pushes, never deploys, never uses main.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DRY=0
LOOP=0
MODEL_CLAUDE="sonnet"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-pro}"
CLAUDE_BRANCH="ai-chat"
GEMINI_BRANCH="ai-chat-gemini"
RUN_DIR=".agent-runs"
ALLOWED_TOOLS="Read,Edit,Write,Glob,Grep,Bash(npm *),Bash(npx *),Bash(git add *),Bash(git commit *),Bash(git status*),Bash(git diff*)"
USING_GEMINI=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry) DRY=1 ;;
    --loop) LOOP=1 ;;
    --model-claude) MODEL_CLAUDE="${2:?missing value}"; shift ;;
    --model-gemini) GEMINI_MODEL="${2:?missing value}"; shift ;;
    -h|--help) sed -n '2,4p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

branch() { git rev-parse --abbrev-ref HEAD; }

next_task() { node scripts/runner/next-task.mjs HANDOFF.md; }

# build_prompt <IMPLEMENTER|REVIEWER> <task id>
build_prompt() {
  awk -v want="$1" '
    /^## / { on = ($2 == want); next }
    on { print }
  ' scripts/runner/prompts.md | sed "s/{{TASK_ID}}/$2/g"
}

claude_cmd_display() {
  printf 'claude -p "<PROMPT>" --output-format json --permission-mode acceptEdits --model %s --allowedTools "%s" --max-turns 80\n' \
    "$MODEL_CLAUDE" "$ALLOWED_TOOLS"
}
gemini_cmd_display() {
  printf 'gemini -p "<PROMPT>" --approval-mode auto_edit --output-format json -m "%s"\n' "$GEMINI_MODEL"
}

if [ "$DRY" -eq 1 ]; then
  if ! line="$(next_task)"; then echo "No unticked tasks in HANDOFF.md."; exit 0; fi
  task_id="${line%%$'\t'*}"
  task_title="${line#*$'\t'}"
  echo "Next task: Task ${task_id}: ${task_title}"
  echo "Branch now: $(branch) (Claude: ${CLAUDE_BRANCH}; Gemini fallback: ${GEMINI_BRANCH})"
  echo "Passes: implementer -> tests -> reviewer -> (one fix pass if BLOCKING) -> tick -> commit"
  echo "Claude : $(claude_cmd_display)"
  echo "Gemini : $(gemini_cmd_display)"
  echo "(dry run: nothing executed, no branch switched)"
  exit 0
fi

command -v node >/dev/null || { echo "node is required" >&2; exit 1; }
command -v claude >/dev/null || { echo "claude CLI not found" >&2; exit 1; }

cur="$(branch)"
if [ "$cur" = "main" ] || [ "$cur" = "master" ]; then
  echo "Refusing to run on ${cur}. Switch to ${CLAUDE_BRANCH}." >&2
  exit 1
fi
if [ "$cur" != "$CLAUDE_BRANCH" ] && [ "$cur" != "$GEMINI_BRANCH" ]; then
  echo "Refusing to run on '${cur}'. Use ${CLAUDE_BRANCH} or ${GEMINI_BRANCH}." >&2
  exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is dirty. Commit or stash first." >&2
  exit 1
fi
[ "$cur" = "$GEMINI_BRANCH" ] && USING_GEMINI=1

mkdir -p "$RUN_DIR"

switch_to_gemini() {
  command -v gemini >/dev/null || { echo "Usage limit hit and gemini CLI not found" >&2; exit 1; }
  if [ "$(branch)" != "$GEMINI_BRANCH" ]; then
    if git show-ref --verify --quiet "refs/heads/${GEMINI_BRANCH}"; then
      git switch "$GEMINI_BRANCH"
    else
      git switch -c "$GEMINI_BRANCH"
    fi
  fi
  USING_GEMINI=1
  echo "Claude usage limit detected: continuing on ${GEMINI_BRANCH} with Gemini."
}

# run_pass <name> <prompt>; output text lands in $RUN_DIR/<name>.out
run_pass() {
  local name="$1" prompt="$2"
  local out="${RUN_DIR}/${name}.out.json" err="${RUN_DIR}/${name}.err.log" code=0
  if [ "$USING_GEMINI" -eq 0 ]; then
    echo "[${name}] claude (${MODEL_CLAUDE})"
    claude -p "$prompt" --output-format json --permission-mode acceptEdits \
      --model "$MODEL_CLAUDE" --allowedTools "$ALLOWED_TOOLS" --max-turns 80 \
      >"$out" 2>"$err" || code=$?
    if [ "$code" -eq 0 ] && ! node scripts/runner/detect-limit.mjs "$code" "$out" "$err"; then
      return 0
    fi
    if node scripts/runner/detect-limit.mjs "$code" "$out" "$err"; then
      switch_to_gemini
    else
      echo "[${name}] claude failed (exit ${code}); see ${err}" >&2
      return 1
    fi
  fi
  echo "[${name}] gemini (${GEMINI_MODEL})"
  code=0
  gemini -p "$prompt" --approval-mode auto_edit --output-format json -m "$GEMINI_MODEL" \
    >"$out" 2>"$err" || code=$?
  if [ "$code" -ne 0 ]; then
    echo "[${name}] gemini failed (exit ${code}); see ${err}" >&2
    return 1
  fi
}

run_tests() {
  npm test
  if [ -f chat-worker/package.json ]; then
    (cd chat-worker && npm test)
  fi
}

# Last non-empty line of the reply text (claude: .result, gemini: .response).
reviewer_verdict() {
  node -e '
    const fs = require("node:fs");
    let t = "";
    try { const j = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); t = String(j.result ?? j.response ?? ""); } catch {}
    const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
    console.log(lines.length ? lines[lines.length - 1] : "");
  ' "$1"
}

run_one_task() {
  local line task_id task_title verdict
  if ! line="$(next_task)"; then echo "No unticked tasks left."; return 3; fi
  task_id="${line%%$'\t'*}"
  task_title="${line#*$'\t'}"
  echo "== Task ${task_id}: ${task_title}"

  run_pass "task-${task_id}-implement" "$(build_prompt IMPLEMENTER "$task_id")"
  run_tests

  run_pass "task-${task_id}-review" "$(build_prompt REVIEWER "$task_id")"
  verdict="$(reviewer_verdict "${RUN_DIR}/task-${task_id}-review.out.json")"
  if [ "$verdict" != "NONE" ]; then
    echo "Reviewer reported blocking issues (verdict: '${verdict}'). Running one fix pass."
    run_pass "task-${task_id}-fix" "$(build_prompt IMPLEMENTER "$task_id")

The reviewer found blocking issues. Read ${RUN_DIR}/task-${task_id}-review.out.json, fix every BLOCKING item, and re-run the checks."
    run_tests
  fi

  # Tick the task if the agent has not already.
  if grep -q "^- \[ \] Task ${task_id}: " HANDOFF.md; then
    sed -i "s/^- \[ \] Task ${task_id}: /- [x] Task ${task_id}: /" HANDOFF.md
  fi
  git add -A
  if ! git diff --cached --quiet; then
    git commit -m "chore: complete Task ${task_id} via agent runner"
  fi
  echo "== Task ${task_id} done on $(branch). Review it, then merge or push yourself."
}

while :; do
  rc=0
  run_one_task || rc=$?
  [ "$rc" -eq 3 ] && exit 0
  [ "$rc" -ne 0 ] && exit "$rc"
  [ "$LOOP" -eq 1 ] || exit 0
done
