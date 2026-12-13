import { Hono } from "hono";
import oauthRedirect from "./api-docs/oauth2.html.txt";
import openapi from "./api-docs/openapi.json";
import redoc from "./api-docs/redoc.html.txt";
import swagger from "./api-docs/swagger.html.txt";

// These public documentation routes preserve the original OpenAPI 3.1 contract.
export function createApiDocsRoutes() {
  const docs = new Hono()
    .get("/openapi.json", (context) => context.json(openapi))
    .get("/docs", (context) => context.html(swagger))
    .get("/docs/oauth2-redirect", (context) => context.html(oauthRedirect))
    .get("/redoc", (context) => context.html(redoc));
  for (const route of ["/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"]) {
    docs.all(route, (context) =>
      context.json({ detail: "Method Not Allowed" }, 405, { Allow: "GET, HEAD" }),
    );
    docs.all(`${route}/`, (context) => {
      const target = new URL(context.req.url);
      target.pathname = route;
      return context.redirect(target.href, 307);
    });
  }
  return docs;
}
