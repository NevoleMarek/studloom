import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BrickLinkExport as ExportReport } from "../lib/mosaic-types";
import { BrickLinkExport } from "./bricklink-export";

const SERVER_XML =
  "<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3070</ITEMID><COLOR>11</COLOR><MINQTY>4</MINQTY></ITEM></INVENTORY>";
const SERVER_PARTIAL_XML = SERVER_XML.replace("<MINQTY>4", "<MINQTY>3");
const SERVER_CSV =
  "Catalog part,Catalog color,Physical quantity,Reason\nunknown-print,4,1,Missing BrickLink part mapping";

const complete: ExportReport = {
  mosaic_id: "mosaic-1",
  mapping_version: "explicit-v1",
  sources: [
    {
      name: "LDraw explicit mappings",
      url: "https://library.ldraw.org/",
      license: "CC BY 4.0",
    },
  ],
  total_pieces: 4,
  mapped_pieces: 4,
  total_rows: 2,
  mapped_rows: 2,
  items: [{ part_id: "3070", color_id: 11, quantity: 4 }],
  omissions: [],
};
const partial: ExportReport = {
  ...complete,
  mapped_pieces: 3,
  mapped_rows: 1,
  items: [{ part_id: "3070", color_id: 11, quantity: 3 }],
  omissions: [
    {
      part_id: "unknown-print",
      color_id: 4,
      quantity: 1,
      reasons: ["Missing BrickLink part mapping"],
    },
  ],
};

let fetched: ReturnType<typeof vi.fn>;
let downloaded: string[];
let downloadedBlobs: Blob[];
let currentReport: ExportReport;
let writeText: ReturnType<typeof vi.fn>;
beforeEach(() => {
  downloaded = [];
  downloadedBlobs = [];
  currentReport = complete;
  writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn((blob: Blob) => {
        downloadedBlobs.push(blob);
        return "blob:download";
      });
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloaded.push(this.download);
  });
  fetched = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/bricklink"))
      return new Response(JSON.stringify(currentReport), {
        headers: { "Content-Type": "application/json" },
      });
    if (url.pathname.endsWith(".xml"))
      return new Response(
        url.searchParams.get("allow_partial") === "true"
          ? SERVER_PARTIAL_XML
          : SERVER_XML,
        { headers: { "Content-Type": "application/xml" } },
      );
    if (url.pathname.endsWith(".csv")) return new Response(SERVER_CSV);
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openExport() {
  const button = screen.getByRole("button", {
    name: "Copy XML",
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  return screen.findByRole("dialog", { name: "BrickLink XML" });
}
function consent() {
  return screen.getByRole("checkbox", { name: /I accept an incomplete list/ });
}
function partialCopy() {
  return screen.getByRole("button", { name: "Copy XML" });
}

it("silently prepares complete XML and copies exact server bytes synchronously from the click", async () => {
  let resolveCopy!: () => void;
  writeText.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        resolveCopy = resolve;
      }),
  );
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  const copy = screen.getByRole("button", {
    name: "Copy XML",
  });
  await waitFor(() => expect(copy).toBeEnabled());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Mapped|All 4 pieces|Incomplete list/),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Export details")).not.toBeInTheDocument();
  const requests = fetched.mock.calls.length;
  fireEvent.click(copy);
  expect(writeText).toHaveBeenCalledWith(SERVER_XML);
  expect(fetched).toHaveBeenCalledTimes(requests);
  expect(downloaded).toEqual([]);
  expect(copy).toBeDisabled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(copy.querySelector(".copy-check")).toBeNull();
  await act(async () => resolveCopy());
  expect(copy.querySelector(".copy-check")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveClass("sr-only");
  expect(screen.getByRole("status")).toHaveTextContent(
    "XML copied to clipboard",
  );
});

it("offers the BrickLink upload link alongside Copy XML without a download action", async () => {
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Copy XML" })).toBeEnabled(),
  );
  expect(
    screen.queryByRole("button", { name: "Download XML" }),
  ).not.toBeInTheDocument();
  const upload = screen.getByRole("link", { name: "Open BrickLink (new tab)" });
  expect(upload).toHaveAttribute(
    "href",
    "https://www.bricklink.com/v2/wanted/upload.page",
  );
  expect(upload).toHaveAttribute("target", "_blank");
  expect(upload).toHaveAttribute("rel", "noopener noreferrer");
});

