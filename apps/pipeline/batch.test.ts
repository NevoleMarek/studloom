import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildJobs } from "./build-render-jobs-csv";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { withConnection } from "./parquet";
import { loadJobs } from "./render-jobs";

const compress = promisify(gzip);

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "tile-batch-test-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("tile elements retain their IDs and names in Parquet and become sorted distinct render jobs", async () => {
  const csv = {
    part_categories: "id,name\n1,TILES\n2,Plates\n",
    parts: 'part_num,name,part_cat_id\n3070b,"Tile, square",1\n3024,Plate,2\n',
    colors: "id,name,rgb,is_trans\n0,Black,05131D,f\n4,Red,B40000,f\n99,Unknown,invalid,f\n",
    elements:
      "part_num,color_id,element_id\n3070b,4,00042\n3070b,4,43\n3024,0,45\n3070b,0,46\n3070b,99,47\n",
  };
  await Promise.all(
    Object.entries(csv).map(async ([name, data]) =>
      Bun.write(path.join(directory, `${name}.csv.gz`), await compress(data)),
    ),
  );
  const parquet = path.join(directory, "tiles.parquet");
  const output = path.join(directory, "jobs.csv");
  const script = path.join(import.meta.dir, "fetch-rebrickable-tiles.ts");
  await Bun.$`${process.execPath} --no-env-file ${script} --base-url ${pathToFileURL(directory).href} -o ${parquet}`.quiet();
  const rows = await withConnection(async (connection) => {
    const result = await connection.runAndReadAll(
      "SELECT * FROM read_parquet(?) ORDER BY element_id",
      [parquet],
    );
    return result.getRows();
  });
  expect(rows).toEqual([
    ["3070b", 4n, "00042", "Tile, square", "Red", "B40000", 4n],
    ["3070b", 4n, "43", "Tile, square", "Red", "B40000", 4n],
    ["3070b", 0n, "46", "Tile, square", "Black", "05131D", 0n],
    ["3070b", 99n, "47", "Tile, square", "Unknown", "INVALID", null],
  ]);
  await buildJobs(["--from-parquet", parquet, "--include-metadata", "-o", output]);
  expect(await Bun.file(output).text()).toBe(
    "part_id,ldraw_color,color_id,element_id\n3070b,0,0,46\n3070b,4,4,00042\n",
  );
});

test("handwritten jobs resolve Rebrickable IDs and deduplicate normalized part numbers", async () => {
  const jobs = path.join(directory, "jobs.csv");
  const colors = path.join(directory, "colors.csv");
  await Bun.write(jobs, "\uFEFFPART NUM,Color ID\r\n3070b.DAT,91\r\n3070b,91\r\n98138,99\r\n");
  await Bun.write(colors, "id,LDraw_ColorID\n91,4\n99,\n");
  expect(await loadJobs(jobs, colors)).toEqual([{ part: "3070b", color: 4 }]);
});
