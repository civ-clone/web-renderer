// The unit the maps show for a square (#1962): at sea the ship, never a stronger unit aboard it.
//  1. a unit's `aboard` data is the id of the ship carrying it, and `null` for one aboard nothing, the ship included;
//  2. cargo is aboard while it's on its ship's manifest (the Unload action wakes it but leaves it there), and `null`
//     again once it's off it;
//  3. at sea, a ship carrying a stronger unit is shown, not its cargo;
//  4. of two ships, the stronger is shown, never cargo, however strong;
//  5. the active unit is still shown first, even aboard;
//  6. on land, the best defender is shown as before, and a missing defence counts as none;
//  7. if every unit is aboard something at sea, none is shown, as their ship has just moved on (#2379), unless one's
//     active; one that's just left what carried it is sent as aboard nothing at once, so it's shown;
//  8. off the sea (in port, or a unit just landed, still sent as aboard till it's next sent), units aboard count;
//  9. another player's unit says only whether it's aboard (`true`), as its ship's stand-in has an id of its own, and
//     only at sea, not in port where it would tell what's loaded; that's enough to show its ship;
// 10. the 3D map's marker works out "at sea" from its square: water and no city.

import { Unit as UnitData } from '@civ-clone/ui-protocol/types';
import { TransportRegistry } from '@civ-clone/core-unit-transport/TransportRegistry';
import TransportManifest from '@civ-clone/core-unit-transport/TransportManifest';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import {
  aboard,
  sendMoved,
} from '@civ-clone/ui-worker-client/AdditionalData/aboard';
import { registerPatchEvents } from '@civ-clone/ui-worker-client/Client/events/patchEvents';
import { unitShown } from '@civ-clone/ui-map/lib/unitShown';
import { markerFor } from '@civ-clone/ui-map-3d/markers/markerFor';
import { ITransport } from '@civ-clone/core-unit-transport/Transport';
import Player from '@civ-clone/core-player/Player';
import UnknownUnit from '@civ-clone/ui-worker-client/UnknownObjects/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// 1, 2.
{
  // Only their ids are read.
  const unitWith = (id: string) => ({ id: () => id } as unknown as Unit),
    trireme = unitWith('Trireme-1'),
    musketeers = unitWith('Musketeers-1'),
    settlers = unitWith('Settlers-1'),
    tile = {} as Tile,
    transports = new TransportRegistry(),
    data = aboard(transports),
    of = (unit: Unit) => data.data(unit);

  transports.register(
    new TransportManifest(trireme as unknown as ITransport, musketeers, tile),
    new TransportManifest(trireme as unknown as ITransport, settlers, tile)
  );

  expect('the key', data.key(), 'aboard');
  expect(
    'cargo names its ship; the ship is aboard nothing',
    [of(musketeers), of(settlers), of(trireme)],
    ['Trireme-1', 'Trireme-1', null]
  );

  // Off the manifest, as when it disembarks (Unload, the action, only wakes it, and leaves it on).
  transports.unregister(transports.getByUnit(settlers));

  expect(
    'cargo off the manifest is aboard nothing again',
    [of(musketeers), of(settlers)],
    ['Trireme-1', null]
  );
}

const unit = (
    id: string,
    defence: number | null,
    aboardId: string | true | null = null
  ): UnitData =>
    ({
      id,
      ...(defence === null ? {} : { defence: { value: defence } }),
      aboard: aboardId,
    } as unknown as UnitData),
  shown = (
    units: UnitData[],
    active: string | null = null,
    atSea: boolean = true
  ) => unitShown(units, active, atSea)?.id ?? null;

// 3.
expect(
  'a Trireme carrying Musketeers shows the Trireme',
  shown([
    unit('Musketeers-1', 3, 'Trireme-1'),
    unit('Trireme-1', 1),
    unit('Settlers-1', 1, 'Trireme-1'),
  ]),
  'Trireme-1'
);

// 4.
expect(
  'of two ships, the stronger; never the Armor aboard',
  shown([
    unit('Armor-1', 5, 'Transport-1'),
    unit('Transport-1', 3),
    unit('Ironclad-1', 4),
  ]),
  'Ironclad-1'
);

// 5.
expect(
  'the active unit first, aboard or not',
  shown(
    [unit('Musketeers-1', 3, 'Trireme-1'), unit('Trireme-1', 1)],
    'Musketeers-1'
  ),
  'Musketeers-1'
);

// 6.
expect(
  'on land, the best defender',
  shown(
    [unit('Warriors-1', 1), unit('Phalanx-1', 2), unit('Settlers-1', 1)],
    null,
    false
  ),
  'Phalanx-1'
);
expect(
  'a missing defence counts as none',
  shown([unit('Mystery-1', null), unit('Warriors-1', 1)], null, false),
  'Warriors-1'
);
expect('nothing on the square, nothing shown', shown([]), null);