it("requests consent contextually, fetches partial XML without exporting, then copies only from a fresh click", async () => {
  currentReport = partial;
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  expect(
    screen.getByText("1 piece has missing or ambiguous mappings."),
  ).toBeInTheDocument();
  expect(partialCopy()).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: /Download.*XML/i }),
  ).not.toBeInTheDocument();
  expect(fetched).toHaveBeenCalledTimes(1);
  fireEvent.click(consent());
  await waitFor(() => expect(partialCopy()).toBeEnabled());
  expect(fetched.mock.calls.at(-1)?.[0]).toContain(
    "bricklink.xml?allow_partial=true",
  );
  expect(writeText).not.toHaveBeenCalled();
  expect(downloaded).toEqual([]);
  const requests = fetched.mock.calls.length;
  fireEvent.click(partialCopy());
  expect(writeText).toHaveBeenCalledWith(SERVER_PARTIAL_XML);
  expect(fetched).toHaveBeenCalledTimes(requests);
  await waitFor(() => expect(partialCopy()).toBeEnabled());
  fireEvent.click(consent());
  expect(partialCopy()).toBeDisabled();
  expect(screen.queryByText("XML copied to clipboard")).not.toBeInTheDocument();
});

it("keeps omissions and provenance behind details and downloads the exact omissions CSV", async () => {
  currentReport = partial;
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  expect(
    screen.getByText("Export details", { selector: "summary" }).parentElement,
  ).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("Export details", { selector: "summary" }));
  expect(screen.getByText(/Mapped 3 of 4 pieces/)).toHaveTextContent(
    "explicit-v1",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Download omissions CSV" }),
  );
  await waitFor(() =>
    expect(downloaded).toEqual(["mosaic-bricklink-omissions.csv"]),
  );
  expect(await downloadedBlobs[0].text()).toBe(SERVER_CSV);
});

it("Cancel discards pending partial XML and reopens without consent or an export", async () => {
  currentReport = partial;
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  let resolveXml!: (response: Response) => void;
  fetched.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveXml = resolve;
      }),
  );
  fireEvent.click(consent());
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await act(async () => resolveXml(new Response(SERVER_PARTIAL_XML)));
  await openExport();
  expect(consent()).not.toBeChecked();
  expect(partialCopy()).toBeDisabled();
  expect(writeText).not.toHaveBeenCalled();
  expect(downloaded).toEqual([]);
});

it("ignores revoked partial preparation after consent is reaccepted", async () => {
  currentReport = partial;
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  let resolveOld!: (response: Response) => void;
  fetched.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveOld = resolve;
      }),
  );
  fireEvent.click(consent());
  fireEvent.click(consent());
  fireEvent.click(consent());
  await waitFor(() => expect(partialCopy()).toBeEnabled());
  await act(async () =>
    resolveOld(new Response("<INVENTORY>stale XML</INVENTORY>")),
  );
  fireEvent.click(partialCopy());
  expect(writeText).toHaveBeenCalledWith(SERVER_PARTIAL_XML);
});

it("clears the dialog and partial consent when a new mosaic replaces pending XML", async () => {
  currentReport = partial;
  const view = render(<BrickLinkExport mosaicId="first" />);
  await openExport();
  let resolveXml!: (response: Response) => void;
  fetched.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveXml = resolve;
      }),
  );
  fireEvent.click(consent());
  view.rerender(<BrickLinkExport mosaicId="second" />);
  await act(async () => resolveXml(new Response(SERVER_PARTIAL_XML)));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await openExport();
  expect(consent()).not.toBeChecked();
  expect(partialCopy()).toBeDisabled();
  expect(writeText).not.toHaveBeenCalled();
  expect(downloaded).toEqual([]);
});

it("ignores a replaced mosaic's report and clipboard completion", async () => {
  let resolveReport!: (response: Response) => void;
  fetched.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveReport = resolve;
      }),
  );
  const view = render(<BrickLinkExport mosaicId="old" />);
  view.rerender(<BrickLinkExport mosaicId="current" />);
  const copy = screen.getByRole("button", {
    name: "Copy XML",
  });
  await waitFor(() => expect(copy).toBeEnabled());
  await act(async () => resolveReport(new Response(JSON.stringify(partial))));
  let resolveCopy!: () => void;
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        resolveCopy = resolve;
      }),
  );
  fireEvent.click(copy);
  expect(writeText).toHaveBeenCalledWith(SERVER_XML);
  view.rerender(<BrickLinkExport mosaicId={null} />);
  await act(async () => resolveCopy());
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy XML" })).toBeDisabled();
});

