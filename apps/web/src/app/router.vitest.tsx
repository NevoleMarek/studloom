import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { router } from "./router";

let available = false;
vi.mock("@/features/mosaic", () => ({
  MosaicCreator() {
    if (!available) {
      throw new Error("Render failed");
    }
    return <main>Recovered editor</main>;
  },
}));

afterEach(cleanup);

it("lets the user retry a failed editor route without refreshing the page", async () => {
  router.update({ history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(<RouterProvider router={router} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Unsaved edits may be lost.");
  available = true;
  fireEvent.click(screen.getByRole("button", { name: "Retry editor" }));
  await screen.findByText("Recovered editor");
  expect(screen.queryByRole("alert")).toBeNull();
});
