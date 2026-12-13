import { parentPort } from "node:worker_threads";
import { AppError } from "@api/app/errors";
import { generateMosaic } from "./index";
import type { GenerationReply } from "./worker-pool";

const channel = parentPort;
if (!channel) {
  throw new Error("Generation worker requires a parent port.");
}

async function generate(args: Parameters<typeof generateMosaic>) {
  let reply: GenerationReply;
  try {
    reply = { mosaic: await generateMosaic(...args) };
  } catch (error) {
    reply =
      error instanceof AppError
        ? { failure: { status: error.status, detail: error.detail, message: error.message } }
        : { failure: null };
  }
  parentPort?.postMessage(reply, []);
}

channel.on("message", (args: Parameters<typeof generateMosaic>) => {
  void generate(args);
});
