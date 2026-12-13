import { parseArgs } from "node:util";
import { z } from "zod";

const options = {
  baseline: { type: "string" },
  catalog: { type: "string" },
  "expect-signature": { type: "string" },
  "max-median-ms": { type: "string" },
  "export-entries": { type: "string" },
  "entries-json": { type: "string" },
  image: { type: "string" },
  size: { type: "string" },
  palette: { type: "string" },
  cap: { type: "string" },
  runs: { type: "string" },
  profile: { type: "string" },
  api: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

export const help = `Usage: bun scripts/benchmark-generation.ts [options]

  --catalog PATH          SQLite catalog (default: bundled demo entries)
  --export-entries PATH   Write the selected palette before timing
  --entries-json PATH     Read a frozen palette for reproducible runs
  --image PATH            Use a local image (default: fixed RGB fixture)
  --size N                32, 48, 64, 96 or 144 studs per side (default: 32)
  --palette NAME          solid, printed or mixed (default: mixed)
  --cap N                 Maximum copies per part/color
  --runs N                Number of timed runs (default: 2)
  --expect-signature HEX  Fail if a placement signature differs in any timed run
  --max-median-ms MS      Fail if the median timed run exceeds this budget
  --baseline PATH         Compare with a matching unprofiled JSONL report
  --profile PATH          Save a JavaScriptCore sampling profile and report hotspots
  --api                   Include in-process selection, generation and serialization`;

const integer = z
  .string()
  .regex(/^[+-]?\d+$/u)
  .transform(Number)
  .pipe(z.int());
const settings = z
  .object({
    baseline: z.string().min(1).optional(),
    catalog: z.string().default(""),
    "expect-signature": z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .optional(),
    "max-median-ms": z.coerce.number().positive().optional(),
    "export-entries": z.string().optional(),
    "entries-json": z.string().optional(),
    image: z.string().optional(),
    size: integer.pipe(z.literal([32, 48, 64, 96, 144])).default(32),
    palette: z.enum(["solid", "printed", "mixed"]).default("mixed"),
    cap: integer.optional(),
    runs: integer.pipe(z.number().positive()).default(2),
    profile: z.string().optional(),
    api: z.boolean().default(false),
  })
  .refine(
    (value) => value.baseline === undefined || value.profile === undefined,
    "Baseline comparison requires unprofiled JSONL runs",
  );
export type BenchmarkOptions = z.output<typeof settings>;
export function readOptions() {
  const { values } = parseArgs({ args: Bun.argv.slice(2), options });
  return values.help === true ? null : settings.parse(values);
}
