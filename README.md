# Simple Rituals

Copyright (C) 2026 Nick Prokesch. Licensed under the GNU Affero General Public License v3.0 only.

Simple Rituals is a habit app for iPhone (with an Android build config) made with Expo and React Native. The day is split into
morning, afternoon and evening, each holding a short list of rituals grouped as Must, Should,
Could and Won't. Rituals can be written by hand or adopted from curated sets, and a month calendar
and a five-week view show which days were kept. People start without an account (anonymous
Firebase sign-in) and can later link Sign in with Apple or Google. Reminders are local
notifications scheduled on the device.

Stack: Expo SDK 57, React Native 0.86, React 19, TypeScript, Zustand, Firebase (Auth and
Firestore), RevenueCat, Sentry and PostHog. A Supabase backend exists behind a flag and is kept out
of production builds.

`context/` holds the Context Mesh: product intent, numbered decisions and code patterns. Start with
`context/intent/project-intent.md`. `AGENTS.md` is the working guide for this repo and `SPEC.md` is
the release spec.

## Related repositories

This app was developed in a monorepo, which has been split into these repos:

- `goodparts`: the GoodParts mobile app. Simple Rituals keeps its own copy of the GoodParts Sentry
  scrubber; a parity test compares the two when a `goodparts` checkout sits beside this one.
- `goodparts-web`: the GoodParts web app.
- `goodparts-backend`: the backend services. It holds the Firebase Cloud Function and Firestore rules this
  app depends on, and `packages/test-lab-device`, which `src/observability/testLabDevice.ts` is a
  copy of.
- `becomingone`: the BecomingOne meditation app.
- `simplerituals`: this repo.
- `roster`: Roster, a personal relationship tracker app.

## Setup and tests

Node `^22.22.2 || ^24.15.0` (see `package.json` engines; `mise.toml` pins Node 22).

```bash
npm ci                                  # app dependencies
(cd tools/biome && npm ci)              # the pinned Biome linter, once

npm run typecheck                       # tsc --noEmit
npm run lint                            # Biome, root biome.json
npm test                                # vitest
npm run test:coverage                   # vitest with the coverage thresholds CI enforces
node --test scripts/shared/*.test.mjs   # tests for the build scripts
node scripts/shared/check-fingerprint.mjs simplerituals   # Expo fingerprint floor check

npm start                               # expo start
```

Native sign-in, notifications and purchases need a development build
(`eas build --profile development`); they do not work in Expo Go. `AGENTS.md` covers builds,
OTA updates and release checks.

To run the GoodParts scrubber parity test, clone `goodparts` next to this repo or set
`GOODPARTS_DIR` to a checkout of it. Without one, that test is skipped.

## License

GNU Affero General Public License v3.0 only. See `LICENSE`. The bundled fonts in `assets/fonts`
are under the SIL Open Font License 1.1; see `assets/fonts/OFL.txt`.
