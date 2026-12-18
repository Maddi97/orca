#!/usr/bin/env bash
# Launches a packaged Orca.app against a throwaway profile and home and waits for
# its runtime to report ready. Fails when the app exits or stalls during startup,
# so a build that cannot boot is never reported as built.
# Usage: fork/smoke-launch-app.sh path/to/Orca.app
set -euo pipefail

app="$(cd "$1" && pwd)"
timeout_s="${ORCA_SMOKE_LAUNCH_TIMEOUT_S:-120}"
work="$(mktemp -d "${TMPDIR:-/tmp}/orca-smoke-launch.XXXXXX")"
# Helpers see this path with or without /private and doubled slashes; its unique name matches them all.
marker="$(basename "$work")"
mkdir -p "$work/home"
log="$work/app.log"

cleanup() {
  # Stop the app first so it cannot respawn helpers, then everything under the throwaway profile.
  if [[ -n "${pid:-}" ]]; then
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -9 "$pid" 2>/dev/null || true
  fi
  pkill -f "$marker" 2>/dev/null || true
  for _ in $(seq 1 10); do pgrep -f "$marker" >/dev/null || break; sleep 1; done
  pkill -9 -f "$marker" 2>/dev/null || true
  for _ in $(seq 1 5); do pgrep -f "$marker" >/dev/null || break; sleep 1; done
  rm -rf "$work"
}
trap cleanup EXIT

isolated_env=(HOME="$work/home" ORCA_E2E_HOME_DIR="$work/home" ORCA_E2E_USER_DATA_DIR="$work/profile" ORCA_E2E_HEADLESS=1)
env "${isolated_env[@]}" "$app/Contents/MacOS/Orca" >"$log" 2>&1 &
pid=$!

for _ in $(seq 1 "$timeout_s"); do
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid" && code=0 || code=$?
    echo "Orca exited with code $code during startup. Last lines of its output:" >&2
    tail -n 20 "$log" >&2
    exit 1
  fi
  if env HOME="$work/home" ORCA_USER_DATA_PATH="$work/profile" "$app/Contents/Resources/bin/orca" status --json 2>/dev/null |
    grep -q '"reachable": true'; then
    echo "smoke launch ok: $(defaults read "$app/Contents/Info" CFBundleShortVersionString) started and its runtime is ready"
    exit 0
  fi
  sleep 1
done

echo "Orca did not become ready within ${timeout_s}s. Last lines of its output:" >&2
tail -n 20 "$log" >&2
exit 1
