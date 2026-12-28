# Kapka

Notes and a planner for iPhone. Say or type a note, and it lands in the right folder with its reminders. A small slime grows as you keep notes.

Site: https://kapka-nu.vercel.app

Notes stay in SQLite on the phone, speech is recognised on the phone, and there is no account. The language model runs on the phone too, with one exception: in the first 7 days of Kapka Pro, and only after you agree, a note is sent through our server to OpenAI to be sorted or edited. Our server does not store or log the text. With your own OpenAI key, the text goes straight from the phone to OpenAI.

This repository is the source of the app in the App Store. Each release has a tag. The site is not a part of it.

## Run it in the simulator

Needs a Mac with Apple silicon, Xcode and Node 24.

```bash
npm install
npm run prebuild:ios
SIM="iPhone 17" npm run ios:sim
```

The last command makes a build that works without Metro, installs it and opens it. The first build is long. The log is in `.tmp-run/xcode.log`.

No keys are needed. Without `EXPO_PUBLIC_BRIDGE_URL` the way through our server is off. Without a store key the purchases go through a test store inside the app. The simulator has no real speech recognition: the recording screen shows a prepared text and says so. Made-up notes: Settings, For the developer.

## Develop

| Command | What it does |
|---|---|
| `npm start` | Metro for a debug build |
| `npm run verify` | types, linter, tests |
| `npm run prebuild:ios` | makes the `ios` folder again after a change of plugins or native modules |
| `bash scripts/testflight.sh archive` | signed archive; the variables it needs are named at the top of the script |

## Where things are

| Folder | What is inside |
|---|---|
| `src/app` | screens (expo-router) |
| `src/features`, `src/ui` | parts of screens, shared elements |
| `src/services` | recording, transcription, sorting, reminders, calendar, purchases, backups |
| `src/db` | SQLite: notes, folders, reminders, settings |
| `src/lib` | plain logic with tests: dates, levels, simple rules |
| `src/kapka-ai` | requests to OpenAI with the user's own key |
| `src/services/bridge.ts` | the first 7 days through our server |
| `src/i18n` | seven languages |
| `src/widgets` | widgets |
| `modules/kapka-native` | Swift: text in photos, translation, downloads in the background |
| `modules/kapka-asr` | speech recognition on the phone (tinyasr), with our changes and the script that rebuilds the engine |
| `plugins` | changes applied during `prebuild` |
| `eval` | made-up texts that check the rules and the models. Some comments name reports in `qa`, which are not published |

## Licence

GPL-3.0-or-later, see `LICENSE`.

- Speech engine: [tinyasr](https://github.com/dkaraush/tinyasr) by Dmytro Karaush, GPL-3.0-or-later. Exact commit, our patch and the build script: `modules/kapka-asr/README.md`.
- Icons: [Phosphor](https://phosphoricons.com), MIT, see `LICENSE-phosphor.txt`.

There are no env files or keys in this repository, and none may be added.
