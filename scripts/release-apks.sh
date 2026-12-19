#!/usr/bin/env bash
# Builds the release APKs per CPU type into dist/ and writes SHA256SUMS.
# Usage: npm run release:apks   (requires the release key, see plugins/with-release-signing.js)
# The Android build needs a lot of memory (all Expo modules are built from source); limit parallelism via
# WORKERS (default 2: with 4, a build under an 8 GB memory limit ran out of memory).
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./app.json').expo.version")
ABIS=(arm64-v8a armeabi-v7a)
BUILD_TOOLS=$(ls -d "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/*/ | sort -V | tail -1)

# Prompt for the release key password hidden (only for this run, not stored).
if [ -z "${PLUS20_STORE_PASSWORD:-}" ]; then
  read -r -s -p "Release key password: " PLUS20_STORE_PASSWORD
  echo
  export PLUS20_STORE_PASSWORD
fi

npx expo prebuild --platform android --no-install
# Metro caches transformed files across builds. Migrations (.sql) are inlined into drizzle/migrations.js
# but are not part of its cache key, so an edited migration could ship stale. Build from an empty cache.
METRO_CACHE="$(node -p "require('os').tmpdir()")/metro-cache"
rm -rf "${METRO_CACHE:?}"
rm -rf dist && mkdir dist
for abi in "${ABIS[@]}"; do
  (cd android && ./gradlew --quiet --max-workers="${WORKERS:-2}" :app:assembleRelease \
    -PreactNativeArchitectures="$abi")
  apk="dist/plus20-$VERSION-$abi.apk"
  cp android/app/build/outputs/apk/release/app-release.apk "$apk"
  # Never publish with the debug key.
  if "${BUILD_TOOLS}apksigner" verify --print-certs "$apk" 2>/dev/null | grep -q 'CN=Android Debug'; then
    echo "Aborting: $apk is signed with the debug key." >&2
    exit 1
  fi
  # No paths from home directories in the native libraries (see plugins/with-neutral-build-paths.js).
  # Only match at the start of a line: links like "…/home/item.html" in the JS bundle are harmless.
  if unzip -p "$apk" 'lib/*' | strings | grep -q -E '^/(home|Users)/'; then
    echo "Aborting: $apk contains a path from a home directory." >&2
    exit 1
  fi
done
(cd dist && sha256sum ./*.apk > SHA256SUMS)
cat dist/SHA256SUMS
