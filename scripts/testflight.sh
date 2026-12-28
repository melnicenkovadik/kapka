#!/usr/bin/env bash
# Signed archive for the App Store, and its upload to TestFlight.
# Usage: EXPO_PUBLIC_RC_IOS_KEY=... ASC_KEY_ID=... ASC_ISSUER_ID=... bash scripts/testflight.sh archive
#        ... bash scripts/testflight.sh upload      sends the .ipa made by "archive"
# The key itself stays in ~/.appstoreconnect/private_keys/AuthKey_<id>.p8, outside the repository.
set -euo pipefail
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
cd "$(dirname "$0")/.."
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}"
# The address of a site under development stays out: the app has the real one inside. Made-up notes and the "Developer" page stay out, see src/qa/README.md.
unset EXPO_PUBLIC_QA EXPO_PUBLIC_API_URL
# The way through the internet while the model downloads, SPEC 24.15. BRIDGE= builds without it.
BRIDGE="${BRIDGE-https://kapka-nu.vercel.app}"; export EXPO_PUBLIC_BRIDGE_URL="$BRIDGE"
KEY="$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8"
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
OUT=.tmp-run/testflight
if [ "${1:-}" = upload ]; then
  xcrun altool --upload-app -t ios -f "$OUT/Kapka.ipa" --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
  exit
fi
# Without the public key of RevenueCat the app would quietly use its test store and give Pro away.
case "${EXPO_PUBLIC_RC_IOS_KEY:-}" in appl_?*) ;; *) echo "Set EXPO_PUBLIC_RC_IOS_KEY to the public App Store key of RevenueCat (appl_...)" >&2; exit 1 ;; esac
export EXPO_PUBLIC_RC_IOS_KEY
node scripts/check-downloads.mjs
mkdir -p "$OUT"
# The number lives in app.config.ts and reaches the ios folder only through prebuild.
WANT=$(sed -nE 's/.*buildNumber: "([0-9]+)".*/\1/p' app.config.ts); HAVE=$(/usr/libexec/PlistBuddy -c "Print CFBundleVersion" ios/Kapka/Info.plist)
[ "$WANT" = "$HAVE" ] || { echo "app.config.ts says build $WANT, the ios folder has $HAVE: run npm run prebuild:ios" >&2; exit 1; }
xcodebuild archive -workspace ios/Kapka.xcworkspace -scheme Kapka -configuration Release -destination generic/platform=iOS \
  -archivePath "$OUT/Kapka.xcarchive" CODE_SIGNING_ALLOWED=NO > "$OUT/archive.log" 2>&1 || { grep -E "error:|FAILED" "$OUT/archive.log" | head -20; exit 1; }
# WHY: signing while archiving asks for a development profile, and Apple gives none to a team without a registered phone.
# A local signature only carries the entitlements; the export below replaces it with the store one.
APP="$OUT/Kapka.xcarchive/Products/Applications/Kapka.app"
bash scripts/no-qa.sh "$APP"
# EXPO_PUBLIC_FRESH=1 makes a build for TestFlight only, see `asNew` in src/services/store.ts. It must never reach the App Store.
if grep -aqF fresh_restored "$APP/main.jsbundle"; then HAS_FRESH=1; else HAS_FRESH=; fi
[ "$HAS_FRESH" = "${EXPO_PUBLIC_FRESH:-}" ] || { echo "EXPO_PUBLIC_FRESH is '${EXPO_PUBLIC_FRESH:-}', and the bundle says '$HAS_FRESH': clear the Metro cache" >&2; exit 1; }
# WHY look inside: a variable that does not reach the bundle leaves no error, only the test store.
grep -aqF "$EXPO_PUBLIC_RC_IOS_KEY" "$APP/main.jsbundle" || { echo "The RevenueCat key is not in the app" >&2; exit 1; }
[ -z "$BRIDGE" ] || grep -aqE "bridge/" "$APP/main.jsbundle" || { echo "The bridge is not in the app" >&2; exit 1; }
! grep -aqE "https?://localhost:3210" "$APP/main.jsbundle" || { echo "The app points at localhost" >&2; exit 1; }
find "$APP/Frameworks" -maxdepth 1 -name "*.framework" -exec codesign -f -s - {} \;
for NAME in ExpoWidgetsTarget expo-sharing-extension; do
  codesign -f -s - --entitlements "ios/$NAME/$NAME.entitlements" "$APP/PlugIns/$NAME.appex"
done
codesign -f -s - --entitlements ios/Kapka/Kapka.entitlements "$APP"
cat > "$OUT/export.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>destination</key><string>export</string><key>signingStyle</key><string>automatic</string><key>teamID</key><string>TJJ9XN7P7R</string><key>manageAppVersionAndBuildNumber</key><false/></dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$OUT/Kapka.xcarchive" -exportPath "$OUT" -exportOptionsPlist "$OUT/export.plist" "${AUTH[@]}" > "$OUT/export.log" 2>&1 || { grep -E "error" "$OUT/export.log" | head -20; exit 1; }
echo "Ready: $OUT/Kapka.ipa"
