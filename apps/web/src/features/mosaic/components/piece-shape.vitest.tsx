import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PieceShape } from "./piece-shape";

afterEach(cleanup);

it("leaves a round tile's center hole and outside corners transparent", () => {
  const { container } = render(
    <div>
      <PieceShape
        width={2}
        height={2}
        profile={{
          // An octagonal sample keeps the contour readable; production circles
          // use the same contract with more points.
          outline: [
            [2, 1],
            [1.7, 1.7],
            [1, 2],
            [0.3, 1.7],
            [0, 1],
            [0.3, 0.3],
            [1, 0],
            [1.7, 0.3],
          ],
          holes: [
            [
              [1.3, 1],
              [1, 1.3],
              [0.7, 1],
              [1, 0.7],
            ],
          ],
          studs: [],
          surface: "flat",
        }}
      />
    </div>,
  );
  const face = container.querySelector('path[fill-rule="evenodd"]')!;
  expect(face).toHaveAttribute(
    "d",
    "M2,1L1.7,1.7L1,2L0.3,1.7L0,1L0.3,0.3L1,0L1.7,0.3ZM1.3,1L1,1.3L0.7,1L1,0.7Z",
  );
  // The same hole also cuts shading and studs, so a highlight cannot fill it.
  expect(container.querySelector("clipPath path")).toHaveAttribute(
    "d",
    face.getAttribute("d"),
  );
  expect(container.querySelector("clipPath path")).toHaveAttribute(
    "clip-rule",
    "evenodd",
  );
  expect(container.querySelector("rect")).toBeNull();
  expect(container.querySelector("circle")).toBeNull();
});

it("rotates a 1 by 2 roof slope and its single high-end stud into a 2 by 1 envelope", () => {
  const { container } = render(
    <PieceShape
      width={2}
      height={1}
      rotation={90}
      heightLdu={24}
      // The compatibility connection says stud, but the profile restricts the
      // stud to the high flat row of a 3040 roof slope.
      topConnection="stud"
      profile={{
        outline: [
          [0, 0],
          [1, 0],
          [1, 2],
          [0, 2],
        ],
        holes: [],
        studs: [[0.5, 1.5]],
        surface: "slope",
        slope_axis: "y",
        low_height_ldu: 4,
      }}
    />,
  );
  expect(container.querySelector("svg")).toHaveAttribute("viewBox", "0 0 2 1");
  expect(container.querySelector("svg > g")).toHaveAttribute(
    "transform",
    "translate(2 0) rotate(90)",
  );
  expect(container.querySelector('path[fill-rule="evenodd"]')).toHaveAttribute(
    "d",
    "M0,0L1,0L1,2L0,2Z",
  );
  const studs = container.querySelectorAll('circle[r=".3"]');
  expect(studs).toHaveLength(1);
  expect(studs[0]).toHaveAttribute("cx", "0.5");
  expect(studs[0]).toHaveAttribute("cy", "1.5");
  // Only the lower y=0..1 section slopes; y=1..2 is the flat stud strip.
  expect(container.querySelector("rect")).toHaveAttribute("height", "1");
  expect(container.querySelector("linearGradient")).toHaveAttribute("y1", "0");
  expect(container.querySelector("linearGradient")).toHaveAttribute("y2", "1");
});
