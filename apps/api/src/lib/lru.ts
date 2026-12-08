/** Cache LRU minimal : au-delà de `maxEntries`, l'entrée la moins récemment lue est supprimée. */
export function createLru<V>(maxEntries: number) {
  const map = new Map<string, V>();

  return {
    get(key: string): V | undefined {
      if (!map.has(key)) return undefined;
      const value = map.get(key) as V;
      // Réinsérer place la clé en fin de Map, c.-à-d. « la plus récente ».
      map.delete(key);
      map.set(key, value);
      return value;
    },

    has(key: string): boolean {
      return map.has(key);
    },

    set(key: string, value: V): void {
      map.delete(key);
      map.set(key, value);
      if (map.size > maxEntries) map.delete(map.keys().next().value as string);
    },

    get size() {
      return map.size;
    },
  };
}
