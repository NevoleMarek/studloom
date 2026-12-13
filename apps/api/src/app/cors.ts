import type { Context, MiddlewareHandler } from "hono";

const methods = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"];

function preflight(c: Context, method: string) {
  c.header("Access-Control-Allow-Methods", methods.join(", "));
  c.header("Access-Control-Max-Age", "600");
  const headers = c.req.header("access-control-request-headers");
  if (headers !== undefined) {
    c.header("Access-Control-Allow-Headers", headers);
  }
  const failures = preflightFailures(c, method);
  return failures.length > 0 ? c.text(`Disallowed CORS ${failures.join(", ")}`, 400) : c.text("OK");
}

function preflightFailures(c: Context, method: string) {
  const failures = [];
  if (!methods.includes(method)) {
    failures.push("method");
  }
  if (c.req.header("access-control-request-private-network") !== undefined) {
    failures.push("private-network");
  }
  return failures;
}

export const cors: MiddlewareHandler = async (c, next) => {
  if (c.req.header("origin") !== undefined) {
    c.header("Access-Control-Allow-Origin", "*");
    const method = c.req.header("access-control-request-method");
    if (c.req.method === "OPTIONS" && method !== undefined) {
      return preflight(c, method);
    }
  }
  return next();
};
