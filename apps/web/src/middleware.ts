import { defineMiddleware } from "astro:middleware";
import { setSecurityHeaders } from "./lib/security-headers";

export const onRequest = defineMiddleware(async ({ url }, next) => {
  const response = await next();
  setSecurityHeaders(response.headers, url.protocol === "https:");
  return response;
});
