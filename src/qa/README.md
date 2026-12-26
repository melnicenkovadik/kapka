# Only for tests and filming

Made-up notes, scripted speech and the "Developer" page. Nothing from here gets into a build for people.

- `scripts/run-sim.sh` sets `EXPO_PUBLIC_QA=1`, and the simulator has all of it. In a development build it is always there.
- `scripts/testflight.sh` does not set it, and refuses to go on when a made-up text is found in the finished app.
- Load this folder only as `src/app/settings/developer.tsx` and `src/services/speech.ts` do: `require` behind the condition written out in full. An `import` would bring it into every build; ESLint forbids it.
