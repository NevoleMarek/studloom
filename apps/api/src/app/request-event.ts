import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";

type CountName = `${string}_count`;
type Counts = Partial<Record<CountName, number>>;

export interface LogEvent extends Counts {
  level: "info" | "error";
  event: "request";
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  request_id: string;
  error?: string;
  cause?: string;
}

interface StartupEvent {
  level: "info";
  event: "startup";
  version: string;
  port: number;
  catalogRevision: string;
}

export type LogSink = (event: LogEvent) => void;

export function stdoutSink(event: LogEvent | StartupEvent) {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...event }));
}

const counts = new WeakMap<Context, Counts>();

export function addEventCount(c: Context, name: CountName, value: number) {
  const fields = counts.get(c);
  if (fields) {
    fields[name] = value;
  }
}

const validRequestId = /^[\w.-]{1,128}$/u;

export function requestEvent(sink: LogSink): MiddlewareHandler {
  return async (c, next) => {
    const given = c.req.header("x-request-id");
    const requestId =
      given !== undefined && validRequestId.test(given) ? given : crypto.randomUUID();
    const fields: Counts = {};
    counts.set(c, fields);
    const start = performance.now();
    await next();
    c.header("x-request-id", requestId);
    const { status } = c.res;
    sink({
      ...fields,
      ...(c.error && { error: c.error.constructor.name }),
      ...(c.error?.cause instanceof Error && { cause: c.error.cause.constructor.name }),
      level: status >= 500 ? "error" : "info",
      event: "request",
      method: c.req.method,
      path: routePath(c, -1),
      status,
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
      request_id: requestId,
    });
  };
}
