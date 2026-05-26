const fs = require('fs');

const appJson = require('./app.json');

const rootAndroidGoogleServicesFile = './google-services.json';
const nativeAndroidGoogleServicesFile = './android/app/google-services.json';
const iosGoogleServicesFile = './GoogleService-Info.plist';

const androidGoogleServicesFile = fs.existsSync(rootAndroidGoogleServicesFile)
  ? rootAndroidGoogleServicesFile
  : nativeAndroidGoogleServicesFile;
const hasAndroidFirebaseConfig = fs.existsSync(androidGoogleServicesFile);
const hasIosFirebaseConfig = fs.existsSync(iosGoogleServicesFile);
const hasNativeFirebaseConfig = hasAndroidFirebaseConfig || hasIosFirebaseConfig;

function withoutPlugin(plugins, pluginName) {
  return plugins.filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== pluginName;
  });
}

module.exports = () => {
  const expo = {
    ...appJson.expo,
    android: { ...appJson.expo.android },
    ios: { ...appJson.expo.ios },
    plugins: [...(appJson.expo.plugins ?? [])],
  };

  if (hasAndroidFirebaseConfig) {
    expo.android.googleServicesFile = androidGoogleServicesFile;
  }

  if (hasIosFirebaseConfig) {
    expo.ios.googleServicesFile = iosGoogleServicesFile;
  }

  if (hasNativeFirebaseConfig) {
    expo.plugins = withoutPlugin(expo.plugins, 'expo-build-properties');
    expo.plugins.push('@react-native-firebase/app');
    expo.plugins.push('@react-native-firebase/app-check');
    expo.plugins.push([
      'expo-build-properties',
      {
        ios: {
          useFrameworks: 'static',
          forceStaticLinking: ['RNFBApp', 'RNFBAnalytics', 'RNFBAppCheck'],
        },
      },
    ]);
  }

  return { expo };
};
