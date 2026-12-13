import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { addEventFields, errorFields } from "@api/app/request-event";

export class AppError extends Error {
  public readonly status: ContentfulStatusCode;

  public readonly detail: string | QueryIssue[];
  public constructor(
    status: ContentfulStatusCode,
    message: string,
    detail: string | QueryIssue[] = message,
  ) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export interface QueryIssue {
  type: string;
  loc: (string | number)[];
  msg: string;
  input: string | string[] | null;
  ctx?: Record<string, string | number>;
}

export function queryError(
  name: string,
  input: string | null,
  issue: Omit<QueryIssue, "loc" | "input">,
) {
  return new AppError(422, issue.msg, [{ ...issue, loc: ["query", name], input }]);
}

export function handleError(error: Error, c: Context) {
  addEventFields(c, errorFields(error));
  if (error instanceof AppError) {
    return c.json({ detail: error.detail }, error.status);
  }
  // Hono's own, such as a malformed JSON body.
  if (error instanceof HTTPException && error.status < 500) {
    return c.json({ detail: error.message }, error.status);
  }
  return c.json({ detail: "Internal Server Error" }, 500);
}

export const notFound = (c: Context) => c.json({ detail: "Not Found" }, 404);
