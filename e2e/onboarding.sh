#!/usr/bin/env bash
#
# End-to-end onboarding flow, driven through the iOS simulator's accessibility
# tree with AXe for input and a small a11y-tree reader for waits and assertions.
#
# This complements maestro/enabled-path-smoke.yaml rather than replacing it.
# Maestro drives the same happy path; this one adds a read-back assertion on the
# typed ritual name and a double-tap of the terminal control. See the note at
# step 3 for what that double-tap does and does not prove.
#
# Every selector below is an accessibilityLabel declared in source. That is the
# contract from context/decisions/018-explicit-accessibility-on-every-touchable.md:
# the labels are the test selectors, so a label change breaks this loudly rather
# than silently matching different text.
#
# Interaction goes through AXe, which matches AXLabel directly. Waits and counts
# go through lib/a11y.py rather than xcui, because xcui keys on AXUniqueId and
# this app sets no testIDs — every AXUniqueId in the tree is null. Reading the
# labels the app already declares beats adding test-only props to shipping code.
#
# Usage:
#   e2e/onboarding.sh [--udid <simulator-udid>] [--app <path/to/App.app>]
#
# Requires a booted simulator and a simulator build. Neither is created here —
# see the README note at the bottom of this file.

set -euo pipefail

A11Y="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/a11y.py"
BUNDLE_ID="com.feelingmindful.simplerituals"
RITUAL_NAME="Morning walk"
UDID=""
APP_PATH=""
ARTIFACTS="${ARTIFACTS:-/tmp/simplerituals-e2e}"

while [ $# -gt 0 ]; do
  case "$1" in
    --udid) UDID="$2"; shift 2 ;;
    --app)  APP_PATH="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$UDID" ]; then
  UDID=$(xcrun simctl list devices booted -j | python3 -c '
import json,sys
for runtime in json.load(sys.stdin)["devices"].values():
    for d in runtime:
        if d.get("state") == "Booted":
            print(d["udid"]); raise SystemExit
raise SystemExit(1)') || {
    echo "FAIL: no booted simulator — run: xcrun simctl boot <udid>" >&2
    exit 1
  }
fi

# A shut-down simulator otherwise surfaces as a bare "install failed", which
# sends you looking at the build rather than the device.
xcrun simctl list devices booted 2>/dev/null | grep -q "$UDID" || {
  echo "FAIL: simulator $UDID is not booted — run: xcrun simctl boot $UDID" >&2
  exit 1
}

mkdir -p "$ARTIFACTS"
step=0

shot() {  # capture on every step, so a failure has a visual trail
  step=$((step + 1))
  axe screenshot --udid "$UDID" --output "$ARTIFACTS/$(printf '%02d' $step)-$1.png" >/dev/null 2>&1 || true
}

fail() {
  echo "FAIL: $*" >&2
  shot "failure"
  echo "  artifacts: $ARTIFACTS" >&2
  exit 1
}

tap_label() {  # AXe matches AXLabel directly and can wait for it itself
  axe tap --label "$1" --udid "$UDID" --wait-timeout 15 >/dev/null \
    || fail "could not tap: $1"
}

expect_label() {
  python3 "$A11Y" wait "$1" --udid "$UDID" --timeout 15 || fail "expected on screen but missing: $1"
}

count_label() {
  python3 "$A11Y" count "$1" --udid "$UDID"
}

echo "simulator: $UDID"
echo "artifacts: $ARTIFACTS"

