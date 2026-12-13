export interface MosaicExample {
  id: string;
  title: string;
  src: string;
  recipe: {
    allowedPartIds: readonly string[];
    columns: number;
    rows: number;
    size: 32 | 48;
  };
}

const directory = `${import.meta.env.BASE_URL}examples/`;

export const mosaicExamples: readonly MosaicExample[] = [
  {
    id: "kingfisher",
    title: "Kingfisher in pixels",
    src: `${directory}kingfisher.png`,
    recipe: { allowedPartIds: ["3070b"], columns: 1, rows: 1, size: 32 },
  },
  {
    id: "red-scarf",
    title: "Red scarf in round tiles",
    src: `${directory}red-scarf.png`,
    recipe: { allowedPartIds: ["98138"], columns: 1, rows: 1, size: 48 },
  },
  {
    id: "sunlit-arcade",
    title: "Sunlit arcade in relief",
    src: `${directory}sunlit-arcade.png`,
    recipe: {
      allowedPartIds: ["3070b", "3004"],
      columns: 1,
      rows: 1,
      size: 32,
    },
  },
  {
    id: "record-room",
    title: "Record room and piano keys",
    src: `${directory}record-room.png`,
    recipe: {
      allowedPartIds: ["2431pr0142", "3070b"],
      columns: 1,
      rows: 1,
      size: 32,
    },
  },
  {
    id: "alpine-crossing",
    title: "Alpine crossing on two plates",
    src: `${directory}alpine-crossing.png`,
    recipe: {
      allowedPartIds: ["3070b", "3069b", "3068b"],
      columns: 2,
      rows: 1,
      size: 32,
    },
  },
];
