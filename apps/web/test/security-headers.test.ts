import { expect, it } from "vitest";
import { setSecurityHeaders } from "../src/lib/security-headers";

it("protège les pages et n'impose HTTPS que si le site est servi en HTTPS", () => {
  const http = new Headers();
  setSecurityHeaders(http, false);
  expect(http.get("X-Content-Type-Options")).toBe("nosniff");
  expect(http.get("X-Frame-Options")).toBe("DENY");
  expect(http.has("Strict-Transport-Security")).toBe(false);

  const https = new Headers();
  setSecurityHeaders(https, true);
  expect(https.get("Strict-Transport-Security")).toBe("max-age=31536000");
});
