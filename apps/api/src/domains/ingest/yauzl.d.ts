import type { Readable } from "node:stream";
import type { Entry, Options, ZipFile } from "yauzl";
// Yauzl 3.4 provides promise-based operations absent from @types/yauzl 2.
declare module "yauzl" {
  export function openPromise(path: string, options?: Options): Promise<ZipFile>;
  interface ZipFile {
    readonly eachEntry: () => AsyncIterable<Entry>;
    readonly openReadStreamPromise: (entry: Entry) => Promise<Readable>;
  }
}
