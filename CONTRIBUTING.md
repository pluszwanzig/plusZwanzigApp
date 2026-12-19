# Contributing to +20

Thanks for helping. A few principles decide most questions:

1. **Nothing leaves the device.** No network code, no analytics, no crash reporting, no new permissions without a very good reason. The release APK has no internet permission (`plugins/with-privacy.js`); keep it that way.
2. **Works offline.** Every feature must work in flight mode.
3. **The original PDF is never changed.** Control mode shows it as it is.
4. **No legal claims.** The app shows what the ticket and Deutsche Bahn's FAQ say, with the source.

## Setup

- Node.js (current LTS), JDK 17 or newer, Android SDK with an emulator (API 36 / Android 16 or newer).
- `npm ci`, then `npx expo prebuild --platform android`.
- Development with hot reload: build the debug app once (`cd android && ./gradlew assembleDebug`), install it on the emulator, then `npx expo start --dev-client`. TypeScript changes appear immediately; native changes (Kotlin, manifest, config plugins) need a new build.
- The first native build is memory hungry. Limit it, e.g. `./gradlew --max-workers=2 …`, and don't run it alongside other heavy builds.

## Checks

Run before every pull request:

```sh
npm test          # app (incl. database tests on SQLite), domain, ticket parser
npm run typecheck
npm run lint
npx prettier --check .
cd android && ./gradlew :native-tools:testDebugUnitTest   # backup format (JVM)
```

## UI tests (Maestro)

The flows in `.maestro/` cover import, lifting the restriction, control mode, backup export and restore, and deletion; on the day of travel also the "train binding lifted?" question, the day-of-travel card, the evidence reminder and typing a ticket in (including a check that the keyboard does not cover the field being typed in). They use test IDs, not texts, so they work in both languages.

```sh
npm run e2e            # uses the invented test ticket fixtures/test-ticket.pdf
```

Requirements: a running emulator **without** Google Play (the script needs `adb root` to set the clock for each flow and to copy the backup file), the app installed, and the [Maestro CLI](https://maestro.mobile.dev). The script clears the app data on the emulator.

A test build without access to the release key (signed with the debug key, x86_64 for the emulator):

```sh
cd android && PLUS20_SIGNING=/nonexistent ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64
```

The app draws edge to edge: Maestro counts elements behind the system navigation bar as visible, so a tap there would hit Home or Back. The script therefore switches the emulator to gesture navigation, and the flows scroll with `centerElement: true`; keep that for new flows.

## Translations

Texts live in `src/i18n/locales/de.json` and `en.json` with the same structure; a test fails if a text or a placeholder is missing in one of them. Use `t('section.key')` from `@/i18n`. Placeholders use single braces: `"Train {n}"`. Plurals use i18next suffixes (`_one`, `_other`). The proof page (`control.proof`) is always shown in German.

## Dependencies

- Pin exact versions; prefer releases that are at least two weeks old.
- After adding or updating a native dependency, run `npm run deps:lock` and review the diff of `gradle/verification-metadata.xml`.
- Run `npm run licenses:build` so the in-app licence list stays complete.

## Commits and branches

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `type: subject`, in English, imperative, about 60 characters at most, no full stop. Add a body only when the reason is not obvious.
- Types: `feat` (new feature), `fix` (bug fix), `docs` (README, guides, store texts), `test` (tests and UI flows), `build` (dependencies, Gradle, packaging), `refactor` (no change in behaviour), `chore` (everything else, e.g. updating the station list).
- One concern per commit.
- Small changes go straight to `main`; larger work gets its own branch and a pull request.
- Releases are tagged `vX.Y.Z`.

## Releases and F-Droid

- Before each release, update the station list: `npm run stations:fetch` downloads the current [OpenStation](https://github.com/dbinfrago/openstation-docs) data (DB InfraGO, CC0) and keeps the names from the frozen 2020 list (`scripts/data/stations-2020.json`) that OpenStation lacks: stations it does not cover and older spellings that tickets still print. The script fails on ambiguous names. Then run `npm run licenses:build` and review the diff of `assets/stations/stations.json`.
- Each single-ABI build gets its own version code: `android.versionCode` from `app.json` × 10 + ABI digit (armeabi-v7a 1, arm64-v8a 2, x86 3, x86_64 4); see `plugins/with-abi-version-code.js`. Raise `android.versionCode` by one per release.
- F-Droid builds the app from source and signs it itself. All Expo modules are built from source (`expo.autolinking.android.buildFromSource` in `package.json`) instead of using the prebuilt AARs shipped in `node_modules`; `-Pplus20Unsigned` builds an unsigned release APK.
- Store texts, icon, screenshots and changelogs live in `fastlane/metadata/android/<locale>/` (read by F-Droid; the Fastlane tool itself is not used). Add `changelogs/<versionCode>.txt` for every version code of a release.

## Code

- TypeScript strict; comments and identifiers in English.
- Layers: `packages/domain` and `packages/ticket-parser` know nothing about React Native or Expo; screens in `app/` only use use cases from `src/usecases/`. ESLint enforces this. See [ARCHITECTURE.md](ARCHITECTURE.md).
- Database changes only via a new migration: `npm run db:generate`. After editing a migration's SQL, restart Metro with `--clear`: the SQL is inlined into `drizzle/migrations.js` and Metro's cache does not notice the change.
