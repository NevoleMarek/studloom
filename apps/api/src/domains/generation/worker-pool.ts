import { Worker } from "node:worker_threads";
import { AppError } from "@api/app/errors";
import type { GenerationOptions, generateMosaic } from "./index";

type Arguments = Parameters<typeof generateMosaic>;
type Mosaic = Awaited<ReturnType<typeof generateMosaic>>;
export type GenerationReply =
  | { mosaic: Mosaic }
  | { failure: Pick<AppError, "status" | "detail" | "message"> | null };

interface Job {
  args: Arguments;
  resolve: (mosaic: Mosaic) => void;
  reject: (error: Error) => void;
  removeAbortListener: () => void;
}

const queue: Job[] = [];
const idle: Worker[] = [];
const active = new Map<Worker, Job>();
// Each waiting job retains its uploaded image and resolved catalog.
const maxWorkers = 2;
const maxWaiting = 8;

function finish(worker: Worker) {
  const job = active.get(worker);
  active.delete(worker);
  job?.removeAbortListener();
  return job;
}

function discard(worker: Worker) {
  const index = idle.indexOf(worker);
  if (index !== -1) {
    idle.splice(index, 1);
  }
  finish(worker)?.reject(new Error("Generation worker stopped."));
  dispatch();
}

function createWorker() {
  const entry = import.meta.path.endsWith(".ts") ? "./worker-entry.ts" : "./worker-entry.js";
  const worker = new Worker(new URL(entry, import.meta.url));
  worker.on("message", (reply: GenerationReply) => {
    const job = finish(worker);
    if (job) {
      if ("mosaic" in reply) {
        job.resolve(reply.mosaic);
      } else {
        const error = reply.failure;
        job.reject(
          error
            ? new AppError(error.status, error.message, error.detail)
            : new Error("Generation failed."),
        );
      }
    }
    worker.unref();
    idle.push(worker);
    dispatch();
  });
  worker.on("error", () => {
    discard(worker);
  });
  worker.on("exit", () => {
    discard(worker);
  });
  return worker;
}

function dispatch() {
  while (queue.length > 0 && active.size < maxWorkers) {
    const job = queue.shift();
    if (!job) {
      return;
    }
    start(job);
  }
}

function start(job: Job) {
  let worker: Worker | undefined;
  try {
    worker = idle.pop() ?? createWorker();
    worker.ref();
    active.set(worker, job);
    worker.postMessage(job.args, []);
  } catch (error) {
    job.removeAbortListener();
    job.reject(error instanceof Error ? error : new Error("Generation dispatch failed."));
    if (worker) {
      void worker.terminate();
    }
  }
}

export async function generateMosaicInWorker(
  bytes: Uint8Array,
  { signal, ...options }: GenerationOptions & { signal?: AbortSignal },
  entries: Arguments[2],
): Promise<Mosaic> {
  signal?.throwIfAborted();
  if (queue.length >= maxWaiting) {
    throw new AppError(503, "Generation is busy. Try again later.");
  }
  const { promise, resolve, reject } = Promise.withResolvers<Mosaic>();
  const abort = () => {
    const index = queue.indexOf(job);
    if (index !== -1) {
      queue.splice(index, 1);
    }
    // Let active native image operations finish before reusing their worker.
    reject(new DOMException("Request aborted.", "AbortError"));
  };
  const job: Job = {
    args: [bytes, options, entries],
    resolve,
    reject,
    removeAbortListener: () => signal?.removeEventListener("abort", abort),
  };
  signal?.addEventListener("abort", abort, { once: true });
  queue.push(job);
  dispatch();
  return promise;
}
