import type { Context, MiddlewareHandler } from "hono";

export type LogEvent = Record<string, unknown>;
export type LogSink = (event: LogEvent) => void;

export const stdoutSink: LogSink = (event) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...event }));
};

const events = new WeakMap<Context, LogEvent>();

export function addEventFields(c: Context, fields: LogEvent): void {
  const event = events.get(c);
  if (event !== undefined) {
    Object.assign(event, fields);
  }
}

// Class names only: messages can hold user content and SQL parameters.
export function errorFields(error: unknown): LogEvent {
  if (!(error instanceof Error)) {
    return { error: typeof error };
  }
  const fields: LogEvent = { error: error.constructor.name };
  const { cause } = error;
  if (cause instanceof Error) {
    fields.cause = cause.constructor.name;
  }
  return fields;
}

const validRequestId = /^[\w.-]{1,128}$/u;

export function requestEvent(sink: LogSink): MiddlewareHandler {
  return async (c, next) => {
    const given = c.req.header("x-request-id");
    const requestId =
      given !== undefined && validRequestId.test(given) ? given : crypto.randomUUID();
    const fields: LogEvent = {};
    events.set(c, fields);
    const start = performance.now();
    // Errors never reach here: Hono's onError has already turned them into the response.
    await next();
    c.header("x-request-id", requestId);
    const { status } = c.res;
    sink({
      ...fields,
      level: status >= 500 ? "error" : "info",
      event: "request",
      method: c.req.method,
      path: c.req.path,
      status,
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
      request_id: requestId,
    });
  };
}
