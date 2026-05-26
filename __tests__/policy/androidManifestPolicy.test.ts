import fs from 'node:fs';

const blockedPermissions = [
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.RECORD_AUDIO',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

describe('Android manifest policy', () => {
  it('does not declare blocked Play review permissions in the source manifest', () => {
    const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    for (const permission of blockedPermissions) {
      expect(manifest).not.toContain(permission);
    }
  });
});

