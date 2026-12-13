import { brickFamilySchema, collectionKeySchema, footprintSizeSchema } from "@lego-art/shared";
import type { Context } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

export const integer = z
  .string()
  .trim()
  .regex(/^[+-]?\d(?:_?\d)*(?:\.0(?:_?0)*)?$/u)
  .transform((raw) => Number(raw.replaceAll("_", "")))
  .pipe(z.int());
export const intMessage = "Input should be a valid integer, unable to parse string as an integer";
const boolean = z.stringbool({
  truthy: ["true", "t", "1", "yes", "y", "on"],
  falsy: ["false", "f", "0", "no", "n", "off"],
});
const pagination = {
  offset: integer.pipe(z.number().min(0)).optional(),
  limit: integer.pipe(z.number().min(1).max(200)).optional(),
};
const searchKey = "q";
const search = z
  .string()
  .refine((value) => /^.{0,200}$/su.test(value))
  .optional();
const compatibility = z.enum(["supported", "unsupported", "review"]);
export const partsQuery = z.object({
  [searchKey]: search,
  compatibility: compatibility.optional(),
  category_id: integer.optional(),
  brick_family: brickFamilySchema.optional(),
  footprint_size: footprintSizeSchema.optional(),
  include_facets: boolean.optional(),
  decorated: boolean.optional(),
  collections: z.array(collectionKeySchema).max(500).optional(),
  ...pagination,
});
export const designsQuery = z.object({
  [searchKey]: search,
  unpaired: boolean.optional(),
  ...pagination,
});
function bound(name: string, value: string) {
  if (name === "category_id" || !integer.safeParse(value).success) {
    return { type: "int_parsing", msg: intMessage };
  }
  const minimum = name === "limit" ? 1 : 0;
  return Number(value.replaceAll("_", "")) < minimum
    ? {
        type: "greater_than_equal",
        msg: `Input should be greater than or equal to ${minimum}`,
        ctx: { ge: minimum },
      }
    : {
        type: "less_than_equal",
        msg: "Input should be less than or equal to 200",
        ctx: { le: 200 },
      };
}
function enumError(options: readonly string[]) {
  const expected = `${options
    .slice(0, -1)
    .map((key) => `'${key}'`)
    .join(", ")} or '${options.at(-1)}'`;
  return { type: "literal_error", msg: `Input should be ${expected}`, ctx: { expected } };
}
function stringLimit(maximum: number) {
  return {
    type: "string_too_long",
    msg: `String should have at most ${maximum} characters`,
    ctx: { max_length: maximum },
  };
}
function collectionLimit(length: number) {
  return {
    type: "too_long",
    msg: `List should have at most 500 items after validation, not ${length}`,
    ctx: { field_type: "List", max_length: 500, actual_length: length },
  };
}
function patternError(name: string) {
  const pattern =
    name === "collections"
      ? "^(basic|printed|theme:[0-9]+)$"
      : "^(1x(?:[1-9]|1[0-2])|2x(?:[2-9]|1[0-2])|3x[3-4]|4x4)$";
  return {
    type: "string_pattern_mismatch",
    msg: `String should match pattern '${pattern}'`,
    ctx: { pattern },
  };
}
function describe(name: string, input: string | string[]) {
  if (Array.isArray(input)) {
    return collectionLimit(input.length);
  }
  switch (name) {
    case "q": {
      return stringLimit(200);
    }
    case "collections": {
      return /^.{0,32}$/su.test(input) ? patternError(name) : stringLimit(32);
    }
    case "footprint_size": {
      return patternError(name);
    }
    case "brick_family": {
      return enumError(brickFamilySchema.options);
    }
    case "compatibility": {
      return enumError(compatibility.options);
    }
    case "category_id":
    case "limit":
    case "offset": {
      return bound(name, input);
    }
    default: {
      return {
        type: "bool_parsing",
        msg: "Input should be a valid boolean, unable to interpret input",
      };
    }
  }
}
function issuesFor(issues: readonly z.core.$ZodIssue[], c: Context) {
  const details = new Map<
    string,
    ReturnType<typeof describe> & { loc: (string | number)[]; input: string | string[] }
  >();
  for (const { path } of issues) {
    const [rawName, index] = path;
    const name = String(rawName);
    const values = c.req.queries(name) ?? [];
    const input =
      name === "collections" && typeof index !== "number"
        ? values
        : (values.at(typeof index === "number" ? index : -1) ?? "");
    const loc = ["query", name, ...(typeof index === "number" ? [index] : [])];
    details.set(loc.join("."), { loc, input, ...describe(name, input) });
  }
  return [...details.values()];
}

export function validateQuery<Schema extends z.ZodObject>(schema: Schema) {
  return validator("query", (raw, c) => {
    const values = Object.entries(raw).map(([name, value]) => {
      const items = typeof value === "string" ? [value] : value;
      return [name, name === "collections" ? items : items.at(-1)];
    });
    const result = schema.safeParse(Object.fromEntries(values));
    return result.success
      ? result.data
      : c.json({ detail: issuesFor(result.error.issues, c) }, 422);
  });
}
