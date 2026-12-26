#!/bin/bash
# Checks how well the rules, the phone models and OpenAI find plans, folders and tags in eval/corpus.ts.
# Models: .tmp-run/models/<name>.gguf. Names after the command run only those engines.
# REPLAY=1 scores the recorded answers of the last run again, without models: for changes in the code after them.
# OPENAI_API_KEY in the environment of this command adds OpenAI; it is written nowhere.
set -euo pipefail
cd "$(dirname "$0")/.."
export LLAMA_SERVER="${LLAMA_SERVER:-$(ls -d "$HOME"/.lmstudio/extensions/backends/llama.cpp-mac-arm64-apple-metal*/llama-server | sort -V | tail -1)}"
# TIDY=1 checks "Tidy up" instead: eval/tidy.ts, five runs for each phone model and language.
# EDIT=1 checks "Clean up": eval/edit.ts, the strong model on dictated notes.
# TITLE=1 checks names of notes about several days: eval/title.ts.
# NAMES=1 checks names of notes for empty words and length: eval/names.ts.
# TAGS=1 checks tags on forty texts outside the corpus: eval/tags.ts.
# INVENT=1 checks names and tags for words that nobody said: eval/invent.ts, five runs.
# VOICE=1 checks what of the things the buttons do can be said: eval/voice.ts.
# SUGGEST=1 checks "Suggest folders" on thirty mixed notes, with an OpenAI key: eval/suggest.ts.
# ASK=1 checks "Ask Kapka" over all notes: eval/ask.ts.
# ABSENT="one two" checks it on topics that the notes do not have: eval/absent.ts.
# TOLD=1 prints names of notes that tell about something, in four languages: eval/told.ts.
# TIMES=1 checks days and hours in hard texts by the rules alone: eval/times.ts. With LANGS="it es fr de" the texts are in these languages.
WHAT="${TIDY:+tidy}${EDIT:+edit}${TITLE:+title}${NAMES:+names}${TAGS:+tags}${INVENT:+invent}${VOICE:+voice}${SUGGEST:+suggest}${TIMES:+times}${TOLD:+told}${ASK:+ask}${ABSENT:+absent}"; WHAT="${WHAT:-run}"
npx rolldown "eval/$WHAT.ts" --platform node --format esm --file ".tmp-run/eval-$WHAT.mjs" --log-level silent
TZ=Europe/Kyiv node ".tmp-run/eval-$WHAT.mjs" "$@"
