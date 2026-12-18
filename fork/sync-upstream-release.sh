#!/usr/bin/env bash
# Keeps the fork's `custom` branch = latest stable stablyai/orca release + our
# own commits. Runs daily via launchd (see install-sync.sh).
#
# Upstream release tags are cut on separate release branches (vN is not an
# ancestor of vN+1), so merging tag after tag conflicts on upstream's own
# changes. Instead, our commits are rebased from the release they sit on onto
# the newest release, and the branch is force-pushed with a lease.
#
# Work happens in a throwaway git worktree, so the main checkout is never
# touched while you use it. On a conflict nothing is pushed; a macOS notification
# says so and an agent workspace is opened in Orca to fix it (create-fix-workspace.sh).
# A failed app build after a successful sync opens one the same way.
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
BRANCH="${ORCA_FORK_BRANCH:-custom}"
LOG_DIR="$HOME/Library/Logs/orca-fork-sync"
STATE_DIR="$HOME/Library/Application Support/orca-fork-sync"
mkdir -p "$LOG_DIR"
[[ -n "${ORCA_FORK_SYNC_STDOUT:-}" ]] || exec >>"$LOG_DIR/sync.log" 2>&1

notified=""
notify() {
  notified=1
  /usr/bin/osascript -e "display notification \"$1\" with title \"Orca fork sync\"" || true
}
# Any failure that did not already notify (network, git, disk) must still reach the user.
trap 'rc=$?; if [[ $rc -ne 0 && -z "$notified" ]]; then notify "Sync failed (exit $rc) - see $LOG_DIR/sync.log"; fi' EXIT
# Opens (once per release and failure kind) an Orca workspace with an agent that fixes the failure.
# usage: open_fix_workspace <conflict|build> <latest> <base> <details>; sets $fix_note for notifications.
open_fix_workspace() {
  local helper details out
  helper="$(dirname "$0")/create-fix-workspace.sh"
  [[ -x "$helper" ]] || helper="$REPO/fork/create-fix-workspace.sh"
  details="$(mktemp)"
  printf '%s\n' "$4" >"$details"
  out="$("$helper" "$1" "$2" "$3" "$details" 2>&1)" || true
  rm -f "$details"
  echo "$out"
  case "$(printf '%s\n' "$out" | tail -1)" in
    CREATED) fix_note="An agent workspace was opened in Orca to fix it." ;;
    EXISTS) fix_note="The fix workspace from earlier is still open in Orca." ;;
    NO_ORCA) fix_note="Orca is not running, so no fix workspace was opened." ;;
    *) fix_note="Could not open a fix workspace (see the log)." ;;
  esac
}
fix_note=""
stable_tags() { grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$'; }
# Fetches over the network fail transiently ("Connection reset", "bad pack header"): retry with backoff.
retry() {
  local attempt
  for attempt in 1 2 3 4; do
    "$@" && return 0
    echo "attempt $attempt failed: $*"
    sleep $((attempt * ${ORCA_FORK_RETRY_SECONDS:-20}))
  done
  return 1
}

echo "=== $(date -u +%FT%TZ) sync $BRANCH"
cd "$REPO"

retry git fetch --quiet origin "$BRANCH"
retry git -c http.version=HTTP/1.1 fetch --quiet --tags upstream

# Commits that only exist locally would be left behind by the rebase below.
if git rev-parse --verify --quiet "refs/heads/$BRANCH" >/dev/null &&
  [[ -n "$(git rev-list "origin/$BRANCH..refs/heads/$BRANCH")" ]]; then
  echo "local $BRANCH has unpushed commits"
  notify "Sync paused: local $BRANCH has unpushed commits. Push them, then it continues tomorrow."
  exit 1
fi

latest="$(git tag -l 'v[0-9]*' --sort=-v:refname | stable_tags | head -1)"
# The release our commits currently sit on: newest stable tag in the branch's history.
base="$(git tag -l 'v[0-9]*' --merged "origin/$BRANCH" --sort=-v:refname | stable_tags | head -1)"
if [[ -z "$latest" || -z "$base" ]]; then
  echo "missing tag (latest='$latest' base='$base')"; notify "Sync failed: no release tag found"; exit 1
fi
if [[ "$base" == "$latest" ]]; then
  rm -f "$STATE_DIR"/fix-* # in sync again: the next failure gets a fresh fix workspace
  echo "already on $latest"; exit 0
fi

tmp="$(mktemp -d)/orca-sync"
cleanup() { git -C "$REPO" worktree remove --force "$tmp" 2>/dev/null || true; }
trap 'rc=$?; cleanup; if [[ $rc -ne 0 && -z "$notified" ]]; then notify "Sync failed (exit $rc) - see $LOG_DIR/sync.log"; fi' EXIT
git worktree add --quiet --detach "$tmp" "origin/$BRANCH"
old="$(git rev-parse "origin/$BRANCH")"

if ! git -C "$tmp" rebase --quiet --onto "$latest" "$base"; then
  conflicts="$(git -C "$tmp" diff --name-only --diff-filter=U | tr '\n' ' ')"
  failed_commit="$(git -C "$tmp" log -1 --format=%s REBASE_HEAD 2>/dev/null || true)"
  git -C "$tmp" rebase --abort || true
  echo "CONFLICT rebasing $BRANCH from $base onto $latest"
  echo "  commit: $failed_commit"
  echo "  files:  $conflicts"
  open_fix_workspace conflict "$latest" "$base" "Rebasing $BRANCH from $base onto $latest stopped at the commit \"$failed_commit\".
Conflicting files: ${conflicts:-unknown}"
  notify "Conflict moving $BRANCH to $latest in: ${conflicts:-unknown files}. $fix_note"
  exit 1
fi

git -C "$tmp" push --quiet --force-with-lease="refs/heads/$BRANCH:$old" origin "HEAD:refs/heads/$BRANCH"
echo "moved $BRANCH from $base to $latest"
rm -f "$STATE_DIR"/fix-*

# Update the main checkout too, but only when it is on the branch and clean.
if [[ "$(git branch --show-current)" == "$BRANCH" && -z "$(git status --porcelain)" && "$(git rev-parse HEAD)" == "$old" ]]; then
  git reset --quiet --keep "origin/$BRANCH" && echo "updated local $BRANCH"
else
  notify "Moved $BRANCH onto Orca $latest; local checkout not updated (not on $BRANCH or has changes), so no app was built"
  exit 0
fi

[[ -n "${ORCA_FORK_SKIP_BUILD:-}" ]] && { notify "Moved $BRANCH onto Orca $latest"; exit 0; }
if "$REPO/fork/build-app.sh"; then
  notify "Orca fork on $latest is built. Run fork/install-app.sh from Terminal to switch to it."
else
  open_fix_workspace build "$latest" "$base" "Building the app with fork/build-app.sh failed. Last lines of the log:
$(tail -n 40 "$LOG_DIR/sync.log" 2>/dev/null)"
  notify "Moved $BRANCH onto Orca $latest, but building the app failed. $fix_note"
  exit 1
fi
