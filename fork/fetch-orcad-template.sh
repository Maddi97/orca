#!/usr/bin/env bash
# Fetches the official orcad deployment template (the server Orca installs on SSH and
# managed hosts) for the upstream release the fork is based on, and stages it at
# out/orcad-template so packaging includes it. The template is built for every platform
# by upstream CI, which a Mac cannot reproduce (Linux native addons need a Linux runner).
# Without it the app cannot set up remote hosts: "this Orca build doesn't include the server".
# Usage: fork/fetch-orcad-template.sh [tag]   (default: newest stable tag in HEAD's history)
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
UPSTREAM="${ORCA_UPSTREAM_REPO:-stablyai/orca}"
CACHE="${ORCA_FORK_TEMPLATE_CACHE:-$HOME/.orca-fork-build/orcad-template}"
cd "$REPO"

tag="${1:-$(git describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' HEAD)}"
dest="$REPO/out/orcad-template"
cached="$CACHE/$tag"

if [[ ! -f "$cached/orcad-template.json" ]]; then
  # release-cut builds and qualifies the template, then publishes the release; the last
  # successful run before the publish time is the one that produced this tag's template.
  published="$(gh release view "$tag" --repo "$UPSTREAM" --json publishedAt --jq .publishedAt)"
  run="$(gh run list --repo "$UPSTREAM" --workflow release-cut.yml --status success --limit 30 \
    --json databaseId,createdAt |
    jq -r --arg published "$published" '[.[] | select(.createdAt < $published)] | sort_by(.createdAt) | last | .databaseId // empty')"
  [[ -n "$run" ]] || { echo "no release-cut run found before $tag was published ($published)" >&2; exit 1; }
  echo "Downloading orcad template for $tag from release-cut run $run..."
  tmp="$(mktemp -d "$CACHE.XXXXXX" 2>/dev/null || { mkdir -p "$(dirname "$CACHE")" && mktemp -d "$CACHE.XXXXXX"; })"
  if ! gh run download "$run" --repo "$UPSTREAM" --name orcad-template --dir "$tmp"; then
    rm -rf "$tmp"
    echo "could not download the orcad-template artifact of run $run (expired?)" >&2
    exit 1
  fi
  [[ -f "$tmp/orcad-template.json" ]] || { rm -rf "$tmp"; echo "downloaded artifact has no orcad-template.json" >&2; exit 1; }
  mkdir -p "$CACHE"
  rm -rf "$cached"
  mv "$tmp" "$cached"
fi

rm -rf "$dest"
mkdir -p "$(dirname "$dest")"
cp -R "$cached" "$dest"
echo "staged orcad template for $tag at out/orcad-template"
