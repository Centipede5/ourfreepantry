export type LlmProvider = 'firebase' | 'litert';

const rawProvider = (
  process.env.EXPO_PUBLIC_LLM_PROVIDER || 'firebase'
).toLowerCase();

export const LLM_PROVIDER: LlmProvider = rawProvider === 'litert' || rawProvider === 'on-device'
  ? 'litert'
  : 'firebase';

export function isFirebaseAiProvider(): boolean {
  return LLM_PROVIDER === 'firebase';
}

export function isHostedProvider(): boolean {
  return LLM_PROVIDER !== 'litert';
}

export function isLiteRtProvider(): boolean {
  return LLM_PROVIDER === 'litert';
}
