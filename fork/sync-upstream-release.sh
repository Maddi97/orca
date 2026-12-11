#!/usr/bin/env bash
# Merges the latest stable stablyai/orca release (tag vX.Y.Z) into the fork's
# `custom` branch and pushes it. Runs daily via launchd (see install-sync.sh).
#
# The merge happens in a throwaway git worktree, so the main checkout is never
# touched while you work in it. On a merge conflict nothing is pushed: the
# merge is aborted and a macOS notification tells you to resolve it by hand.
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
BRANCH="${ORCA_FORK_BRANCH:-custom}"
LOG_DIR="$HOME/Library/Logs/orca-fork-sync"
mkdir -p "$LOG_DIR"
exec >>"$LOG_DIR/sync.log" 2>&1

notify() {
  /usr/bin/osascript -e "display notification \"$1\" with title \"Orca fork sync\"" || true
}

echo "=== $(date -u +%FT%TZ) sync start"
cd "$REPO"

git fetch --quiet origin "$BRANCH"
git fetch --quiet --tags upstream

# Latest stable desktop release; skips mobile tags and pre-releases (vX.Y.Z-rc.1).
latest="$(git tag -l 'v[0-9]*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1)"
if [[ -z "$latest" ]]; then
  echo "no release tag found"; notify "No upstream release tag found"; exit 1
fi

if git merge-base --is-ancestor "$latest" "origin/$BRANCH"; then
  echo "already contains $latest"; exit 0
fi

tmp="$(mktemp -d)/orca-sync"
cleanup() { git -C "$REPO" worktree remove --force "$tmp" 2>/dev/null || true; }
trap cleanup EXIT
git worktree add --quiet --detach "$tmp" "origin/$BRANCH"

if ! git -C "$tmp" merge --no-edit -m "Merge upstream release $latest" "$latest"; then
  git -C "$tmp" merge --abort || true
  echo "CONFLICT merging $latest"
  notify "Conflict merging $latest into $BRANCH - resolve manually (see $LOG_DIR/sync.log)"
  exit 1
fi

git -C "$tmp" push --quiet origin "HEAD:refs/heads/$BRANCH"
echo "merged and pushed $latest"

# Fast-forward the main checkout too, but only when that is safe.
if [[ "$(git branch --show-current)" == "$BRANCH" && -z "$(git status --porcelain)" ]]; then
  git merge --quiet --ff-only "origin/$BRANCH" && echo "fast-forwarded local $BRANCH"
fi

notify "Merged Orca $latest into $BRANCH"
