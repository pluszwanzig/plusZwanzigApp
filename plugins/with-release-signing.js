// Adds release signing during prebuild. The key lives outside the repo; a properties file
// names it (default: ~/.config/plus20/signing.properties, otherwise the path in PLUS20_SIGNING):
//   storeFile=release.keystore        (relative to that file or an absolute path)
//   keyAlias=…
// The passwords are not in the file; they come from PLUS20_STORE_PASSWORD and PLUS20_KEY_PASSWORD
// (scripts/release-apks.sh prompts for them hidden). Without the file, the release build signs with the
// debug key (for test APKs only) and warns. The Gradle property plus20Unsigned (-Pplus20Unsigned) builds
// an unsigned APK, as F-Droid expects (it signs the APK itself).
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// plus20: release signing';

const SIGNING = `
        ${MARKER}
        def plus20Signing = new File(System.getenv('PLUS20_SIGNING') ?: "\${System.getProperty('user.home')}/.config/plus20/signing.properties")
        if (plus20Signing.exists()) {
            def p = new Properties()
            plus20Signing.withInputStream { p.load(it) }
            release {
                def store = new File(p['storeFile'])
                storeFile store.absolute ? store : new File(plus20Signing.parentFile, p['storeFile'])
                storePassword System.getenv('PLUS20_STORE_PASSWORD')
                keyAlias p['keyAlias']
                keyPassword System.getenv('PLUS20_KEY_PASSWORD') ?: System.getenv('PLUS20_STORE_PASSWORD')
            }
        }`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let gradle = c.modResults.contents;
    if (gradle.includes(MARKER)) return c;
    gradle = gradle.replace(/(signingConfigs \{\s*debug \{[^}]*\})/, (block) => `${block}${SIGNING}`);
    gradle = gradle.replace(
      /(release \{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig signingConfigs\.debug/,
      (_m, head) =>
        `${head}if (project.hasProperty('plus20Unsigned')) {\n` +
        `                signingConfig null\n` +
        `            } else {\n` +
        `                signingConfig signingConfigs.findByName('release') ?: signingConfigs.debug\n` +
        `                if (signingConfigs.findByName('release') == null) logger.warn('+20: no release key, signing with the debug key')\n` +
        `            }`,
    );
    if (!gradle.includes(MARKER) || !gradle.includes("findByName('release')")) {
      throw new Error('with-release-signing: build.gradle does not have the expected shape');
    }
    c.modResults.contents = gradle;
    return c;
  });
}

module.exports = withReleaseSigning;
