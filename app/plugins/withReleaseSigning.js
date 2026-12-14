const { withAppBuildGradle, withGradleProperties } = require('@expo/config-plugins');

/**
 * Configures signingConfigs.release from external Gradle properties (e.g. E:/gradle-home/gradle.properties)
 * so keystore paths and passwords never reside in the repository, and pins Windows-safe CMake + disables R8 minify.
 */
module.exports = function withReleaseSigning(config) {
  config = withGradleProperties(config, (mod) => {
    const upsert = (key, value) => {
      const existing = mod.modResults.find((item) => item.type === 'property' && item.key === key);
      if (existing) {
        existing.value = value;
      } else {
        mod.modResults.push({ type: 'property', key, value });
      }
    };
    upsert('android.enableMinifyInReleaseBuilds', 'false');
    upsert('android.cmakeVersion', '3.31.6');
    return mod;
  });

  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes('CALLEDIT_UPLOAD_STORE_FILE')) {
      const releaseConfigBlock = `
        release {
            if (project.hasProperty('CALLEDIT_UPLOAD_STORE_FILE')) {
                storeFile file(project.property('CALLEDIT_UPLOAD_STORE_FILE'))
                storePassword project.property('CALLEDIT_UPLOAD_STORE_PASSWORD')
                keyAlias project.property('CALLEDIT_UPLOAD_KEY_ALIAS')
                keyPassword project.property('CALLEDIT_UPLOAD_KEY_PASSWORD')
            } else {
                storeFile file('debug.keystore')
                storePassword 'android'
                keyAlias 'androiddebugkey'
                keyPassword 'android'
            }
        }`;

      contents = contents.replace(
        /signingConfigs\s*\{/,
        `signingConfigs {${releaseConfigBlock}`
      );
    }

    contents = contents.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig\s+)signingConfigs\.debug/,
      '$1signingConfigs.release'
    );

    mod.modResults.contents = contents;
    return mod;
  });
};
