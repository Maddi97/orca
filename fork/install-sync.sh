#!/usr/bin/env bash
# Installs a launchd job that runs sync-upstream-release.sh every day at 09:00.
# If the Mac is asleep at that time, launchd runs it on wake.
# The script is copied out of the repo so switching branches can't break the job.
set -euo pipefail

LABEL="com.maddi97.orca-fork-sync"
BIN="$HOME/.local/bin/orca-fork-sync"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

mkdir -p "$(dirname "$BIN")" "$(dirname "$PLIST")"
install -m 755 "$(dirname "$0")/sync-upstream-release.sh" "$BIN"
install -m 755 "$(dirname "$0")/create-fix-workspace.sh" "$(dirname "$BIN")/create-fix-workspace.sh"

cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL (runs daily 09:00); logs: ~/Library/Logs/orca-fork-sync/sync.log"
