# kapka-asr

On-device speech recognition for iOS: a local Expo module around [tinyasr](https://github.com/dkaraush/tinyasr) (Rust, C API).
English, Ukrainian and Russian come in one model file of about 32 MB that the app downloads.

| File | What it is |
|---|---|
| `index.ts` | Typed API, error codes, `MODELS` with pinned links, sizes and checksums |
| `ios/AsrEngine.swift` | All the work: unpacking, sound decoding, recognition. No Expo in it |
| `ios/KapkaAsrModule.swift` | The Expo side: queue, cancel, promises, events |
| `ios/TinyASR.xcframework` | The engine, static, iPhone and Apple silicon simulator |
| `patches/` | What Kapka changes in the engine, see below |
| `scripts/build-ios.sh` | Rebuilds the xcframework from the pinned commit with the patches on top |
| `scripts/check-mac.sh` | Runs `AsrEngine.swift` on a Mac against real speech |

## Use

```ts
import { asrErrorCode, isAvailable, kapkaAsr, MODELS } from "@modules/kapka-asr";

// Both downloads go to one folder under their own names, then the other paths are found by themselves.
const { text, segments } = await kapkaAsr.transcribeFile(modelUri, recordingUri, { language: "uk" });
```

- Always download `en-ru-uk` and `silero_vad`. The engine does not start without the second one.
- Pass `language`. The engine takes exactly one and never guesses. To leave it out, also download `tinylid`.
- `mayDiffer: true` says that nobody chose the language: with `tinylid` in the folder another one is taken when it is heard for sure.
- Check `sha256` of the download before use (`kapkaNative.sha256` does it).
- The engine reads raw files only. The first call unpacks `x.gz` to `x` beside it, or call `unpackModel` right after the
  download; the `.gz` can then be deleted. The unpacked file is marked as not for backup.
- Any sound iOS can open works (wav, m4a), at any rate, mono or stereo.
- An hour in a saved recording that could not be told for sure has a mark after it: `Завтра о 1:30 (?) зустріч`. The best guess
  stands there, and the app has to ask. Live text never has the mark.
- Silence rejects with `ERR_ASR_NO_SPEECH`, never an empty text. `cancel()` stops everything called before it, running or
  waiting.
- Live text: `startStream`, then `feed` with 16 kHz mono `Float32Array` pieces, `onPartial` events, `finishStream`.
  The module does not open the microphone. Files and live recognition share one queue.
- Out of memory: iOS gives no way to survive a failed allocation inside the engine, so free memory is checked before the
  model loads (180 MB).
- One very short word on its own is sometimes not heard (`ERR_ASR_NO_SPEECH`).

## Add to the app

1. Nothing in `package.json` or `app.config.ts`: Expo finds modules in `modules/` by itself.
2. `cd ios && LANG=en_US.UTF-8 pod install` (or `npm run prebuild:ios`), then a new native build.
3. No linker flags and no Podfile changes. The podspec brings the xcframework, `libz` and `AVFoundation`.
4. No new Info.plist keys. `NSMicrophoneUsageDescription`, needed to record, is already there.
   `NSSpeechRecognitionUsageDescription` is for Apple's recognizer only.
5. The simulator part is arm64 only. Build with `ONLY_ACTIVE_ARCH=YES`, as `scripts/run-sim.sh` does.

Lowest iOS: 16.4, the same as the app (`MIN_IOS` in `build-ios.sh`).

## Rebuild the engine

```bash
modules/kapka-asr/scripts/build-ios.sh ~/tinyasr-work
modules/kapka-asr/scripts/check-mac.sh ~/tinyasr-work <folder with the three .gz files from MODELS>
```

Needs Xcode and rustup. Upstream commit: `39021c5372df3d311c9968583c60331e03ab097b` (23 December 2026), API version 10.
To update, change `COMMIT` in the script and `REVISION`, sizes and checksums in `index.ts` together: the engine and the
model format change together. The patches have to apply to the new commit, or the script stops.

### What is changed in the engine

`patches/half-hours.patch`, 24 December 2026: a new file `src/times.rs` and its calls. The model writes the digits of an hour
from left to right as it hears them, but "пів на сьому" and "half past six" name the hour and the half in another order, so it guessed.
For recordings in English, Ukrainian and Russian every written `H:MM` is now compared once more with the sound against the ways to say an hour in words:
the best one is written, and a word gets `"unsure": true` in the JSON when no reading wins clearly. The C API is the same, live
recognition is not changed. It costs about 0.45 s of a Mac's time for every hour
that is named, and up to 48 MB more memory at the peak (three minutes with 70 hours in them).

## Licences

- tinyasr, code and models: GPL-3.0-or-later, text in `ios/TinyASR.xcframework/LICENSE`. This module is under the same
  licence, and an app that ships it has to publish its source. The engine here is changed by Kapka, see above, and the changes
  are under the same licence.
- The models were trained mainly on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (ESPnet), CC BY 3.0.
- Voice activity detection: [Silero VAD](https://github.com/snakers4/silero-vad), MIT.

The app should show these three on its licences screen.
