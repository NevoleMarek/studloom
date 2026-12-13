import { expect, test } from "bun:test";
import { MIB, readUpload } from "./upload";

function formRequest(form: FormData) {
  return new Request("http://local/mosaics", { method: "POST", body: form });
}

async function uploadFailure(request: Request): Promise<unknown> {
  try {
    await readUpload(request, 32, 32);
  } catch (error) {
    return error;
  }
  throw new Error("Expected upload to fail");
}

test.each([
  "not json",
  "[]",
  '{"width":true,"height":32,"cells":"0"}',
  `{"width":32.0,"height":32,"cells":"${"1".repeat(1024)}"}`,
  JSON.stringify({ width: "32", height: 32, cells: "0".repeat(1024) }),
  JSON.stringify({ width: 32, height: 32, cells: "1".repeat(1023) }),
  JSON.stringify({ width: 32, height: 32, cells: `${"0".repeat(1023)}4` }),
  JSON.stringify({ width: 48, height: 48, cells: "0".repeat(2304) }),
  JSON.stringify({ width: 32, height: 32, cells: "0".repeat(1024), unexpected: true }),
])("an invalid or mismatched mask returns a 422 upload error (%#)", async (mask) => {
  const form = new FormData();
  form.set("image", new Blob(["bytes"]), "test.png");
  form.set("piece_type_mask", mask);
  expect(await uploadFailure(formRequest(form))).toMatchObject({ status: 422 });
});

test.each([
  "duplicate image",
  "duplicate mask",
  "unknown field",
  "mask file",
  "image text",
] as const)("multipart %s returns a 422 upload error", async (invalid) => {
  const form = new FormData();
  form.append("image", new Blob(["image"]), "test.png");
  const entries = {
    "duplicate image": () => {
      form.append("image", new Blob(["second"]), "b.png");
    },
    "duplicate mask": () => {
      form.append("piece_type_mask", "{}");
      form.append("piece_type_mask", "{}");
    },
    "unknown field": () => {
      form.append("unknown", "test");
    },
    "mask file": () => {
      form.append("piece_type_mask", new Blob(["{}"]), "mask.json");
    },
    "image text": () => {
      form.set("image", "image");
    },
  };
  entries[invalid]();
  expect(await uploadFailure(formRequest(form))).toMatchObject({ status: 422 });
});

test("a truncated closing delimiter cannot silently remove the painted constraints", async () => {
  const form = new FormData();
  form.set("image", new Blob(["image"]), "image.png");
  form.set("piece_type_mask", "{}");
  const complete = formRequest(form);
  const headers = new Headers(complete.headers);
  const body = await complete.text();
  const truncated = new Request(complete.url, {
    method: "POST",
    headers,
    body: body.slice(0, body.indexOf('name="piece_type_mask"') + 20),
  });
  expect(await uploadFailure(truncated)).toMatchObject({ status: 422 });
});

test("exactly 25 MiB of image data fits beside a mask in a multipart upload", async () => {
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(25 * MIB)]), "large.png");
  form.set("piece_type_mask", JSON.stringify({ width: 32, height: 32, cells: "1".repeat(1024) }));
  const { bytes, mask } = await readUpload(formRequest(form), 32, 32);
  expect(bytes.byteLength).toBe(25 * MIB);
  expect(mask?.cells).toHaveLength(1024);
});

test("the separate image limit rejects an oversized file even when its multipart body fits", async () => {
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(25 * MIB + 1)]), "large.png");
  expect(await uploadFailure(formRequest(form))).toMatchObject({
    status: 413,
    message: "Upload must be 25 MiB or smaller.",
  });
});

test("an oversized multipart body stops before parsing its fields", async () => {
  const request = new Request("http://local/mosaics", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=sample" },
    body: new Uint8Array(25 * MIB + 128 * 1024 + 1),
  });
  expect(await uploadFailure(request)).toMatchObject({ status: 413 });
});
