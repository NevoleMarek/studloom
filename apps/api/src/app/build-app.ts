import { cors } from "@api/app/cors";
import { getApiPath, legacyRouteSemantics } from "@api/app/route-compat";
import { Hono } from "hono";
import { createApiDocsRoutes } from "@api/app/api-docs";
import { handleError, notFound } from "@api/app/errors";
import { type LogSink, requestEvent, stdoutSink } from "@api/app/request-event";

export interface BuildOptions {
  version: string;
  log?: LogSink;
}

export function buildApp({ version, log = stdoutSink }: BuildOptions) {
  const app = new Hono({ getPath: getApiPath });
  app.onError(handleError);
  app.notFound(notFound);
  // Registered before the request event, so health checks are not logged.
  return app
    .use(cors)
    .use("/health/*", legacyRouteSemantics)
    .get("/health", (c) => c.json({ status: "ok" as const }))
    .get("/api/health", (c) => c.json({ status: "ok" as const, version }))
    .use(requestEvent(log))
    .use("/v1/*", legacyRouteSemantics)
    .route("/", createApiDocsRoutes());
}