it("offers an export retry after an HTML service outage during XML preparation", async () => {
  fetched
    .mockResolvedValueOnce(new Response(JSON.stringify(complete)))
    .mockResolvedValueOnce(
      new Response("<html>Bad gateway</html>", { status: 502 }),
    );
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "BrickLink export is unavailable (HTTP 502). Try again in a moment.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Copy XML" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Copy XML" }));
  expect(writeText).toHaveBeenCalledWith(SERVER_XML);
});

it("shows expired errors only on export invocation and offers no retry or empty partial list", async () => {
  fetched.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        detail: "Mosaic not found or no longer in this server's cache.",
      }),
      { status: 404 },
    ),
  );
  const view = render(<BrickLinkExport mosaicId="expired" />);
  await openExport();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "This export has expired. Save the project and reopen the .legoart file to export this build.",
  );
  expect(
    screen.queryByRole("button", { name: "Retry" }),
  ).not.toBeInTheDocument();
  currentReport = { ...partial, mapped_pieces: 0, mapped_rows: 0, items: [] };
  view.rerender(<BrickLinkExport mosaicId="zero" />);
  await openExport();
  expect(
    screen.getByText("No mapped pieces can be exported."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Copy XML" }),
  ).not.toBeInTheDocument();
  expect(writeText).not.toHaveBeenCalled();
  expect(downloaded).toEqual([]);
});

it.each([
  "insecure context",
  "missing clipboard",
  "clipboard rejection",
  "synchronous clipboard throw",
])("offers the exact XML for manual copying after %s", async (reason) => {
  if (reason === "insecure context") vi.stubGlobal("isSecureContext", false);
  else if (reason === "missing clipboard") vi.stubGlobal("navigator", {});
  else if (reason === "clipboard rejection")
    writeText.mockRejectedValueOnce(
      new DOMException("Denied", "NotAllowedError"),
    );
  else
    writeText.mockImplementationOnce(() => {
      throw new DOMException("Denied", "NotAllowedError");
    });
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Couldn’t copy XML. Copy it manually below.",
  );
  if (reason === "insecure context" || reason === "missing clipboard")
    expect(writeText).not.toHaveBeenCalled();
  else expect(writeText).toHaveBeenCalledExactlyOnceWith(SERVER_XML);
  fireEvent.click(screen.getByText("Copy manually", { selector: "summary" }));
  expect(screen.getByRole("textbox", { name: "XML" })).toHaveValue(SERVER_XML);
  expect(screen.getByRole("textbox", { name: "XML" })).toHaveAttribute(
    "readonly",
  );
  expect(
    screen.queryByRole("button", { name: /Download.*XML/i }),
  ).not.toBeInTheDocument();
});

it("clears prior successful copy feedback when the next clipboard write is rejected", async () => {
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  const copy = screen.getByRole("button", {
    name: "Copy XML",
  });
  await waitFor(() => expect(copy).toBeEnabled());
  fireEvent.click(copy);
  await screen.findByText("XML copied to clipboard");
  writeText.mockRejectedValueOnce(
    new DOMException("Denied", "NotAllowedError"),
  );
  fireEvent.click(copy);
  await screen.findByRole("alert");
  expect(screen.queryByText("XML copied to clipboard")).not.toBeInTheDocument();
  expect(writeText).toHaveBeenCalledTimes(2);
});

it("retries failed partial preparation with consent preserved without automatically copying", async () => {
  currentReport = partial;
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  await openExport();
  fetched.mockRejectedValueOnce(new Error("Network unavailable"));
  fireEvent.click(consent());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "BrickLink export could not be reached. Check your connection and try again.",
  );
  expect(consent()).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(partialCopy()).toBeEnabled());
  expect(fetched.mock.calls.at(-1)?.[0]).toContain("allow_partial=true");
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.click(partialCopy());
  expect(writeText).toHaveBeenCalledWith(SERVER_PARTIAL_XML);
});

it("clears successful copy feedback after five seconds", async () => {
  render(<BrickLinkExport mosaicId="mosaic-1" />);
  const copy = screen.getByRole("button", {
    name: "Copy XML",
  });
  await waitFor(() => expect(copy).toBeEnabled());
  vi.useFakeTimers();
  await act(async () => fireEvent.click(copy));
  expect(screen.getByRole("status")).toHaveTextContent(
    "XML copied to clipboard",
  );
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
