#!/usr/bin/env bash
# Replaces /Applications/Orca.app with the fork build from dist/.
#
# Settings, projects, workspaces, sessions and accounts live in the profile at
# ~/Library/Application Support/orca, which is keyed by the app id and name.
# The fork keeps both (com.stablyai.orca / Orca), so it opens the same profile.
# The profile is not touched here.
#
# Run this from Terminal.app, not from inside Orca: it quits Orca.
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
arch="$(uname -m)"
[[ "$arch" == "arm64" ]] && new="$REPO/dist/mac-arm64/Orca.app" || new="$REPO/dist/mac/Orca.app"
target="/Applications/Orca.app"
backups="$HOME/OrcaProfileBackups"

[[ -d "$new" ]] || { echo "no build at $new - run fork/build-app.sh first" >&2; exit 1; }
codesign --verify --deep --strict "$new"
version="$(defaults read "$new/Contents/Info" CFBundleShortVersionString)"

if [[ -n "${ORCA_TERMINAL_HANDLE:-}${ORCA_CLI_COMMAND:-}" ]]; then
  echo "Run this from Terminal.app, not from an Orca terminal: quitting Orca would kill this script." >&2
  exit 1
fi

echo "Quitting Orca..."
osascript -e 'tell application id "com.stablyai.orca" to quit' 2>/dev/null || true
for _ in $(seq 1 120); do
  pgrep -f "^$target/Contents/MacOS/Orca" >/dev/null || break
  sleep 1
done
if pgrep -f "^$target/Contents/MacOS/Orca" >/dev/null; then
  echo "Orca did not quit within 2 minutes; quit it yourself and run this again." >&2
  exit 1
fi

mkdir -p "$backups"
# Keep the official app once, so you can always go back to it.
if [[ -d "$target" ]] && [[ "$(codesign -dvv "$target" 2>&1)" != *"Authority=Orca Fork Local Signing"* ]]; then
  old="$(defaults read "$target/Contents/Info" CFBundleShortVersionString)"
  echo "Keeping official Orca $old at $backups/Orca-official-$old.app"
  rm -rf "$backups/Orca-official-$old.app"
  mv "$target" "$backups/Orca-official-$old.app"
fi

echo "Installing fork $version..."
rm -rf "$target"
ditto "$new" "$target"
xattr -dr com.apple.quarantine "$target" 2>/dev/null || true
open "$target"
echo "Done. Orca fork $version is running with your existing profile."
