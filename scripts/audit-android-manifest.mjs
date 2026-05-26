import fs from 'node:fs';
import path from 'node:path';

const blockedPermissions = [
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.RECORD_AUDIO',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

const candidates = [
  'android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml',
  'android/app/build/intermediates/packaged_manifests/release/processReleaseManifestForPackage/AndroidManifest.xml',
  'android/app/src/main/AndroidManifest.xml',
];

const manifestPath = candidates.find((candidate) => fs.existsSync(candidate));

if (!manifestPath) {
  console.error(`No Android manifest found. Checked:\n${candidates.join('\n')}`);
  process.exit(1);
}

const manifest = fs.readFileSync(manifestPath, 'utf8');
const found = blockedPermissions.filter((permission) => manifest.includes(permission));

if (found.length > 0) {
  console.error(`Blocked Play review permissions found in ${path.normalize(manifestPath)}:`);
  for (const permission of found) console.error(`- ${permission}`);
  process.exit(1);
}

console.log(`Android manifest permission audit passed: ${path.normalize(manifestPath)}`);
console.log('Declared source permissions:');
for (const match of manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"/g)) {
  console.log(`- ${match[1]}`);
}
