import { expect, test } from "bun:test";
import { parseConfig } from "@api/app/config";

test("a bad PORT and an empty APP_VERSION fail together, each named", () => {
  expect(() => parseConfig({ PORT: "eighty", APP_VERSION: "" })).toThrow(
    /PORT: [\s\S]*APP_VERSION: /u,
  );
});

test("unset optional variables take their defaults, version dev included", () => {
  const config = parseConfig({});

  expect(config).toMatchObject({ API_HOST: "127.0.0.1", PORT: 8000, APP_VERSION: "dev" });
});
