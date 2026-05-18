export type LlmProvider = 'google' | 'litert';

const rawProvider = (
  process.env.EXPO_PUBLIC_LLM_PROVIDER || 'google'
).toLowerCase();

export const LLM_PROVIDER: LlmProvider = rawProvider === 'litert' || rawProvider === 'on-device'
  ? 'litert'
  : 'google';

export function isLiteRtProvider(): boolean {
  return LLM_PROVIDER === 'litert';
}
