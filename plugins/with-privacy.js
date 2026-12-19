// Android privacy settings, applied during prebuild:
// 1. App data goes neither into the Google backup nor along when transferring to a new device.
//    Restoring only works through the app's own encrypted backup.
// 2. The release app gets no internet permission; only the debug build needs it for development.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const RULES = `<?xml version="1.0" encoding="utf-8"?>
<!-- Android 12+: back up nothing, transfer nothing. -->
<data-extraction-rules>
  <cloud-backup>
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
  </cloud-backup>
  <device-transfer>
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
  </device-transfer>
</data-extraction-rules>
`;

const RELEASE_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<!-- Release: no internet. The app works offline; the debug build needs internet for Metro. -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
  xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />
</manifest>
`;

function withPrivacy(config) {
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0];
    app.$['android:allowBackup'] = 'false';
    app.$['android:fullBackupContent'] = 'false';
    app.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    c.modResults.manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      const appDir = path.join(c.modRequest.platformProjectRoot, 'app/src');
      fs.mkdirSync(path.join(appDir, 'main/res/xml'), { recursive: true });
      fs.writeFileSync(path.join(appDir, 'main/res/xml/data_extraction_rules.xml'), RULES);
      fs.mkdirSync(path.join(appDir, 'release'), { recursive: true });
      fs.writeFileSync(path.join(appDir, 'release/AndroidManifest.xml'), RELEASE_MANIFEST);
      return c;
    },
  ]);
}

module.exports = withPrivacy;
