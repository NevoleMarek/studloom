import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Input } from "@/components/ui/input";

afterEach(cleanup);

test("an input with an error is invalid and described by the error message", () => {
  render(<Input label="Title" error="Enter a title." />);

  const input = screen.getByLabelText("Title");

  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("alert").textContent).toBe("Enter a title.");
  expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
});
