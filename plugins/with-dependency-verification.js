// Secures the supply chain, applied during prebuild:
// 1. Gradle itself: checksum of the download in gradle-wrapper.properties, known gradle-wrapper.jar.
// 2. All Gradle dependencies: gradle/verification-metadata.xml (SHA-256 per file) into android/gradle/.
//    Gradle then aborts if a downloaded library is not exactly the expected file.
// After updating Expo, React Native or a native library: run `npm run deps:lock` and adjust the
// constants below (checksums from https://gradle.org/release-checksums/).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const GRADLE_URL = 'https\\://services.gradle.org/distributions/gradle-9.4.1-bin.zip';
const GRADLE_SHA256 = '2ab2958f2a1e51120c326cad6f385153bb11ee93b3c216c5fccebfdfbb7ec6cb';
// gradle-wrapper.jar from the Expo template: the official one from Gradle 9.3.1
const WRAPPER_JAR_SHA256 = 'b3a875ddc1f044746e1b1a55f645584505f4a10438c1afea9f15e92a7c42ec13';

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function withDependencyVerification(config) {
  return withDangerousMod(config, [
    'android',
    (c) => {
      const gradleDir = path.join(c.modRequest.platformProjectRoot, 'gradle');

      const propsFile = path.join(gradleDir, 'wrapper/gradle-wrapper.properties');
      let props = fs.readFileSync(propsFile, 'utf8');
      if (!props.includes(`distributionUrl=${GRADLE_URL}`)) {
        throw new Error('with-dependency-verification: unexpected Gradle version; update the checksum');
      }
      if (!props.includes('distributionSha256Sum=')) {
        props = props.replace(/\n?$/, `\ndistributionSha256Sum=${GRADLE_SHA256}\n`);
        fs.writeFileSync(propsFile, props);
      }

      const jar = sha256(path.join(gradleDir, 'wrapper/gradle-wrapper.jar'));
      if (jar !== WRAPPER_JAR_SHA256) {
        throw new Error(`with-dependency-verification: unknown gradle-wrapper.jar (${jar})`);
      }

      const metadata = path.join(c.modRequest.projectRoot, 'gradle/verification-metadata.xml');
      if (!fs.existsSync(metadata)) {
        throw new Error(
          'with-dependency-verification: gradle/verification-metadata.xml is missing (npm run deps:lock)',
        );
      }
      fs.copyFileSync(metadata, path.join(gradleDir, 'verification-metadata.xml'));
      return c;
    },
  ]);
}

module.exports = withDependencyVerification;
