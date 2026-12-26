#!/usr/bin/env bash
# Fails when something from src/qa got into a finished app: scripts/no-qa.sh <Kapka.app>
# Every made-up text stands next to its translations (in src/qa/samples the English text is the key), so looking for the English half is enough (Hermes keeps Cyrillic as UTF-16).
set -euo pipefail
[ -s "$1/main.jsbundle" ] || { echo "No main.jsbundle in $1" >&2; exit 1; }
FOUND=$(LC_ALL=C grep -aoE "Grandma's borscht|Pancake recipe|Water the plants|[Bb]uy cat food|buy milk and bread, and on Friday|Fill for the shoot" "$1/main.jsbundle" | sort -u || true)
FOUND="$FOUND$(find "$1" -path '*demo*' -name '*.png')"
[ -z "$FOUND" ] || { printf 'Test data from src/qa is in the app:\n%s\n' "$FOUND" >&2; exit 1; }
echo "No test data in the app"
