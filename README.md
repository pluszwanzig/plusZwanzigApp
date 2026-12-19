# +20

**Deutsch:** +20 ist eine Android-App für Tickets der Deutschen Bahn. Ab 20 Minuten erwarteter Verspätung am Zielbahnhof ist die Zugbindung eines Sparpreis-Tickets aufgehoben. +20 merkt sich, welche Tickets dadurch frei geworden sind, wie lange sie noch nutzbar sind und womit du das belegen kannst. Die App läuft komplett offline, auf Deutsch und Englisch. Download unter [Releases](../../releases).

---

Android app for Deutsche Bahn tickets whose train restriction (Zugbindung) has been lifted.

With an expected delay of 20 minutes or more at the destination, a saver fare ticket is no longer bound to the booked train. +20 keeps track of which tickets became flexible, how long they remain usable, and what proves it.

<p>
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3.png" width="240" alt="Ticket list with open tickets and their deadlines" />
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4.png" width="240" alt="Ticket details: restriction lifted, usable until, proof" />
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/6.png" width="240" alt="Proof page for the ticket check" />
</p>

## Features

- Import tickets: PDF via the share menu or the file picker, or type them in
- Status per journey: just in case, restriction lifted, used, expired – with both deadlines (printed validity and "usable until", one year after the day of travel)
- Proof: photo, image, note, delay in minutes
- Control mode: the unchanged original PDF at full brightness, plus a proof page (always in German, for the conductor)
- Help and FAQ: what Deutsche Bahn's FAQ says about lifted train restrictions, with links to the source
- Encrypted backup (AES-256-GCM, key derived from your password)
- German and English, following the phone or chosen in the settings

## Privacy

Everything stays on the device. The app has no internet permission, no account, no tracking, and is excluded from Android's device backup. The only thing that leaves the device is a backup you share yourself.

## Install

From F-Droid, once the app is listed there. Or download the APK for your device from the [releases](../../releases) (`arm64-v8a` for almost all phones), compare the checksum with `SHA256SUMS`, and install it. Android asks for permission to install apps from this source.

## Build it yourself

Requirements: Node.js (current LTS), JDK 17 or newer, Android SDK. The first Android build needs a lot of memory; on smaller machines use `./gradlew --max-workers=2 …`.

```sh
npm ci
npm test                                  # all tests (app, domain, ticket parser)
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

The build verifies every downloaded library against SHA-256 checksums (`gradle/verification-metadata.xml`) and stops on any mismatch; JavaScript packages are pinned by `package-lock.json`. After a dependency update, `npm run deps:lock` regenerates the list.

Without your own key, release builds are signed with the debug key. For a release key see `plugins/with-release-signing.js`; `npm run release:apks` then builds APKs for arm64-v8a and armeabi-v7a with checksums.

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and UI tests, and [ARCHITECTURE.md](ARCHITECTURE.md) for how the code is organised. Requires Android 16 or newer; tested on Android 16 and 17.

## Notes

- Not an offer of Deutsche Bahn and not affiliated with it. The app gives no legal advice; Deutsche Bahn's conditions and the text on your ticket are what counts.
- Station list: [OpenStation](https://github.com/dbinfrago/openstation-docs) by DB InfraGO AG ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), plus names from DB-Haltestellendaten 2020, © Deutsche Bahn AG, licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). All other licences are listed in the app under Settings → Licences and data sources.

## Licence

[MIT](LICENSE)
