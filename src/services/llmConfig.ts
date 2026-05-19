export type LlmProvider = 'firebase' | 'google' | 'litert';

const rawProvider = (
  process.env.EXPO_PUBLIC_LLM_PROVIDER || 'firebase'
).toLowerCase();

export const LLM_PROVIDER: LlmProvider = rawProvider === 'litert' || rawProvider === 'on-device'
  ? 'litert'
  : rawProvider === 'google'
  ? 'google'
  : 'firebase';

export function isFirebaseAiProvider(): boolean {
  return LLM_PROVIDER === 'firebase';
}

export function isGoogleProvider(): boolean {
  return LLM_PROVIDER === 'google';
}

export function isHostedProvider(): boolean {
  return LLM_PROVIDER !== 'litert';
}

export function hostedProviderName(): 'firebase' | 'google' {
  return LLM_PROVIDER === 'google' ? 'google' : 'firebase';
}

export function isLiteRtProvider(): boolean {
  return LLM_PROVIDER === 'litert';
}
