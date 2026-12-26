#!/usr/bin/env bash
# Builds a standalone (no Metro) Release app and launches it in the simulator.
# Usage: npm run ios:sim            uses the "Kapka QA" simulator
#        SIM="iPhone 17" npm run ios:sim
set -euo pipefail
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
cd "$(dirname "$0")/.."
SIM="${SIM:-Kapka QA}"
# Made-up notes and scripted speech, see src/qa/README.md.
export EXPO_PUBLIC_QA=1
UDID=$(xcrun simctl list devices available | grep -F "    $SIM (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
if [ -z "$UDID" ]; then echo "Simulator \"$SIM\" not found. Set SIM to one of: xcrun simctl list devices" >&2; exit 1; fi
[ -d node_modules ] || npm ci
[ -d ios ] || npx expo prebuild -p ios
mkdir -p .tmp-run
echo "Building Kapka (log: .tmp-run/xcode.log)..."
xcodebuild -workspace ios/Kapka.xcworkspace -scheme Kapka -configuration Release -sdk iphonesimulator \
  -destination "id=$UDID" -derivedDataPath build ONLY_ACTIVE_ARCH=YES > .tmp-run/xcode.log 2>&1 \
  || { grep -E "error:|FAILED" .tmp-run/xcode.log | head -20; exit 1; }
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" > /dev/null
xcrun simctl install "$UDID" build/Build/Products/Release-iphonesimulator/Kapka.app
xcrun simctl terminate "$UDID" com.kapka.app 2>/dev/null || true
xcrun simctl launch "$UDID" com.kapka.app
[ "${OPEN:-1}" = 1 ] && open -a Simulator
echo "Done."
