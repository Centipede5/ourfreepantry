export function initializeClarity(): void {
  if (process.env.EXPO_PUBLIC_CLARITY_ENABLED !== 'true') return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.querySelector('script[src="https://www.clarity.ms/tag/wvafu6lhxd"]')) return;

  const clarityWindow = window as typeof window & {
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  };

  clarityWindow.clarity =
    clarityWindow.clarity ||
    function clarityQueue(...args: unknown[]) {
      (clarityWindow.clarity!.q = clarityWindow.clarity!.q || []).push(args);
    };

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.clarity.ms/tag/wvafu6lhxd';
  const firstScript = document.getElementsByTagName('script')[0];
  firstScript.parentNode?.insertBefore(script, firstScript);
}
