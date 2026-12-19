// Gives every single-ABI build its own version code: android.versionCode from app.json × 10 + ABI digit
// (armeabi-v7a 1, arm64-v8a 2, x86 3, x86_64 4). Stores such as F-Droid need one version code per APK.
// Builds for several ABIs at once (debug, emulator) keep × 10 + 0.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// plus20: version code per ABI';

function withAbiVersionCode(config) {
  return withAppBuildGradle(config, (c) => {
    let gradle = c.modResults.contents;
    if (gradle.includes(MARKER)) return c;
    gradle = gradle.replace(
      /^(\s*)versionCode (\d+)$/m,
      (_m, indent, code) =>
        `${indent}${MARKER}\n` +
        `${indent}versionCode ${code} * 10 + (['armeabi-v7a': 1, 'arm64-v8a': 2, 'x86': 3, 'x86_64': 4][findProperty('reactNativeArchitectures')] ?: 0)`,
    );
    if (!gradle.includes(MARKER)) {
      throw new Error('with-abi-version-code: build.gradle does not have the expected shape');
    }
    c.modResults.contents = gradle;
    return c;
  });
}

module.exports = withAbiVersionCode;
