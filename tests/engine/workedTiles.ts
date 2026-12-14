// Fixing a save releases tiles still worked by a destroyed city (#4), and a save that has one is known to need it.
//
// `civ1-city` used to leave one behind when a size 1 city was captured, and
// saves made before the fix still carry it: the tile shows as worked by
// another city and the city actually there cannot work it.

import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/core-game/Game';
import Tile from '@civ-clone/core-world/Tile';
import WorkedTile from '@civ-clone/core-city/WorkedTile';
import WorkedTileRegistry from '@civ-clone/core-city/WorkedTileRegistry';
import { gameRepairImplementations } from '@civ-clone/ui-worker-client/saveRepair';
import { repairsNeeded } from '@civ-clone/ui-protocol/lib/saveRepairs';

// Only `destroyed()` is read, and tiles are only compared by identity.
const city = (destroyed: boolean) =>
    ({ destroyed: () => destroyed } as unknown as City),
  tile = () => ({} as Tile),
  workedTiles = new WorkedTileRegistry(),
  live = city(false),
  dead = city(true),
  kept = [new WorkedTile(tile(), live), new WorkedTile(tile(), live)],
  stale = new WorkedTile(tile(), dead);

workedTiles.register(...kept, stale);

void gameRepairImplementations['released-tiles'](
  { workedTiles } as unknown as Game,
  null
);

const remaining = workedTiles.entries();

if (
  remaining.length !== kept.length ||
  !kept.every((workedTile) => remaining.includes(workedTile)) ||
  workedTiles.getByTile(stale.tile()) !== null
) {
  console.error(
    `FAIL workedTiles: expected only the live city's ${kept.length} tiles, got ${remaining.length}`
  );

  process.exit(1);
}

// A save holding one, as its file has it: a `WorkedTile` whose city is destroyed. One whose city stands needs nothing.
const file = (destroyed: boolean) => ({
  entities: [
    { id: 'City-1', type: 'City', state: { _destroyed: destroyed } },
    {
      id: 'WorkedTile-1',
      type: 'WorkedTile',
      state: { _city: { $ref: 'City-1' }, _tile: { $ref: 'Tile-1' } },
    },
  ],
  registries: { cities: ['City-1'], workedTiles: ['WorkedTile-1'] },
});

const needs = [true, false].map((destroyed) =>
  repairsNeeded(file(destroyed)).includes('released-tiles')
);

if (needs[0] !== true || needs[1] !== false) {
  console.error(
    `FAIL workedTiles: expected only a save with a destroyed city's tile to need releasing, got ${JSON.stringify(
      needs
    )}`
  );

  process.exit(1);
}

console.log(
  'PASS workedTiles (stale tile of a destroyed city released, and a save with one known to need it)'
);
