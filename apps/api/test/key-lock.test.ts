import { expect, it } from "vitest";
import { createKeyLock } from "../src/lib/key-lock.js";

it("exécute une clé à la fois, sans bloquer les autres clés ni après un échec", async () => {
  const withLock = createKeyLock();
  const events: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));

  const first = withLock("a", async () => {
    events.push("a1");
    await gate;
    throw new Error("échec");
  });
  const second = withLock("a", async () => events.push("a2"));
  await withLock("b", async () => events.push("b"));
  expect(events).toEqual(["a1", "b"]);

  release();
  await expect(first).rejects.toThrow("échec");
  await second;
  expect(events).toEqual(["a1", "b", "a2"]);
});
