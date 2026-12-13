import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import { parseArgs } from "node:util";
import { UsageError, required, runCommand, writeOutput } from "./cli";
import { integer } from "./csv";
import { type Job, loadJobs } from "./render-jobs";

const demo = ["3070b", "98138pb01"].flatMap((part) => [0, 4].map((color) => ({ part, color })));

interface RenderOptions {
  output: string;
  library: string;
  width: number;
  height: number;
  viewpoint: string;
  prefix: string;
}

async function render(job: Job, directory: string, options: RenderOptions) {
  const { part, color } = job;
  const relative = `mosaic-assets/${part}/${color}.png`;
  const ldr = paths.join(directory, "single.ldr");
  const png = paths.join(directory, "single.png");
  await Bun.write(
    ldr,
    `0 FILE single.ldr\n0 Single part render\n1 ${color} 0 0 0 1 0 0 0 1 0 0 0 1 ${part}.dat\n0 NOFILE\n`,
  );
  await rm(png, { force: true });
  const source = await rasterize({ ldr, png }, options, job);
  await writeOutput(paths.join(options.output, relative), async (path) => copyFile(source, path));
  return `${options.prefix}/${relative}`;
}

async function rasterize(files: { ldr: string; png: string }, options: RenderOptions, job: Job) {
  try {
    const process = Bun.spawn(
      [
        "xvfb-run",
        "-a",
        Bun.env.LEOCAD_BIN ?? "leocad",
        files.ldr,
        "-l",
        options.library,
        "-i",
        files.png,
        "-w",
        String(options.width),
        "-h",
        String(options.height),
        "--orthographic",
        "--viewpoint",
        options.viewpoint,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    if ((await process.exited) !== 0) {
      throw new Error(`LeoCAD exited with status ${process.exitCode}`);
    }
    return files.png;
  } catch (error) {
    process.stderr.write(`LeoCAD render failed for ${job.part} color ${job.color}\n`);
    const source = paths.join(import.meta.dir, "placeholder.png");
    if (!(await Bun.file(source).exists())) {
      throw error;
    }
    return source;
  }
}

function argumentsForRender(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      "output-dir": { type: "string" },
      "ldraw-dir": { type: "string", default: Bun.env.LDRAWDIR ?? "/ldraw" },
      revision: { type: "string" },
      width: { type: "string", default: "128" },
      height: { type: "string", default: "128" },
      demo: { type: "boolean" },
      "jobs-csv": { type: "string" },
      "colors-csv": { type: "string" },
      "public-base-url": { type: "string", default: "" },
      viewpoint: { type: "string", default: "top" },
      help: { type: "boolean", short: "h" },
    },
  });
  return values;
}

type Values = ReturnType<typeof argumentsForRender>;

export async function renderTiles(args: string[]) {
  const values = argumentsForRender(args);
  if (values.help === true) {
    process.stdout.write(
      "render-tiles --output-dir DIR --revision REV (--demo | --jobs-csv FILE) [--colors-csv FILE] [--ldraw-dir DIR] [--width N] [--height N] [--viewpoint NAME] [--public-base-url URL]\n",
    );
    return;
  }
  const options = renderOptions(values);
  const revision = required(values.revision, "revision");
  await renderBatch(await chooseJobs(values), options, revision);
}

async function chooseJobs(values: Values) {
  if (Boolean(values.demo) === Boolean(values["jobs-csv"])) {
    throw new UsageError("Choose exactly one of --demo and --jobs-csv");
  }
  return values.demo === true
    ? demo
    : loadJobs(required(values["jobs-csv"], "jobs-csv"), values["colors-csv"]);
}

function renderOptions(values: Values) {
  const width = integer(values.width);
  const height = integer(values.height);
  if (width === null || height === null) {
    throw new UsageError("Width and height must be integers");
  }
  return {
    output: required(values["output-dir"], "output-dir"),
    library: values["ldraw-dir"],
    width,
    height,
    viewpoint: values.viewpoint,
    prefix: values["public-base-url"].replace(/\/+$/u, ""),
  };
}

async function renderBatch(jobs: Job[], options: RenderOptions, revision: string) {
  const directory = await mkdtemp(paths.join(tmpdir(), "tile-render-"));
  try {
    // One LeoCAD process owns the temporary model and image at a time.
    const entries = await Array.fromAsync(
      jobs,
      async (job) => [`${job.part}|${job.color}`, await render(job, directory, options)] as const,
    );
    const tiles = Object.fromEntries(entries);
    await writeOutput(paths.join(options.output, "manifest.json"), async (path) => {
      await Bun.write(path, JSON.stringify({ revision, tiles }, null, 2));
    });
    process.stdout.write(`Wrote manifest and ${jobs.length} tiles under ${options.output}\n`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  void runCommand(async () => renderTiles(Bun.argv.slice(2)));
}
