import type { Context, MiddlewareHandler } from "hono";
import { getPath } from "hono/utils/url";
import openapi from "./api-docs/openapi.json";
import { notFound } from "./errors";

// FastAPI takes Allow from the first matching operation in the original schema.
const routes = Object.entries(openapi.paths).flatMap(([path, operations]) => {
  const pattern = new URLPattern({ pathname: path.replaceAll("{", ":").replaceAll("}", "") });
  return Object.keys(operations).map((method) => ({ pattern, method: method.toUpperCase() }));
});

export function getApiPath(request: Request) {
  const path = getPath(request);
  const decoded = path.replaceAll(/%2f/giu, "/");
  return decoded.startsWith("/v1/") || decoded.startsWith("/health/") ? decoded : path;
}

function redirectToPath(c: Context, pathname: string) {
  const target = new URL(c.req.url);
  target.pathname = pathname;
  return c.redirect(target.href, 307);
}

export const legacyRouteSemantics: MiddlewareHandler = async (c, next) => {
  const { path } = c.req;
  const pathname = path.replace(/\/+$/u, "");
  const matches = routes.filter(({ pattern }) => pattern.test({ pathname }));
  const [first] = matches;
  if (first === undefined) {
    return notFound(c);
  }
  if (path !== pathname) {
    return redirectToPath(c, pathname);
  }
  return matches.some(({ method }) => method === c.req.method)
    ? next()
    : c.json({ detail: "Method Not Allowed" }, 405, { Allow: first.method });
};
