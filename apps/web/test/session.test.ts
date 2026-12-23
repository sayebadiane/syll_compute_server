import { expect, it } from "vitest";
import { clientIp } from "../src/lib/session";

const visitor = (headers: Record<string, string>) => ({
  request: new Request("http://localhost/", { headers }),
  clientAddress: "172.18.0.2",
});

it("lit l'IP écrite par le proxy et ignore X-Forwarded-For, falsifiable par le client", () => {
  expect(clientIp(visitor({ "x-client-ip": "41.82.0.1", "x-forwarded-for": "6.6.6.6, 41.82.0.1" }))).toBe("41.82.0.1");
  expect(clientIp(visitor({ "x-forwarded-for": "6.6.6.6" }))).toBe("172.18.0.2");
});
