interface Options<T> {
  load: () => Promise<T>;
  ttlMs: number;
  now?: () => number;
  /** Appelé une fois par rafraîchissement échoué, quand une ancienne valeur est servie à la place. */
  onError?: (err: unknown) => void;
  /** Attente maximale d'un rafraîchissement avant de servir l'ancienne valeur. */
  maxWaitMs?: number;
  /** Délai avant de réessayer après un échec. */
  retryMs?: number;
}

/**
 * Cache d'une valeur lente à charger. Une valeur expirée est rafraîchie ; si la source tarde plus de
 * `maxWaitMs` ou échoue, l'ancienne valeur est servie et le rafraîchissement continue en arrière-plan.
 * Seul le tout premier chargement (aucune valeur connue) attend la source jusqu'au bout.
 */
export function createStaleCache<T>({ load, ttlMs, now = Date.now, onError, maxWaitMs = 1_000, retryMs = 30_000 }: Options<T>) {
  let cached: { value: T } | null = null;
  let refreshAt = 0;
  let inFlight: { result: Promise<T>; settledOrLate: Promise<void> } | null = null;

  function refresh(hasStaleValue: boolean) {
    if (inFlight) return inFlight;
    const result = load()
      .then(
        (value) => {
          cached = { value };
          refreshAt = now() + ttlMs;
          return value;
        },
        (err: unknown) => {
          refreshAt = now() + Math.min(ttlMs, retryMs);
          if (hasStaleValue) onError?.(err);
          throw err;
        },
      )
      .finally(() => {
        inFlight = null;
      });
    // Délai compté depuis le début du rafraîchissement : les visiteurs suivants n'attendent pas à leur tour.
    const settledOrLate = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, maxWaitMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      result.then(done, done);
    });
    inFlight = { result, settledOrLate };
    return inFlight;
  }

  return {
    /** `fallback` : valeur servie si la source tarde ou échoue avant le premier chargement réussi. */
    async get(fallback?: T): Promise<T> {
      const stale = cached ?? (fallback === undefined ? null : { value: fallback });
      if (stale && now() < refreshAt) return stale.value;
      const { result, settledOrLate } = refresh(stale !== null);
      if (!stale) return result;
      await settledOrLate;
      return (cached ?? stale).value;
    },
  };
}
