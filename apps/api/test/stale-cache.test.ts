import { describe, expect, it, vi } from "vitest";
import { createStaleCache } from "../src/lib/stale-cache.js";

function setup() {
  let time = 0;
  const load = vi.fn(async () => "v1");
  const onError = vi.fn();
  const cache = createStaleCache({ load, ttlMs: 60_000, retryMs: 30_000, maxWaitMs: 20, onError, now: () => time });
  return { cache, load, onError, advance: (ms: number) => (time += ms) };
}

describe("createStaleCache", () => {
  it("sert l'ancienne valeur pendant un rafraîchissement lent, puis la nouvelle", async () => {
    const { cache, load, advance } = setup();
    await cache.get();
    let finish!: (value: string) => void;
    load.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    advance(61_000);

    expect(await Promise.all([cache.get(), cache.get()])).toEqual(["v1", "v1"]);
    expect(load).toHaveBeenCalledTimes(2);
    finish("v2");
    expect(await vi.waitFor(async () => {
      const value = await cache.get();
      expect(value).toBe("v2");
      return value;
    })).toBe("v2");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("après un échec, attend avant de réinterroger la source", async () => {
    const { cache, load, onError, advance } = setup();
    await cache.get();
    load.mockRejectedValueOnce(new Error("hors ligne"));
    advance(61_000);
    expect(await cache.get()).toBe("v1");
    expect(await cache.get()).toBe("v1");
    expect(load).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(1);

    advance(31_000);
    load.mockResolvedValueOnce("v2");
    expect(await cache.get()).toBe("v2");
  });

  it("transmet l'erreur s'il n'y a rien à servir, puis réessaie aussitôt", async () => {
    const { cache, load } = setup();
    load.mockRejectedValueOnce(new Error("hors ligne"));
    await expect(cache.get()).rejects.toThrow("hors ligne");
    await expect(cache.get()).resolves.toBe("v1");
  });

  it("sert la valeur de repli si le premier chargement échoue", async () => {
    const { cache, load } = setup();
    load.mockRejectedValueOnce(new Error("hors ligne"));
    await expect(cache.get("repli")).resolves.toBe("repli");
  });
});
