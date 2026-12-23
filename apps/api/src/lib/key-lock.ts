/**
 * Exécute les tâches d'une même clé l'une après l'autre ; les clés différentes restent parallèles.
 * Verrou en mémoire : il ne protège qu'un seul processus d'API.
 */
export function createKeyLock() {
  const tails = new Map<string, Promise<void>>();

  return async function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = tails.get(key) ?? Promise.resolve();
    const current = previous.then(task);
    // Un échec ne bloque pas la tâche suivante.
    const tail = current.then(
      () => {},
      () => {},
    );
    tails.set(key, tail);
    try {
      return await current;
    } finally {
      if (tails.get(key) === tail) tails.delete(key);
    }
  };
}
