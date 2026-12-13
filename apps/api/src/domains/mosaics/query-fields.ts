import { MAX_BASEPLATE_SIDE, collectionKeySchema, fillStrategySchema } from "@lego-art/shared";
import { AppError, type QueryIssue } from "@api/app/errors";

type Problem = Omit<QueryIssue, "loc" | "input">;
function stringLimit(maximum: number): Problem {
  return {
    type: "string_too_long",
    msg: `String should have at most ${maximum} characters`,
    ctx: { max_length: maximum },
  };
}

function checkBounds(value: number, bounds: readonly [number, number] | undefined): Problem | null {
  if (bounds && value < bounds[0]) {
    return {
      type: "greater_than_equal",
      msg: `Input should be greater than or equal to ${bounds[0]}`,
      ctx: { ge: bounds[0] },
    };
  }
  if (bounds && value > bounds[1]) {
    return {
      type: "less_than_equal",
      msg: `Input should be less than or equal to ${bounds[1]}`,
      ctx: { le: bounds[1] },
    };
  }
  return null;
}

const integerPattern = /^[+-]?\d(?:_?\d)*(?:\.0(?:_?0)*)?$/u;
const floatPattern =
  /^[+-]?(?:(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:e[+-]?\d(?:_?\d)*)?|inf(?:inity)?|nan)$/iu;
function parseInteger(input: string, bounds?: readonly [number, number]) {
  const value = Number(input.replaceAll("_", ""));
  if (!integerPattern.test(input.trim())) {
    return {
      value,
      problem: {
        type: "int_parsing",
        msg: "Input should be a valid integer, unable to parse string as an integer",
      },
    };
  }
  return { value, problem: checkBounds(value, bounds) };
}

function listItemProblem(name: string, input: string) {
  const limit = name === "allowed" ? 128 : 32;
  const lengthPattern = name === "allowed" ? /^.{0,128}$/su : /^.{0,32}$/su;
  if (!lengthPattern.test(input)) {
    return stringLimit(limit);
  }
  if (name === "collections" && !collectionKeySchema.safeParse(input).success) {
    const pattern = "^(basic|printed|theme:[0-9]+)$";
    return {
      type: "string_pattern_mismatch",
      msg: `String should match pattern '${pattern}'`,
      ctx: { pattern },
    };
  }
  return null;
}

class UploadFields {
  public readonly issues: QueryIssue[] = [];
  public readonly query: URLSearchParams;
  public constructor(query: URLSearchParams) {
    this.query = query;
  }
  public last(name: string) {
    return this.query.getAll(name).at(-1) ?? null;
  }

  public integer(name: string, bounds?: readonly [number, number], required = false) {
    const input = this.last(name);
    if (input === null) {
      if (required) {
        this.issues.push({ type: "missing", loc: ["query", name], msg: "Field required", input });
      }
      return null;
    }
    const { value, problem } = parseInteger(input, bounds);
    if (problem) {
      this.issues.push({ ...problem, input, loc: ["query", name] });
    }
    return value;
  }

  public float(name: string) {
    const input = this.last(name);
    if (input === null) {
      return null;
    }
    if (!floatPattern.test(input.trim())) {
      this.issues.push({
        type: "float_parsing",
        msg: "Input should be a valid number, unable to parse string as a number",
        input,
        loc: ["query", name],
      });
    }
    return Number(input.replaceAll("_", ""));
  }

  public strategy() {
    const name = "fill_strategy";
    const input = this.last(name) ?? "balanced";
    const strategy = fillStrategySchema.safeParse(input);
    if (strategy.success) {
      return strategy.data;
    }
    const expected = "'balanced', 'fewer_pieces' or 'fewer_1x1_tiles'";
    this.issues.push({
      type: "literal_error",
      msg: `Input should be ${expected}`,
      input,
      loc: ["query", name],
      ctx: { expected },
    });
    return "balanced" as const;
  }

  public token() {
    const input = this.last("selection_id");
    if (input !== null && !/^.{0,32}$/su.test(input)) {
      this.issues.push({ ...stringLimit(32), input, loc: ["query", "selection_id"] });
    }
    return input;
  }

  public list(name: string, limit: number) {
    const values = this.query.getAll(name);
    if (values.length === 0) {
      return null;
    }
    if (values.length > limit) {
      this.issues.push({
        type: "too_long",
        msg: `List should have at most ${limit} items after validation, not ${values.length}`,
        loc: ["query", name],
        input: values,
        ctx: { field_type: "List", max_length: limit, actual_length: values.length },
      });
    } else {
      for (const [index, input] of values.entries()) {
        const problem = listItemProblem(name, input);
        if (problem) {
          this.issues.push({ ...problem, loc: ["query", name, index], input });
        }
      }
    }
    return values;
  }
}

export function readQueryFields(query: URLSearchParams) {
  const fields = new UploadFields(query);
  const dimensions = [1, MAX_BASEPLATE_SIDE] as const;
  const values = {
    width: fields.integer("width", dimensions, true) ?? 0,
    height: fields.integer("height", dimensions, true) ?? 0,
    strategy: fields.strategy(),
    selectionId: fields.token(),
    cap: fields.integer("max_copies_per_part", [1, MAX_BASEPLATE_SIDE ** 2]),
    size: fields.integer("baseplate_size"),
    color: fields.integer("baseplate_color_id"),
    collections: fields.list("collections", 500),
    crop: Object.fromEntries(
      ["x", "y", "width", "height"].map((field) => [field, fields.float(`crop_${field}`)]),
    ),
    allowed: fields.list("allowed", 256),
  };
  if (fields.issues.length > 0) {
    throw new AppError(422, "Invalid query parameters", fields.issues);
  }
  return values;
}
