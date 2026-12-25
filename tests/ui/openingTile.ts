// Where the map opens on a game's first turn (#2176, #705, #826, #2353): on the player's first city, in a loaded game
//  and in a new one that starts with cities; on their first unit with no city, as a new game of Civilization starts;
//  nowhere for a game being watched, or after the first turn.

import openingTile from '@civ-clone/ui-client/game/openingTile';
import { Player, Tile } from '@civ-clone/ui-protocol/types';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL opening-tile: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const tile = (id: string): Tile => ({ id } as unknown as Tile),
  cityTile = tile('city'),
  capitalTile = tile('capital'),
  unitTile = tile('unit'),
  player = (cities: Tile[], units: Tile[]): Pick<Player, 'cities' | 'units'> =>
    ({
      cities: cities.map((tile) => ({ tile })),
      units: units.map((tile) => ({ tile })),
    } as unknown as Pick<Player, 'cities' | 'units'>),
  first = { firstTurn: true, loaded: false, observing: false };

check(
  'a new game with no city opens on the first unit',
  openingTile(player([], [unitTile]), first) === unitTile
);
check(
  'a new game that starts with a city, as a scenario does, opens on it',
  openingTile(player([cityTile], [unitTile]), first) === cityTile
);
check(
  'the city opened on is the first, whatever it has built: which is the capital is the rules to know',
  openingTile(
    {
      cities: [
        { tile: cityTile, improvements: [{ _: 'Granary' }] },
        { tile: capitalTile, improvements: [{ _: 'Palace' }] },
      ],
      units: [{ tile: unitTile }],
    } as unknown as Pick<Player, 'cities' | 'units'>,
    first
  ) === cityTile
);
check(
  'a loaded game opens on the first city',
  openingTile(player([cityTile], [unitTile]), { ...first, loaded: true }) ===
    cityTile
);
check(
  'a loaded game with no city opens on the first unit',
  openingTile(player([], [unitTile]), { ...first, loaded: true }) === unitTile
);
check(
  'nothing to open on gives nowhere',
  openingTile(player([], []), { ...first, loaded: true }) === undefined
);
check(
  'a watched game stays as it is',
  openingTile(player([cityTile], [unitTile]), {
    ...first,
    observing: true,
  }) === undefined
);
check(
  'a later turn stays as it is',
  openingTile(player([cityTile], [unitTile]), {
    ...first,
    firstTurn: false,
  }) === undefined
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL opening-tile (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS opening-tile (${checks} checks)\n`);
