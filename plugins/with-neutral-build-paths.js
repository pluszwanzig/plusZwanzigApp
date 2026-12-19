// No paths from the home directory in the APK's native libraries.
// C/C++ code (React Native, Expo modules) embeds file paths at compile time, e.g. from assertion messages
// (`__FILE__`). The headers live in the Gradle cache under the home directory; without this flag the
// user name would end up in every APK. -ffile-prefix-map replaces the directory with a neutral one at compile time.
const { withAppBuildGradle, withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// plus20: neutral build paths';

const BLOCK = `
${MARKER}
def plus20PrefixMap = "-ffile-prefix-map=\${System.getProperty('user.home')}=/builder"
subprojects {
  ['com.android.application', 'com.android.library'].each { id ->
    plugins.withId(id) {
      android.defaultConfig.externalNativeBuild.cmake.cFlags(plus20PrefixMap)
      android.defaultConfig.externalNativeBuild.cmake.cppFlags(plus20PrefixMap)
    }
  }
}
`;

// The app module (libappmodules and the library code React Native builds into it) is not covered by
// the block above; hence set directly here.
const APP_BLOCK = `
${MARKER}
android.defaultConfig.externalNativeBuild.cmake {
  def prefixMap = "-ffile-prefix-map=\${System.getProperty('user.home')}=/builder"
  cFlags(prefixMap)
  cppFlags(prefixMap)
}
`;

function withNeutralBuildPaths(config) {
  config = withProjectBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(MARKER)) c.modResults.contents += BLOCK;
    return c;
  });
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(MARKER)) c.modResults.contents += APP_BLOCK;
    return c;
  });
}

module.exports = withNeutralBuildPaths;
