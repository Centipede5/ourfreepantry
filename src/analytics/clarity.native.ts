const CLARITY_PROJECT_ID = 'wvafu6lhxd';

let initialized = false;

export function initializeClarity(): void {
  if (process.env.EXPO_PUBLIC_CLARITY_ENABLED !== 'true') return;
  if (initialized) return;
  initialized = true;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Clarity = require('@microsoft/react-native-clarity');
    Clarity.initialize(CLARITY_PROJECT_ID);
  } catch (error) {
    console.warn('Microsoft Clarity native module is unavailable:', error);
  }
}
