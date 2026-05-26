# Android Play Release Smoke Checklist

Run before promoting a Play Console internal test build to review.

## Automated Checks

```bash
npm run typecheck
npm run test:unit
npm run test:policy
npm run test:rules
npm run android:manifest:release
npm run android:bundle:release
jarsigner -verify -verbose -certs android/app/build/outputs/bundle/release/app-release.aab
```

## Manual Device Matrix

- Android 8 / API 26 emulator or device.
- Android 12 / API 31 emulator or device.
- Android 14 / API 34 emulator or device.
- Android 15+ / API 35 or newer emulator or device.

## Manual Flow Checks

- Fresh install launches without crash.
- Browse pantry list and pantry detail without signing in.
- Deny location; app remains usable.
- Allow location; nearby pantries and directions work.
- Create account, sign out, sign in.
- Request account deletion from Account > Legal.
- Accept community terms before adding pantry/photos.
- Add pantry as signed-in user.
- Take or upload pantry photo as signed-in user.
- Report a pantry photo.
- Ask chat question and report an assistant response.
- Confirm blocked permissions do not appear in Android settings.
- Confirm Play Console pre-launch report has no critical crashes or ANRs.
