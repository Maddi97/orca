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
# touched while you use it. On a conflict nothing is pushed and a macOS
# notification asks you to resolve it by hand.
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
BRANCH="${ORCA_FORK_BRANCH:-custom}"
LOG_DIR="$HOME/Library/Logs/orca-fork-sync"
mkdir -p "$LOG_DIR"
[[ -n "${ORCA_FORK_SYNC_STDOUT:-}" ]] || exec >>"$LOG_DIR/sync.log" 2>&1

notify() {
  /usr/bin/osascript -e "display notification \"$1\" with title \"Orca fork sync\"" || true
}
stable_tags() { grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$'; }

echo "=== $(date -u +%FT%TZ) sync $BRANCH"
cd "$REPO"

git fetch --quiet origin "$BRANCH"
git fetch --quiet --tags upstream

latest="$(git tag -l 'v[0-9]*' --sort=-v:refname | stable_tags | head -1)"
# The release our commits currently sit on: newest stable tag in the branch's history.
base="$(git tag -l 'v[0-9]*' --merged "origin/$BRANCH" --sort=-v:refname | stable_tags | head -1)"
if [[ -z "$latest" || -z "$base" ]]; then
  echo "missing tag (latest='$latest' base='$base')"; notify "Sync failed: no release tag found"; exit 1
fi
if [[ "$base" == "$latest" ]]; then
  echo "already on $latest"; exit 0
fi

tmp="$(mktemp -d)/orca-sync"
cleanup() { git -C "$REPO" worktree remove --force "$tmp" 2>/dev/null || true; }
trap cleanup EXIT
git worktree add --quiet --detach "$tmp" "origin/$BRANCH"
old="$(git rev-parse "origin/$BRANCH")"

if ! git -C "$tmp" rebase --quiet --onto "$latest" "$base"; then
  git -C "$tmp" rebase --abort || true
  echo "CONFLICT rebasing $BRANCH from $base onto $latest"
  notify "Conflict moving $BRANCH from $base to $latest - resolve manually (see $LOG_DIR/sync.log)"
  exit 1
fi

git -C "$tmp" push --quiet --force-with-lease="refs/heads/$BRANCH:$old" origin "HEAD:refs/heads/$BRANCH"
echo "moved $BRANCH from $base to $latest"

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
  notify "Moved $BRANCH onto Orca $latest, but building the app failed (see $LOG_DIR/sync.log)"
  exit 1
fi
