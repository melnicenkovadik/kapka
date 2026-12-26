#!/bin/bash
# Proves the engine and ios/AsrEngine.swift on this Mac with real speech from `say`: English, Ukrainian, live text, errors.
# Usage: scripts/check-mac.sh <work folder used with build-ios.sh> <folder with the downloaded .gz models>
set -euo pipefail
MODULE="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(cd "$1" && pwd)"
MODELS="$(cd "$2" && pwd)"
SRC="$(ls -d "$WORK"/tinyasr-*/ | head -1)"
RUN="$(mktemp -d)"
export PATH="$HOME/.cargo/bin:$PATH"

(cd "$SRC" && cargo build --release --features c-api)
printf 'module TinyASR { header "tinyasr.h" header "tinylid.h" export * }\n' > "$RUN/module.modulemap"
cp "$SRC"/include/*.h "$RUN/"
cp "$MODULE/scripts/check.swift" "$RUN/main.swift"
swiftc -O -I "$RUN" "$MODULE/ios/AsrEngine.swift" "$RUN/main.swift" "$SRC/target/release/libtinyasr.a" -lz -o "$RUN/check"

voice() { say -v '?' | grep "$1" | head -1 | sed -E 's/ +[a-z]{2}_[A-Z]{2} .*//'; }
say -v Samantha -o "$RUN/en.aiff" "Tomorrow at nine buy milk and bread, and on Friday at six call mom."
# The voice reads "п'ятницю" wrong ("татницю"), so the word is spelled the way it sounds.
say -v "$(voice uk_UA)" -o "$RUN/uk.aiff" "Завтра о дев'ятій купити молоко і хліб, а в пьятницю о шостій подзвонити мамі"
say -v "$(voice uk_UA)" -o "$RUN/uk-word.aiff" "Молоко"
# The hour of "half to seven" is said after its half: heard wrong without patches/half-hours.patch.
say -v "$(voice uk_UA)" -o "$RUN/uk-half.aiff" "Завтра о пів на сьому зустріч з братом"
say -v "$(voice ru_RU)" -o "$RUN/ru-half.aiff" "Завтра в половине седьмого встреча с братом"
say -v Samantha -o "$RUN/en-half.aiff" "Tomorrow at half past six meeting with my brother"
# So fast that the engine cannot tell the hour for sure.
say -v "$(voice ru_RU)" -r 260 -o "$RUN/ru-unsure.aiff" "Завтра без четверти шесть встреча с братом"
for name in en uk uk-word ru-unsure uk-half ru-half en-half; do
  afconvert -f WAVE -d LEI16@16000 -c 1 "$RUN/$name.aiff" "$RUN/$name.wav"
  afconvert -f m4af -d aac "$RUN/$name.aiff" "$RUN/$name.m4a"
done
afconvert -f WAVE -d LEI16@44100 -c 2 "$RUN/uk.aiff" "$RUN/uk-stereo.wav"
afconvert -f m4af -d aac "$RUN/uk-stereo.wav" "$RUN/uk-stereo.m4a"
swift - "$RUN/silence.wav" <<'S'
import AVFoundation
let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 48000)!
buffer.frameLength = 48000
try AVAudioFile(forWriting: URL(fileURLWithPath: CommandLine.arguments[1]), settings: format.settings, commonFormat: .pcmFormatInt16, interleaved: true).write(from: buffer)
S
"$RUN/check" "$MODELS" "$RUN"
