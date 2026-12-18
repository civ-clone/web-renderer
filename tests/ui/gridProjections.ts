// Each grid's projection loads, and says where tiles go, with no page and no canvas (#2183), as a renderer of its own
//  would use it, and registers no minimap, which needs both. `projection` checks what the projections say.

import '@civ-clone/ui-map-hex/projection';
import '@civ-clone/ui-map-isometric/projection';
import '@civ-clone/ui-map-square/projection';
import civ1Json from '@civ-clone/ui-tileset-civ1/civ1.json';
import overviewFor from '@civ-clone/ui-map/lib/overviewFor';
import projectionFor, {
  drawableGrids,
} from '@civ-clone/ui-map/lib/projectionFor';
import validateDescriptor, {
  TilesetDescriptor,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL gridProjections: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const civ1 = validateDescriptor(civ1Json);

expect(
  'there’s no page here',
  [typeof document, typeof window],
  ['undefined', 'undefined']
);

expect('every grid can be drawn', drawableGrids().sort(), [
  'hex-odd-r',
  'square',
  'staggered-iso',
]);

// A tileset for each grid, as far as its projection asks.
const tilesetFor = (
    grid: TilesetDescriptor['grid'],
    tile: { width: number; height: number },
    steps: { columnStep: number; rowStep: number; oddRowShift: number }
  ): TilesetDescriptor => ({
    ...civ1,
    id: grid,
    grid,
    tile: { ...civ1.tile, ...tile },
    geometry: { ...civ1.geometry, ...steps },
  }),
  tilesets = [
    civ1,
    tilesetFor(
      'staggered-iso',
      { width: 64, height: 32 },
      { columnStep: 64, rowStep: 16, oddRowShift: 32 }
    ),
    tilesetFor(
      'hex-odd-r',
      { width: 32, height: 32 },
      { columnStep: 32, rowStep: 24, oddRowShift: 16 }
    ),
  ];

expect(
  'each projection says how big a tile is',
  tilesets.map((tileset) =>
    projectionFor(
      tileset,
      { width: () => 80, height: () => 50 },
      { width: tileset.tile.width * 2, height: tileset.tile.height * 2 }
    ).footprint()
  ),
  tilesets.map(({ tile: { width, height } }) => ({
    width: width * 2,
    height: height * 2,
  }))
);

expect(
  'and no minimap came with any',
  tilesets.map((tileset) => {
    try {
      overviewFor(tileset);

      return 'loaded';
    } catch (error) {
      return (error as Error).message;
    }
  }),
  tilesets.map(
    ({ id, grid }) =>
      `Tileset "${id}": no minimap is loaded for the ${grid} grid.`
  )
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL gridProjections (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS gridProjections (${checks} checks)\n`);
process.exit(0);
