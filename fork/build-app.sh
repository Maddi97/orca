#!/usr/bin/env bash
# Builds the fork as a macOS app (arm64 + x64), signed with the local
# "Orca Fork Local Signing" certificate so macOS keychain access and privacy
# grants survive rebuilds. Output: dist/ (latest-mac.yml, dist/mac-arm64/Orca.app).
set -euo pipefail

REPO="${ORCA_FORK_REPO:-$HOME/orca/workspaces/orca/orca-app}"
TOOLS="$HOME/.orca-fork-build"
export PATH="/opt/homebrew/opt/rustup/bin:$TOOLS/bun/bin:/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export CSC_NAME="Orca Fork Local Signing"

# The signing key lives in its own keychain (password generated at setup) so
# unattended builds can sign without the login keychain's password.
SIGNING="$TOOLS/signing"
security unlock-keychain -p "$(cat "$SIGNING/keychain.pass")" "$SIGNING/orca-fork.keychain-db"

if ! security find-identity -v -p codesigning | grep -q "\"$CSC_NAME\""; then
  echo "Signing identity '$CSC_NAME' is missing or untrusted. Trust it with:" >&2
  echo "  security add-trusted-cert -r trustRoot -p codeSign -k ~/Library/Keychains/login.keychain-db ~/.orca-fork-build/signing/cert.pem" >&2
  exit 1
fi

cd "$REPO"
pnpm install:release
pnpm -C mobile install --frozen-lockfile
# Frozen installs still record the running pnpm binary in the lockfile; drop that
# so the checkout stays clean and the daily sync keeps updating it.
git checkout -- pnpm-lock.yaml mobile/pnpm-lock.yaml
rm -rf dist
# `pnpm build:mac`, with the packaging step swapped for fork/build-mac.mjs (no signing timestamps).
pnpm run build:desktop
pnpm run build:native
pnpm run ensure:electron-runtime
# The server Orca installs on SSH hosts comes from upstream's release template; without it the
# app says "this Orca build doesn't include the server". Packaging fails if it is missing.
"$REPO/fork/fetch-orcad-template.sh"
export ORCA_REQUIRE_ORCAD_TEMPLATE=1
# Packaging has timing-sensitive verification steps (node compile cache, Rosetta launches of the
# x64 slice) that occasionally time out on a busy machine; a retry clears them.
for attempt in 1 2 3; do
  node fork/build-mac.mjs && break
  [[ "$attempt" == 3 ]] && { echo "packaging failed 3 times" >&2; exit 1; }
  echo "packaging attempt $attempt failed; retrying" >&2
  rm -rf dist
done

app="dist/mac-$(uname -m | sed 's/x86_64/x64/')/Orca.app"
[[ "$(uname -m)" == "x86_64" ]] && app="dist/mac/Orca.app"
codesign --verify --deep --strict "$app"
[[ "$(codesign -dvv "$app" 2>&1)" == *"Authority=$CSC_NAME"* ]] || { echo "app is not signed with $CSC_NAME" >&2; exit 1; }
[[ -f "$app/Contents/Resources/orcad-template/orcad-template.json" ]] || { echo "app has no orcad-template, remote hosts would not work" >&2; exit 1; }
"$REPO/fork/smoke-launch-app.sh" "$app"
echo "built $(defaults read "$PWD/$app/Contents/Info" CFBundleShortVersionString) at $app"
