#!/usr/bin/env bash
# Answers "is the fork in sync?": where `custom` sits versus the latest upstream release,
# whether the daily job is installed, and what its last runs did.
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
BRANCH="${ORCA_FORK_BRANCH:-custom}"
LABEL="com.maddi97.orca-fork-sync"
cd "$REPO"

git fetch --quiet origin "$BRANCH" || echo "(could not reach origin)"
git -c http.version=HTTP/1.1 fetch --quiet --tags upstream || echo "(could not reach upstream)"

stable() { grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$'; }
latest="$(git tag -l 'v[0-9]*' --sort=-v:refname | stable | head -1)"
base="$(git tag -l 'v[0-9]*' --merged "origin/$BRANCH" --sort=-v:refname | stable | head -1)"
echo "latest upstream release : $latest"
echo "$BRANCH is based on       : $base"
if [[ "$base" == "$latest" ]]; then echo "status                  : IN SYNC"; else echo "status                  : BEHIND (daily job will rebase it)"; fi
ahead="$(git rev-list --count "origin/$BRANCH..refs/heads/$BRANCH" 2>/dev/null || echo 0)"
echo "unpushed local commits  : $ahead"
echo "uncommitted changes     : $(git status --porcelain | wc -l | tr -d ' ') file(s)"
echo
if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
  launchctl print "gui/$(id -u)/$LABEL" | grep -E "runs =|last exit code" | sed 's/^\s*/job: /'
else
  echo "job: NOT INSTALLED (run fork/install-sync.sh)"
fi
echo
echo "last log lines (~/Library/Logs/orca-fork-sync/sync.log):"
tail -8 "$HOME/Library/Logs/orca-fork-sync/sync.log" 2>/dev/null || echo "(no log yet)"
