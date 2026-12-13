import { Hono } from "hono";
import { serveStatic } from "@hono/bun";
import { getApiPath } from "@api/app/route-compat";
import { notFound } from "@api/app/errors";

/**
 * Serves the built web app (`webDist`, relative to the working directory) beside the API. Other
 * paths get its index.html, so deep links load; /api paths and file names get a JSON 404.
 */
export function withWeb(api: Hono, webDist?: string) {
  const app = new Hono({ getPath: getApiPath }).route("/", api);
  app.notFound(notFound);
  app.all("/v1/*", notFound);
  app.all("/api/*", notFound);
  if (webDist !== undefined) {
    app.use("/*", serveStatic({ root: webDist }));
  }
  app.get("/*", async (c) => {
    const { path } = c.req;
    if (path === "/v1" || path === "/api" || /\.[^/]*$/u.test(path)) {
      return notFound(c);
    }
    const index = webDist === undefined ? undefined : Bun.file(`${webDist}/index.html`);
    if (index === undefined || !(await index.exists())) {
      return c.json({ detail: "The web app is not built" }, 503);
    }
    return c.html(await index.text());
  });
  return app;
}
