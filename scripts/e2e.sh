#!/usr/bin/env bash
# Flows on the emulator with Maestro: import, lift restriction, control mode, help, backup (export, restore), delete,
# then importing on the day of travel (question, day-of-travel card, evidence reminder) and typing a ticket in.
# Usage: npm run e2e -- <ticket PDF> <day of travel YYYY-MM-DD>
# Requirements: running emulator with the app installed, `adb root` possible (emulator without Play Store),
# Maestro under ~/.maestro (or path in $MAESTRO). Warning: deletes the app data on the emulator.
set -euo pipefail

# Default: the invented test ticket (fixtures/test-ticket.pdf, IC 2012 on 2027-03-03).
PDF=${1:-fixtures/test-ticket.pdf}
TRAVEL_DATE=${2:-2027-03-03}
MAESTRO=${MAESTRO:-$HOME/.maestro/maestro/bin/maestro}
APP=io.github.pluszwanzig.app
DL=/sdcard/Download
TICKET_FILE=e2e-ticket.pdf
BACKUP_FILE=e2e-backup.plus20
# Only a test password for the emulator, not a real secret.
BACKUP_PASSWORD=e2e-Testpasswort

# No usage statistics and no update check: Maestro contacts its vendor otherwise.
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DISABLE_UPDATE_CHECK=true

# On failures Maestro saves screenshots that show the ticket: keep them only temporarily, delete afterwards.
DEBUG_DIR=$(mktemp -d)

cleanup() {
  rm -rf "$DEBUG_DIR"
  adb shell rm -f "$DL/$TICKET_FILE" "$DL/$BACKUP_FILE" || true
  adb shell settings put global auto_time 1 || true
}
trap cleanup EXIT

run() {
  "$MAESTRO" test --debug-output "$DEBUG_DIR" \
    -e TICKET_FILE="$TICKET_FILE" -e BACKUP_FILE="$BACKUP_FILE" -e BACKUP_PASSWORD="$BACKUP_PASSWORD" \
    ".maestro/$1.yaml"
}

adb root >/dev/null
adb wait-for-device

# Gesture navigation: the app draws edge to edge, and Maestro counts elements behind a three-button bar
# as visible; a tap there would hit Home or Back. With gestures, taps at the lower edge reach the app.
adb shell cmd overlay enable com.android.internal.systemui.navbar.gestural
sleep 3
adb push "$PDF" "$DL/$TICKET_FILE" >/dev/null

# Every flow runs at a fixed time, so the result does not depend on today's date.
clock() {
  adb shell settings put global auto_time 0
  adb shell date "$(date -d "$1 10:00" +%m%d%H%M%Y.%S)" >/dev/null
}

# The day before travel: the journey is still ahead, no question.
clock "$TRAVEL_DATE -1 day"
run import

# Lifting the restriction only works within the validity: the day of travel, 10:00.
clock "$TRAVEL_DATE"
run release

run control
run help
run backup-export

# Put the backup file from the app's cache into Downloads (like a new phone receiving the file).
adb shell "cp /data/user/0/$APP/cache/backup/*.plus20 $DL/$BACKUP_FILE"
run wipe
run backup-restore

run delete
left=$(adb shell "find /data/user/0/$APP/files/tickets /data/user/0/$APP/files/evidence -type f 2>/dev/null | wc -l" | tr -d '\r')
if [ "$left" != 0 ]; then
  echo "After deleting, $left files are still in the app folder." >&2
  exit 1
fi

# Day of travel: the app asks when adding; "yes" with delay, "no" with the day-of-travel card; typing in.
run import-lifted
run import-due
run manual
adb shell settings put global auto_time 1

echo "All flows passed."
