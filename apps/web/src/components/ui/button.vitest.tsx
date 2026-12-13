import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";

afterEach(cleanup);

test("a loading button keeps its name, is busy and ignores clicks", () => {
  const onClick = vi.fn<() => void>();
  render(
    <Button loading onClick={onClick}>
      Save
    </Button>,
  );

  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
  fireEvent.click(button);

  expect(button.disabled).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(onClick).not.toHaveBeenCalled();
});
