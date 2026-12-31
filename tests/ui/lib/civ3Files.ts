// Made-up files in the formats of Civilization III's art, so that no test needs one of the game's: each picture is one
//  flat colour for each cell.

type Rgb = [number, number, number];

const uint16 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff],
  uint32 = (value: number): number[] => [
    ...uint16(value & 0xffff),
    ...uint16(value >>> 16),
  ],
  palette = (colour: (index: number) => Rgb): number[] =>
    Array.from({ length: 256 }, (_, index) => colour(index)).flat();

/** A PCX sheet, each pixel an entry of its palette. */
export const pcx = (
  width: number,
  height: number,
  pixel: (x: number, y: number) => number,
  colour: (index: number) => Rgb = (index) => [index, 0, 128]
): Uint8Array<ArrayBuffer> => {
  const header = new Array<number>(128).fill(0),
    body: number[] = [];

  header.splice(0, 4, 10, 5, 1, 8);
  header.splice(8, 4, ...uint16(width - 1), ...uint16(height - 1));
  header[65] = 1;
  header.splice(66, 2, ...uint16(width));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; ) {
      const value = pixel(x, y);
      let run = 1;

      while (run < 63 && x + run < width && pixel(x + run, y) === value) {
        run++;
      }

      body.push(0xc0 | run, value);
      x += run;
    }
  }

  return Uint8Array.from([...header, ...body, 12, ...palette(colour)]);
};

/** A unit's animation of one frame for each of `directions`, drawn all over in the entry `entry` gives for each. */
export const flc = (
  width: number,
  height: number,
  directions: number,
  entry: (direction: number) => number
): Uint8Array<ArrayBuffer> => {
  const header = new Array<number>(128).fill(0),
    chunk = (type: number, data: number[]): number[] => [
      ...uint32(data.length + 6),
      ...uint16(type),
      ...data,
    ],
    frame = (chunks: number[][]): number[] => {
      const data = chunks.flat();

      return [
        ...uint32(data.length + 16),
        ...uint16(0xf1fa),
        ...uint16(chunks.length),
        ...new Array<number>(8).fill(0),
        ...data,
      ];
    };

  header.splice(4, 4, ...uint16(0xaf12), ...uint16(directions));
  header.splice(8, 6, ...uint16(width), ...uint16(height), ...uint16(8));
  header.splice(96, 4, ...uint16(directions), ...uint16(1));
  // In the middle of the canvas it's cut from.
  header.splice(
    100,
    4,
    ...uint16(120 - Math.floor(width / 2)),
    ...uint16(120 - Math.floor(height / 2))
  );
  header.splice(104, 8, ...uint16(240), ...uint16(240), ...uint32(1000));

  return Uint8Array.from([
    ...header,
    ...Array.from({ length: directions }, (_, direction) => {
      const pixels = chunk(
          15,
          Array.from({ length: height }, () => [
            1,
            256 - width,
            ...new Array<number>(width).fill(entry(direction)),
          ]).flat()
        ),
        colours = chunk(4, [
          ...uint16(1),
          0,
          0,
          ...palette((index) => [index, 1, 2]),
        ]);

      // Each direction has one frame more than it says, which leads back to its first.
      return [...frame([colours, pixels]), ...frame([pixels])];
    }).flat(),
  ]);
};
