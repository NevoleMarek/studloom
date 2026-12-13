import { z } from "zod";

export type Env = Record<string, string | undefined>;

export function parseEnv<T extends z.ZodType>(schema: T, env: Env): z.output<T> {
  const result = schema.safeParse(env);
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment variables:\n  ${problems.join("\n  ")}`);
}

export function cachedEnv<T extends z.ZodType>(schema: T): () => z.output<T> {
  let value: z.output<T> | undefined;
  return () => (value ??= parseEnv(schema, process.env));
}

const configSchema = z.object({
  API_HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(8000),
  LEGO_ART_PUBLIC_ASSET_BASE_URL: z
    .string()
    .default("")
    .transform((value) => value.replace(/\/+$/u, "")),
  WEB_DIST: z.string().min(1).optional(),
  APP_VERSION: z.string().min(1).default("dev"),
});
export type Config = z.output<typeof configSchema>;

export const parseConfig = (env: Env): Config => parseEnv(configSchema, env);
export const getConfig = cachedEnv(configSchema);
