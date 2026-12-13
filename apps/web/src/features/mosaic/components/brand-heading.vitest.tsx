import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandHeading } from "./brand-heading";

describe("BrandHeading", () => {
  it("renders project title", () => {
    render(<BrandHeading />);
    expect(
      screen.getByRole("heading", { name: "Studloom", level: 1 }),
    ).toBeInTheDocument();
  });
});
