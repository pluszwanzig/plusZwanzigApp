#!/usr/bin/env bash
# Regenerates gradle/verification-metadata.xml (SHA-256 of all Gradle dependencies and plugins).
# Usage: npm run deps:lock   – after every update of Expo, React Native or a native library.
# Warning: the list records whatever is downloaded now. Review the difference to the old list
# (git diff gradle/verification-metadata.xml) before it goes into the repo.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p gradle
# Empty list so the prebuild succeeds; Gradle rewrites it completely right after.
[ -f gradle/verification-metadata.xml ] || cat > gradle/verification-metadata.xml <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<verification-metadata xmlns="https://schema.gradle.org/dependency-verification" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="https://schema.gradle.org/dependency-verification https://schema.gradle.org/dependency-verification/dependency-verification-1.3.xsd">
   <configuration>
      <verify-metadata>true</verify-metadata>
      <verify-signatures>false</verify-signatures>
   </configuration>
   <components/>
</verification-metadata>
XML

npx expo prebuild --platform android --no-install
rm -f android/gradle/verification-metadata.xml
# Every path that resolves dependencies: debug and release build, unit tests, dependency report.
# --refresh-dependencies: without it Gradle takes some metadata (parent POM files) from the cache
# and does not record it; a fresh machine then fails the verification.
(cd android && ./gradlew --write-verification-metadata sha256 --refresh-dependencies \
  :app:assembleDebug :app:assembleRelease :native-tools:testDebugUnitTest :app:dependencies \
  -PreactNativeArchitectures="${ABI:-arm64-v8a}" "$@" > /dev/null)
cp android/gradle/verification-metadata.xml gradle/verification-metadata.xml

# aapt2 exists per operating system; Gradle only records the local one. Add the others from Google's Maven
# so the build passes the verification there too.
node - <<'JS'
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const file = 'gradle/verification-metadata.xml';
(async () => {
  let xml = fs.readFileSync(file, 'utf8');
  const m = /<artifact name="aapt2-([\w.-]+)-(linux|osx|windows)\.jar">\s*<sha256[^>]*\/>\s*<\/artifact>\n/.exec(xml);
  if (!m) throw new Error('aapt2 not found in the list');
  let extra = '';
  for (const os of ['linux', 'osx', 'windows']) {
    const name = `aapt2-${m[1]}-${os}.jar`;
    if (xml.includes(`name="${name}"`)) continue;
    const url = `https://dl.google.com/dl/android/maven2/com/android/tools/build/aapt2/${m[1]}/${name}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const sha = createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
    extra += `         <artifact name="${name}">\n            <sha256 value="${sha}" origin="dl.google.com, added by scripts/lock-gradle-deps.sh"/>\n         </artifact>\n`;
  }
  xml = xml.replace(m[0], m[0] + extra);
  // Source and Javadoc archives are only fetched by the IDE; they are never executed.
  if (!xml.includes('<trusted-artifacts>')) {
    xml = xml.replace(
      '</configuration>',
      '   <trusted-artifacts>\n         <trust file=".*-javadoc[.]jar" regex="true"/>\n         <trust file=".*-sources[.]jar" regex="true"/>\n      </trusted-artifacts>\n   </configuration>',
    );
  }
  fs.writeFileSync(file, xml);
})();
JS
cp gradle/verification-metadata.xml android/gradle/verification-metadata.xml
echo "Entries: $(grep -c '<artifact ' gradle/verification-metadata.xml)"