// 7.
expect(
  'every unit aboard, their ship moved on: none, unless one is active',
  [null, 'Bomber-1'].map((active) =>
    shown(
      [unit('Fighter-1', 2, 'Carrier-1'), unit('Bomber-1', 1, 'Carrier-1')],
      active
    )
  ),
  [null, 'Bomber-1']
);
{
  const sea = { isWater: () => true } as unknown as Tile,
    next = { isWater: () => true } as unknown as Tile,
    unitAt = (id: string, tile: Tile) =>
      ({ id: () => id, tile: () => tile } as unknown as Unit),
    transports = new TransportRegistry(),
    sent = (cargo: Unit, carrier: Unit) => {
      const manifest = new TransportManifest(
          carrier as unknown as ITransport,
          cargo,
          sea
        ),
        during: unknown[] = [];

      transports.register(manifest);
      sendMoved(
        cargo,
        () => during.push(aboard(transports).data(cargo)),
        transports
      );
      during.push(aboard(transports).data(cargo));
      transports.unregister(manifest);

      return during;
    };

  expect(
    'a Fighter that has taken off is sent as aboard nothing, though the engine has it aboard till after; one its Carrier has carried on is still aboard',
    [
      sent(unitAt('Fighter-1', next), unitAt('Carrier-1', sea)),
      sent(unitAt('Fighter-1', next), unitAt('Carrier-1', next)),
    ],
    [
      [null, 'Carrier-1'],
      ['Carrier-1', 'Carrier-1'],
    ]
  );
}

// 8.
expect(
  'in a city, the Musketeers collected by the ship in port',
  shown(
    [unit('Trireme-1', 1), unit('Musketeers-1', 3, 'Trireme-1')],
    null,
    false
  ),
  'Musketeers-1'
);
expect(
  'and the default is off the sea',
  unitShown([unit('Trireme-1', 1), unit('Musketeers-1', 3, 'Trireme-1')])?.id,
  'Musketeers-1'
);

// 9.
{
  const trireme = {
      id: () => 'Trireme-9',
      sourceClass: () => Unit,
    } as unknown as Unit,
    armor = { id: () => 'Armor-9', sourceClass: () => Unit } as unknown as Unit,
    sea = { isWater: () => true } as unknown as Tile,
    port = { isWater: () => true } as unknown as Tile,
    standIn = (core: Unit) =>
      new UnknownUnit('Unit', {} as Tile, {} as Player, core),
    manifest = new TransportManifest(
      trireme as unknown as ITransport,
      armor,
      sea
    ),
    at = (tile: Tile) => {
      (armor as unknown as { tile: () => Tile }).tile = () => tile;
      (trireme as unknown as { tile: () => Tile }).tile = () => tile;
    },
    // Only `getByTile` is read: a city on `port`.
    cities = defaultGame.cities as unknown as {
      getByTile: (tile: Tile) => unknown;
    },
    getByTile = cities.getByTile;

  cities.getByTile = (tile: Tile) => (tile === port ? {} : null);
  defaultGame.transports.register(manifest);
  at(sea);

  expect(
    "at sea, a rival's cargo says it's aboard, its ship that it isn't",
    [standIn(armor).aboard(), standIn(trireme).aboard()],
    [true, null]
  );

  // The patches a move is sent in: the cargo taken off its ship already, though it's still on the manifest then.
  const listeners: { [event: string]: (...args: unknown[]) => void } = {},
    next = { isWater: () => true } as unknown as Tile,
    sent: unknown[] = [],
    ignored = (): void => {};

  registerPatchEvents(
    {
      on: (event: string, listener: (...args: unknown[]) => void) =>
        void (listeners[event] = listener),
      off: ignored,
    } as unknown as Parameters<typeof registerPatchEvents>[0],
    {
      view: { tile: (tile: Tile) => tile, sees: () => true,
 owns: () => false },
      patches: {
        tile: ignored,
        flush: () => sent.push([aboard().data(armor), standIn(armor).aboard()]),
      },
    } as unknown as Parameters<typeof registerPatchEvents>[1]
  );
  Object.assign(armor, { tile: () => next, player: () => null });
  listeners['unit:moved']!(armor, { from: () => sea, to: () => next });
  Object.assign(trireme, { tile: () => next });
  listeners['unit:moved']!(armor, { from: () => sea, to: () => next });

  expect(
    'a unit moving off its ship is sent as aboard nothing, its own player’s and a rival’s; one its ship has carried is still aboard',
    sent,
    [
      [null, null],
      ['Trireme-9', true],
    ]
  );

  at(port);

  expect(
    "in port, a rival's cargo says nothing",
    standIn(armor).aboard(),
    null
  );

  defaultGame.transports.unregister(manifest);
  cities.getByTile = getByTile;
  expect(
    'and the stand-in sends it',
    standIn(armor).keys().includes('aboard'),
    true
  );
  // Another player's units carry no defence: the ship, not whichever came first.
  expect(
    "a rival's ship, not its cargo",
    shown([
      { id: 'Unit-1', aboard: true } as unknown as UnitData,
      { id: 'Unit-2', aboard: null } as unknown as UnitData,
    ]),
    'Unit-2'
  );
}

// 10.
{
  const stack = [
      { ...unit('Musketeers-1', 3, 'Trireme-1'), _: 'Musketeers', player: {} },
      { ...unit('Trireme-1', 1), _: 'Trireme', player: {} },
    ] as UnitData[],
    marked = (isWater: boolean, city: boolean) =>
      markerFor(
        {
          city: city ? { name: 'Port', player: {} } : null,
          units: stack,
          isWater,
        } as never,
        null,
        true
      )?.unit?.id ?? null;

  expect(
    'the 3D marker: the ship at sea; the Musketeers in port, and where the square is land',
    [marked(true, false), marked(true, true), marked(false, false)],
    ['Trireme-1', 'Musketeers-1', 'Musketeers-1']
  );
  stack.pop();
  expect(
    'and with the ship moved on: nothing at sea; the Musketeers in port',
    [marked(true, false), marked(true, true)],
    [null, 'Musketeers-1']
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL shipOnTop (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS shipOnTop (${checks} checks)\n`);
