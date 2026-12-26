const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, withMainActivity } = require('expo/config-plugins');

const RELEASE_BLOCKED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.SYSTEM_ALERT_WINDOW',
];

const DATA_EXTRACTION_RULES_XML = `<?xml version="1.0" encoding="utf-8"?>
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

const BACKUP_RULES_XML = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
  <exclude domain="root" path="." />
  <exclude domain="file" path="." />
  <exclude domain="database" path="." />
  <exclude domain="sharedpref" path="." />
  <exclude domain="external" path="." />
</full-backup-content>
`;

const RELEASE_MANIFEST_XML = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove"/>
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove"/>
</manifest>
`;

const DEBUG_MANIFEST_XML = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <uses-permission android:name="android.permission.INTERNET"/>
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>

    <application android:usesCleartextTraffic="true" tools:targetApi="28" tools:ignore="GoogleAppIndexingWarning" tools:replace="android:usesCleartextTraffic" />
</manifest>
`;

function writeFileIfChanged(targetPath, contents) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, contents, 'utf8');
}

function addFlagSecureToMainActivity(contents) {
  let updated = contents;
  if (!updated.includes('import android.view.WindowManager')) {
    updated = updated.replace(
      'import android.os.Bundle',
      'import android.os.Bundle\nimport android.view.WindowManager',
    );
  }
  if (!updated.includes('FLAG_SECURE')) {
    updated = updated.replace(
      'super.onCreate(null)',
      'window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)\n    super.onCreate(null)',
    );
  }
  return updated;
}

/**
 * Hardens Android builds for offline-first privacy while keeping Metro/DevSupport
 * working in debug builds:
 * - Removes INTERNET and SYSTEM_ALERT_WINDOW from main & release manifests (keeps them in debug)
 * - Disables Android cloud backups and Android 12+ device-to-device data extraction
 * - Sets WindowManager.LayoutParams.FLAG_SECURE in MainActivity to block screenshots and Recents previews
 */
function withSpendlyAndroidHardening(config) {
  config = withMainActivity(config, (modConfig) => {
    modConfig.modResults.contents = addFlagSecureToMainActivity(modConfig.modResults.contents);
    return modConfig;
  });

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest.$ = manifest.$ ?? {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    if (Array.isArray(manifest['uses-permission'])) {
      manifest['uses-permission'] = manifest['uses-permission'].filter(
        (perm) => !RELEASE_BLOCKED_PERMISSIONS.includes(perm?.$?.['android:name']),
      );
    }

    const application = manifest.application?.[0];
    if (application) {
      application.$ = application.$ ?? {};
      application.$['android:allowBackup'] = 'false';
      application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
      application.$['android:fullBackupContent'] = '@xml/backup_rules';
    }

    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const appSrcRoot = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src');
      writeFileIfChanged(
        path.join(appSrcRoot, 'main', 'res', 'xml', 'data_extraction_rules.xml'),
        DATA_EXTRACTION_RULES_XML,
      );
      writeFileIfChanged(
        path.join(appSrcRoot, 'main', 'res', 'xml', 'backup_rules.xml'),
        BACKUP_RULES_XML,
      );
      writeFileIfChanged(
        path.join(appSrcRoot, 'release', 'AndroidManifest.xml'),
        RELEASE_MANIFEST_XML,
      );
      writeFileIfChanged(path.join(appSrcRoot, 'debug', 'AndroidManifest.xml'), DEBUG_MANIFEST_XML);
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withSpendlyAndroidHardening;
