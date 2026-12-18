#!/usr/bin/env bash
# Opens an Orca workspace (with an agent) to fix a failed fork sync.
#
# usage: create-fix-workspace.sh <conflict|build> <latest-tag> <base-tag> <details-file>
#
# Prints one status word on its last line: CREATED, EXISTS, NO_ORCA or FAILED.
# At most one workspace is created per (kind, release): once one exists for the release that is
# failing, later runs print EXISTS and do nothing, so a failure that persists for days does not
# fill the sidebar. The marker is cleared by the sync job when the fork is back in sync.
#
# Environment (all optional):
#   ORCA_FORK_FIX_PROJECT   Orca project to open the workspace in      (default: Orca)
#   ORCA_FORK_FIX_AGENT     agent id to start in it; empty = no agent   (default: opencode)
#   ORCA_FORK_FIX_DRY_RUN   1 = print the request instead of creating it
set -euo pipefail

kind="${1:?kind}" latest="${2:?latest tag}" base="${3:?base tag}" details_file="${4:?details file}"
ORCA="${ORCA_CLI_COMMAND:-/Applications/Orca.app/Contents/Resources/bin/orca}"
PROJECT="${ORCA_FORK_FIX_PROJECT:-Orca}"
AGENT="${ORCA_FORK_FIX_AGENT-opencode}"
REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
BRANCH="${ORCA_FORK_BRANCH:-custom}"
LOG="$HOME/Library/Logs/orca-fork-sync/sync.log"
STATE_DIR="$HOME/Library/Application Support/orca-fork-sync"
mkdir -p "$STATE_DIR"

marker="$STATE_DIR/fix-$kind-$latest"
name="fork-sync-fix-$latest"
[[ "$kind" == "build" ]] && name="fork-build-fix-$latest"

if [[ -f "$marker" ]]; then
  echo "fix workspace already created: $(cat "$marker")"
  echo EXISTS; exit 0
fi

orca_running() { "$ORCA" status --json 2>/dev/null | grep -q '"running": true'; }
if [[ -z "${ORCA_FORK_FIX_DRY_RUN:-}" ]] && ! orca_running; then
  # Launch without activating, so a broken sync never pulls a window over the user's work.
  /usr/bin/open -g -a "Orca" 2>/dev/null || true
  for _ in $(seq 1 30); do orca_running && break; sleep 2; done
  orca_running || { echo "Orca is not running"; echo NO_ORCA; exit 2; }
  sleep 5 # the app reports running slightly before its runtime accepts commands
fi

TOOLCHAIN='PATH=/opt/homebrew/opt/rustup/bin:$HOME/.orca-fork-build/bun/bin:/opt/homebrew/opt/node@24/bin:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0'

if [[ "$kind" == "conflict" ]]; then
  headline="The daily fork sync could not move \`$BRANCH\` from Orca $base onto $latest: rebasing my commits hit a merge conflict."
  task="Port my commits (\`git log $base..origin/$BRANCH\`) onto the $latest release, resolving the conflicts."
else
  headline="The daily fork sync moved \`$BRANCH\` onto Orca $latest, but building the Mac app failed afterwards."
  task="Find why \`fork/build-app.sh\` fails on \`$BRANCH\` (its output is at the end of the sync log) and fix it."
fi

prompt="$headline Fix it.

## What failed
$(cat "$details_file")
Full log: $LOG

## Context
- My fork is github.com/Maddi97/orca, branch \`$BRANCH\` = the latest stable stablyai/orca release plus my own commits (Control Panel, agent board instructions, fork/ scripts). The checkout is $REPO and it is used by my daily sync job.
- \`upstream\` is stablyai/orca, \`origin\` is my fork. Release tags are not linear (vN is not an ancestor of vN+1), so my commits are rebased onto each new release, never merged.
- Toolchain for pnpm/typecheck/lint/build: \`$TOOLCHAIN\`

## Task
$task

1. Do not work in the main checkout. Make a separate worktree: \`git -C $REPO fetch origin $BRANCH && git -C $REPO fetch --tags upstream\`, then \`git -C $REPO worktree add <new-path> --detach $latest\`.
2. Keep a backup first: push \`origin/$BRANCH\` to \`backup/$BRANCH-$base\`.
3. Re-apply my changes on top of $latest. Keep upstream's new structure and fit my code into it; keep fork-only code in fork-owned files and make minimal edits to upstream files. If upstream removed or reworked something my code depends on, adapt my code rather than reverting upstream.
4. Verify in the new worktree: \`pnpm install --frozen-lockfile\`, \`pnpm typecheck\`, \`pnpm lint\` and the tests for the areas I touched. Then run \`ORCA_FORK_REPO=<new-path> <new-path>/fork/build-app.sh\` to prove the app builds and signs.
5. Publish: \`git push --force-with-lease=$BRANCH:<previous origin/$BRANCH sha> origin HEAD:$BRANCH\`. Then, only if the main checkout is on \`$BRANCH\` with no uncommitted changes, update it with \`git reset --keep origin/$BRANCH\`.
6. Run \`$REPO/fork/sync-status.sh\`; it must say IN SYNC. Remove the temporary worktree.

If a decision is needed (for example upstream dropped a feature my code relies on), stop and ask me here instead of guessing. I will install the new build myself with fork/install-app.sh, so do not run it."

if [[ -n "${ORCA_FORK_FIX_DRY_RUN:-}" ]]; then
  printf 'WOULD CREATE workspace %s in project %s with agent %s\n--- prompt ---\n%s\n' "$name" "$PROJECT" "${AGENT:-none}" "$prompt"
  echo DRY_RUN; exit 0
fi

if [[ -n "$AGENT" ]]; then
  args=(worktree create --repo "name:$PROJECT" --name "$name" --agent "$AGENT" --prompt "$prompt"
    --comment "Fix for the failed fork $kind: $base -> $latest" --json)
else
  # --prompt needs an agent; without one the task stays visible in the workspace note.
  args=(worktree create --repo "name:$PROJECT" --name "$name" --comment "$prompt" --json)
fi
if out="$("$ORCA" "${args[@]}" 2>&1)"; then
  echo "$name" >"$marker"
  echo "created workspace $name in project $PROJECT"
  echo CREATED
else
  echo "could not create the workspace: $out" | head -c 600; echo
  echo FAILED; exit 3
fi