# ---------------------------------------------------------------------------
# Fresh install. Onboarding only runs once per install (markOnboardingComplete
# writes to AsyncStorage), so a reinstall is the only honest way to replay it.
# ---------------------------------------------------------------------------
# Resolve the newest simulator build unless told otherwise. This must be the
# BUILD PRODUCT, never the installed container under
# .../Devices/<udid>/data/Containers/... — uninstalling deletes that, so the
# reinstall one line later would have nothing left to copy from.
if [ -z "$APP_PATH" ]; then
  # Deliberately not `ls`: this shell exports CLICOLOR_FORCE=1, so `ls` emits
  # ANSI escapes even through a pipe and they end up inside the path.
  APP_PATH=$(
    for candidate in "$HOME"/Library/Developer/Xcode/DerivedData/*/Build/Products/Release-iphonesimulator/*.app; do
      [ -d "$candidate" ] && printf '%s\t%s\n' "$(stat -f %m "$candidate")" "$candidate"
    done | sort -rn | head -1 | cut -f2-
  ) || true
  [ -n "$APP_PATH" ] || fail "no Release simulator build found — run: SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:ios --configuration Release --device $UDID"
  echo "==> resolved build: $APP_PATH"
fi

case "$APP_PATH" in
  *"/data/Containers/"*)
    fail "that path is the installed container, not a build product — uninstalling deletes it. Omit --app to auto-resolve." ;;
esac

echo "==> reinstalling $APP_PATH"
xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl install "$UDID" "$APP_PATH" || fail "install failed"

xcrun simctl launch "$UDID" "$BUNDLE_ID" >/dev/null
shot "launched"

# ---------------------------------------------------------------------------
# Step 0 — welcome
# ---------------------------------------------------------------------------
echo "==> step 0: welcome"
expect_label "One small ritual"
shot "welcome"
tap_label "Begin with one ritual"

# ---------------------------------------------------------------------------
# Step 1 — choose. Packs are flag-off (app.json extra.features.packs), so the
# personal-ritual card is the only path offered here.
# ---------------------------------------------------------------------------
echo "==> step 1: create a personal ritual"
tap_label "Create one personal ritual"
tap_label "Ritual name"
# Typed through `batch --type-chunk-size 1`, not `axe type`. Plain `axe type`
# outruns the RN TextInput: "E2E Onboarding Ritual" landed as "E2E onbo",
# truncated and with the capitals dropped. `axe type` exposes no timing controls;
# batch does.
axe batch --udid "$UDID" --type-chunk-size 1 --step "type '$RITUAL_NAME'" >/dev/null \
  || fail "could not type the ritual name"

# Read back what actually landed, and adopt it as the name for every assertion
# after this point.
#
# AXe's HID typing is not reliably ordered against a React Native TextInput. Both
# submission modes were measured: chunked (--type-chunk-size 1) produced
# "E2E onbo" from "E2E Onboarding Ritual" on one run and "EE Onboarding Ritual2"
# on another; composite scrambled it too. Clearing the field with keycode-42
# backspaces did not clear it either, so retry-in-place just accumulates text.
#
# This script exists to prove onboarding completes with exactly one ritual, not
# to prove AXe types accurately. So a mangled name is reported and then used
# as-is, rather than failing a run for a defect in the test harness. An empty
# field is still a hard failure — that means the tap never focused the input.
# `set -e` kills the script on a failing command substitution, so the explicit
# check below would never run without this `|| fail`. a11y.py exits 2 when AXe
# itself broke and 1 when the element is simply absent — both are worth saying
# out loud rather than dying silently mid-script.
typed=$(python3 "$A11Y" value "Ritual name" --udid "$UDID") \
  || fail "could not read the name field — see the a11y.py message above"
[ -n "$typed" ] || fail "the name field is empty — the tap did not focus it"
if [ "$typed" != "$RITUAL_NAME" ]; then
  echo "    note: typed as '$typed', not '$RITUAL_NAME' — AXe reordered characters; continuing with what landed"
  RITUAL_NAME="$typed"
fi
shot "named"
tap_label "Save ritual"

# ---------------------------------------------------------------------------
# Step 2 — preview. Saving advances here on its own.
# ---------------------------------------------------------------------------
echo "==> step 2: preview"
expect_label "$RITUAL_NAME"
shot "preview"
tap_label "This feels right"

# ---------------------------------------------------------------------------
# Step 3 — reminders, and the reason this script exists.
#
# Both terminal controls stay live while the notification prompt is up. Before
# the useSubmitGuard fix, tapping the primary and then immediately the secondary
# ran completion twice — and completion is not idempotent, because addRitual
# mints a fresh id and appends. Two taps therefore produced two rituals.
# ---------------------------------------------------------------------------
echo "==> step 3: reminders, double-tapping the terminal control"
expect_label "Allow gentle nudges"
shot "reminders"

# Two taps on the secondary control, in one HID session.
#
# Read what this does and does not establish, because the difference was
# measured rather than assumed.
#
# It does NOT reproduce the double-submission race. That was verified against a
# build with the useSubmitGuard claim removed: this flow still ended with exactly
# one ritual, and so did a variant firing two raw coordinate taps with no element
# lookup between them — the fastest AXe can go. The first tap's completion
# unmounts the view before a second can land, so the race is not reachable at UI
# automation timing. The guard is justified by useSubmitGuard.test.ts, which
# proves the ref-versus-state distinction at the function level; it is not
# justified by this script.
#
# What this DOES establish is that a user who double-taps the terminal control
# still lands on Today with one ritual rather than two or a broken state — worth
# asserting, just not the same claim.
#
# Also learned here: tapping "Allow gentle nudges" first does not work. It raises
# the iOS notification permission sheet, a system modal that covers the app, so
# the follow-up tap hits Allow/Don't Allow instead of the app's own button.
axe batch --udid "$UDID" \
  --step "tap --label 'Skip reminders and open Today'" \
  --step "tap --label 'Skip reminders and open Today'" \
  >/dev/null || fail "double-tap batch failed"

# Defensive: if a permission sheet ever does appear, clear it so the run does not
# stall behind system UI.
#
# The deny button's label is not hard-coded. It carries a typographic apostrophe
# ("Don’t Allow", U+2019) rather than an ASCII one, and iOS localises it, so a
# literal match is wrong on any non-English simulator and brittle even on this
# one. Read the actual label off the sheet and tap that.
if [ "$(python3 "$A11Y" count "Would Like to Send You Notifications" --udid "$UDID" || echo 0)" != "0" ]; then
  deny=$(python3 "$A11Y" deny-label --udid "$UDID" || true)
  if [ -n "$deny" ]; then
    echo "    clearing permission sheet via '$deny'"
    axe tap --label "$deny" --udid "$UDID" --wait-timeout 5 >/dev/null 2>&1 || true
  fi
fi

# ---------------------------------------------------------------------------
# Today — exactly one ritual, named what we typed.
# ---------------------------------------------------------------------------
echo "==> today: expecting exactly one ritual"
expect_label "View details for $RITUAL_NAME"
shot "today"

rows=$(count_label "View details for $RITUAL_NAME") \
  || fail "could not read the ritual list — see the a11y.py message above"
echo "    rows named '$RITUAL_NAME': $rows"
[ "$rows" = "1" ] \
  || fail "expected exactly 1 '$RITUAL_NAME' row, saw $rows — more than one means completion ran twice"

echo
echo "PASS — onboarding completed once, with one ritual."
echo "artifacts: $ARTIFACTS"

# ---------------------------------------------------------------------------
# Notes
#
# * Needs a RELEASE simulator build:
#     SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:ios --configuration Release --device <udid>
#
#   Release specifically, for two reasons. A Debug build launches the
#   expo-dev-client launcher rather than the app — it asks to pick a development
#   server, then shows its own first-run tutorial, and scripting past that chrome
#   means depending on dev-client internals that move between SDK versions.
#   Release also bundles the JS, so the run needs no Metro process alive.
#
#   SENTRY_DISABLE_AUTO_UPLOAD is required because eas.json sets it per profile
#   and a local build inherits nothing from EAS; without it the Sentry phase
#   fails the build after compiling everything.
#
# * Every run creates a real anonymous Firebase account in goodparts-prod, since
#   onboarding authenticates for real. They look like the existing single-session
#   dev accounts. Prune them if the project ever gains real users.
# ---------------------------------------------------------------------------
