# Architecture

+20 is an Expo / React Native app (TypeScript, Android first). Four layers; the core logic in the middle knows neither React Native nor the database, so it is tested in plain Node.

| Layer          | Where                                       | Contains                                                                                                  |
| -------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Screens        | `app/` (Expo Router), `src/ui/`             | Screens and UI components; call use cases only                                                            |
| Use cases      | `src/usecases/`                             | Import, status changes, evidence, backup, deletion; depend on ports (interfaces)                          |
| Domain         | `packages/domain`, `packages/ticket-parser` | Status machine, deadlines, route matching; parsing of the ticket PDF text and the UIC 918.3 / FCB barcode |
| Infrastructure | `src/infra/`, `modules/native-tools`        | SQLite (Drizzle), files, native module for PDF, barcode and backup encryption                             |

ESLint enforces the boundaries (`eslint.config.js`).

## Data model

SQLite via Drizzle (`src/infra/db/schema.ts`, migrations in `drizzle/`).

- `booking` – one order at Deutsche Bahn (order number, ticket code, price).
- `ticket_document` – the original PDF (kept byte for byte, with SHA-256 and the raw barcode bytes).
- `journey` – one direction of travel; the unit for status and deadlines.
- `leg` – a train within a journey.
- `evidence` – proof for a journey: note, photo or image, with delay or cancellation.
- `setting` – key/value settings.

File paths are stored relative to the app's documents folder (`tickets/…`, `evidence/…`).

## Import

1. PDF arrives via the share menu or the file picker (a copy in the cache).
2. Native module: read the text layer, render page 1, read the Aztec code (zxing-cpp).
3. `ticket-parser`: parse text and barcode, merge them, report conflicts.
4. The user reviews the form; the PDF is copied into the app folder, checksum verified, rows written in one transaction.

Older Android versions have no PDF text layer; the data then comes from the barcode alone. Manual entry creates a journey without a document; a PDF can be added later.

## Status and deadlines

`packages/domain/src/status.ts`: planned → restriction lifted → used, each step reversible; "expired" is computed from the date. In the app, planned journeys are shown as "just in case"; when adding a ticket on or after its day of travel, the app asks whether the restriction was lifted. "Usable until" is the day of travel plus one year, as the DB FAQ states; a ticket counts as "expiring soon" 30 days before. Both are fixed in the domain, not settings.

## Backup

One file: a ZIP with `data.json` (versioned format) and all files, encrypted in 1 MiB blocks with AES-256-GCM; the key comes from the password via PBKDF2-HMAC-SHA256 (600,000 rounds). Implemented in Kotlin (`BackupCrypto.kt`, `BackupArchive.kt`) with JVM tests. Restoring first decrypts and verifies everything into an empty folder, then adds what is missing in one transaction; it never overwrites.

## Privacy by construction

- Release manifest without internet permission; device backup and device transfer disabled (`plugins/with-privacy.js`).
- No notifications of any kind, no background work.
- Native libraries are compiled with neutral file paths (`plugins/with-neutral-build-paths.js`).
- Gradle verifies all downloaded artifacts against `gradle/verification-metadata.xml`.

## Languages

i18next with `src/i18n/locales/de.json` and `en.json`; the proof page is always German because Deutsche Bahn staff read it.
