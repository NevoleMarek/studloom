export interface RegularPart {
  ldraw_id: string;
  width: number;
  depth: number;
  height: number;
  top_connection: "flat" | "stud";
}

// Explicit Rebrickable identities and reviewed rectangular attachment contracts.
const models = [
  ["2445", "2445.dat", 2, 12, 8, "stud"],
  ["2456", "2456.dat", 2, 6, 24, "stud"],
  ["3006", "3006.dat", 2, 10, 24, "stud"],
  ["3007", "3007.dat", 2, 8, 24, "stud"],
  ["3008", "3008.dat", 1, 8, 24, "stud"],
  ["3009", "3009.dat", 1, 6, 24, "stud"],
  ["3034", "3034.dat", 2, 8, 8, "stud"],
  ["3460", "3460.dat", 1, 8, 8, "stud"],
  ["3666", "3666.dat", 1, 6, 8, "stud"],
  ["3795", "3795.dat", 2, 6, 8, "stud"],
  ["3832", "3832.dat", 2, 10, 8, "stud"],
  ["4162", "4162.dat", 1, 8, 8, "flat"],
  ["4477", "4477.dat", 1, 10, 8, "stud"],
  ["60479", "60479.dat", 1, 12, 8, "stud"],
  ["6111", "6111.dat", 1, 10, 24, "stud"],
  ["6112", "6112.dat", 1, 12, 24, "stud"],
  ["6636", "6636.dat", 1, 6, 8, "flat"],
  ["69729", "69729.dat", 2, 6, 8, "flat"],
  ["78329", "78329.dat", 1, 5, 8, "stud"],
  ["3070b", "3070b.dat", 1, 1, 8, "flat"],
  ["3069b", "3069b.dat", 1, 2, 8, "flat"],
  ["63864", "63864.dat", 1, 3, 8, "flat"],
  ["3068b", "3068b.dat", 2, 2, 8, "flat"],
  ["26603", "26603.dat", 2, 3, 8, "flat"],
  ["2431", "2431.dat", 1, 4, 8, "flat"],
  ["87079", "87079.dat", 2, 4, 8, "flat"],
  ["1751", "1751.dat", 4, 4, 8, "flat"],
  ["3710", "3710.dat", 1, 4, 8, "stud"],
  ["3020", "3020.dat", 2, 4, 8, "stud"],
  ["3031", "3031.dat", 4, 4, 8, "stud"],
  ["3010", "3010.dat", 1, 4, 24, "stud"],
  ["3001", "3001.dat", 2, 4, 24, "stud"],
  ["11212", "11212.dat", 3, 3, 8, "stud"],
  ["3024", "3024.dat", 1, 1, 8, "stud"],
  ["3023", "3023.dat", 1, 2, 8, "stud"],
  ["3623", "3623.dat", 1, 3, 8, "stud"],
  ["3022", "3022.dat", 2, 2, 8, "stud"],
  ["3021", "3021.dat", 2, 3, 8, "stud"],
  ["3005", "3005.dat", 1, 1, 24, "stud"],
  ["3004", "3004.dat", 1, 2, 24, "stud"],
  ["3622", "3622.dat", 1, 3, 24, "stud"],
  ["3003", "3003.dat", 2, 2, 24, "stud"],
  ["3002", "3002.dat", 2, 3, 24, "stud"],
] as const;

export const REGULAR_PARTS: Record<string, RegularPart> = Object.fromEntries(
  models.map(([id, ldraw_id, width, depth, height, top_connection]) => [
    id,
    { ldraw_id, width, depth, height, top_connection },
  ]),
);
Object.setPrototypeOf(REGULAR_PARTS, null);
