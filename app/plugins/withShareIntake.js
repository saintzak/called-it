const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

/**
 * Adds Android ACTION_SEND (text/plain) Share Sheet intake to MainActivity
 * and rewrites incoming share intents to `calledit://share?text=...` so expo-linking handles them uniformly.
 */
module.exports = function withShareIntake(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app?.activity) return mod;

    const mainActivity = app.activity.find((a) => a.$?.['android:name'] === '.MainActivity');
    if (!mainActivity) return mod;

    mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
    const hasSend = mainActivity['intent-filter'].some((f) =>
      f.action?.some((act) => act.$?.['android:name'] === 'android.intent.action.SEND')
    );

    if (!hasSend) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }],
      });
    }

    return mod;
  });

  return withMainActivity(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes('import android.content.Intent')) {
      contents = contents.replace(
        'import android.os.Bundle',
        'import android.content.Intent\nimport android.net.Uri\nimport android.os.Bundle'
      );
    }

    if (!contents.includes('handleShareIntent(')) {
      contents = contents.replace(
        '    super.onCreate(null)',
        '    handleShareIntent(intent)\n    super.onCreate(null)'
      );

      const extraMethods = `
  override fun onNewIntent(intent: Intent) {
    handleShareIntent(intent)
    super.onNewIntent(intent)
  }

  private fun handleShareIntent(intent: Intent?) {
    if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
      val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
      if (!sharedText.isNullOrBlank()) {
        intent.action = Intent.ACTION_VIEW
        intent.data = Uri.parse("calledit:///?shareText=" + Uri.encode(sharedText))
      }
    }
  }
`;
      contents = contents.replace(
        /\n\}\s*$/,
        `\n${extraMethods}\n}`
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });
};
