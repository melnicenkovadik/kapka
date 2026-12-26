#!/bin/bash
# Rebuilds ios/TinyASR.xcframework from the pinned upstream commit with our patches on top.
# Needs Xcode and rustup. Usage: scripts/build-ios.sh [work folder]
set -euo pipefail

REPO=https://github.com/dkaraush/tinyasr
COMMIT=39021c5372df3d311c9968583c60331e03ab097b
MIN_IOS=16.4

MODULE="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
SRC="$WORK/tinyasr-$COMMIT"
OUT="$WORK/out"
export PATH="$HOME/.cargo/bin:$PATH" IPHONEOS_DEPLOYMENT_TARGET=$MIN_IOS

if [ ! -f "$SRC/Cargo.toml" ]; then
  # The whole repository is over 2 GB of models; only the sources are fetched.
  rm -rf "$SRC"
  git init -q "$SRC"
  git -C "$SRC" remote add origin "$REPO"
  git -C "$SRC" sparse-checkout set --no-cone /Cargo.toml /LICENSE /README.md /src/ /include/
  git -C "$SRC" fetch -q --depth 1 --filter=blob:none origin "$COMMIT"
fi
# Every time from clean sources: a work folder from before a patch would quietly give an engine without it.
git -C "$SRC" checkout -qf "$COMMIT"
git -C "$SRC" clean -fdq src
git -C "$SRC" apply "$MODULE"/patches/*.patch

rustup target add aarch64-apple-ios aarch64-apple-ios-sim
rm -rf "$OUT"

slice() { # rust target, ld platform, sdk, plist platform
  local lib="$SRC/target/$1/release/libtinyasr.a" fw="$OUT/$1/TinyASR.framework" sdk
  sdk="$(xcrun --sdk "$3" --show-sdk-version)"
  (cd "$SRC" && cargo build --release --features c-api --target "$1")
  mkdir -p "$fw/Headers" "$fw/Modules"

  # One object with only the C API visible: Rust's own symbols cannot clash with another Rust library in the app,
  # and without the compiler's bitcode it is about ten times smaller.
  local keep=()
  while read -r symbol; do keep+=(-u "$symbol"); done \
    < <(nm --no-llvm-bc -gU "$lib" 2>/dev/null | awk '$3 ~ /^_tiny(asr|lid)_/ {print $3}' | sort -u)
  [ "${#keep[@]}" -gt 0 ] || { echo "no C API in $lib" >&2; exit 1; }
  xcrun ld -r -arch arm64 -platform_version "$2" "$MIN_IOS" "$sdk" "${keep[@]}" "$lib" \
    -exported_symbol '_tinyasr_*' -exported_symbol '_tinylid_*' -S -x -bitcode_process_mode strip -o "$OUT/$1/tinyasr.o"
  xcrun libtool -static -o "$fw/TinyASR" "$OUT/$1/tinyasr.o"

  cp "$SRC/include/tinyasr.h" "$SRC/include/tinylid.h" "$fw/Headers/"
  cat > "$fw/Modules/module.modulemap" <<'MAP'
framework module TinyASR {
  header "tinyasr.h"
  header "tinylid.h"
  export *
}
MAP
  cat > "$fw/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>TinyASR</string>
  <key>CFBundleIdentifier</key><string>app.kapka.tinyasr</string>
  <key>CFBundleName</key><string>TinyASR</string>
  <key>CFBundlePackageType</key><string>FMWK</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleSupportedPlatforms</key><array><string>$4</string></array>
  <key>MinimumOSVersion</key><string>$MIN_IOS</string>
</dict>
</plist>
PLIST
}

slice aarch64-apple-ios ios iphoneos iPhoneOS
slice aarch64-apple-ios-sim ios-simulator iphonesimulator iPhoneSimulator

xcodebuild -create-xcframework \
  -framework "$OUT/aarch64-apple-ios/TinyASR.framework" \
  -framework "$OUT/aarch64-apple-ios-sim/TinyASR.framework" \
  -output "$OUT/TinyASR.xcframework"
cp "$SRC/LICENSE" "$OUT/TinyASR.xcframework/LICENSE"
{
  echo "$REPO $COMMIT"
  echo "Changed by Kapka, 24 December 2026: patches/half-hours.patch in modules/kapka-asr (src/times.rs and its callers)."
} > "$OUT/TinyASR.xcframework/UPSTREAM"

rm -rf "$MODULE/ios/TinyASR.xcframework"
cp -R "$OUT/TinyASR.xcframework" "$MODULE/ios/TinyASR.xcframework"
du -sh "$MODULE"/ios/TinyASR.xcframework/*/
