type AbortSignalConstructorWithAny = typeof AbortSignal & {
  any?: (signals: AbortSignal[]) => AbortSignal;
};

const AbortSignalCtor = globalThis.AbortSignal as AbortSignalConstructorWithAny | undefined;

if (AbortSignalCtor && typeof AbortSignalCtor.any !== 'function') {
  AbortSignalCtor.any = (signals: AbortSignal[]) => {
    const controller = new AbortController();

    const abortFrom = (signal: AbortSignal) => {
      if (!controller.signal.aborted) {
        controller.abort(signal.reason);
      }
    };

    for (const signal of signals) {
      if (signal.aborted) {
        abortFrom(signal);
        break;
      }

      signal.addEventListener('abort', () => abortFrom(signal), { once: true });
    }

    return controller.signal;
  };
}
