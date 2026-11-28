// A player's age, as Civ1's rules send it for the map to draw their cities in (D9), with the plain civ1 set loaded as a
//  game loads it and rules-civ1's AdditionalData registered:
//
// - your own player's `era`: the latest of civ1-enhanced's research tiers they know an advance of, its eight ages
//   folded into six (Electric with Industrial, Space with Modern), with none of civ1-enhanced's rules registered;
// - a rival's stand-in carries `era` too, read as it's sent;
// - an advance raised through the engine that starts a new age sends it again: your own player's `era` key, with your
//   cities' squares; a rival's cities the player has been sent, with their squares; another owner's age and cities in
//   an observer's view, and the main player's in the whole map's. The ages are worked out as the client starts, for
//   the players registered and the client's own (a new game makes the client before registering its player), so an
//   advance in the age a player was in sends nothing more than it did before; a player who joins later counts as
//   changed on their first advance;
// - what the client's own queue and filter send for it.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Alphabet,
  Automobile,
  Banking,
  BronzeWorking,
  CodeOfLaws,
  Electricity,
  Feudalism,
  Pottery,
  Railroad,
  SpaceFlight,
  Writing,
} from '@civ-clone/civ1-science/Advances';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import {
  knownUnknownCity,
  unknownCityOf,
  unknownPlayerOf,
} from '@civ-clone/ui-worker-client/Client/standIns';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import World from '@civ-clone/core-world/World';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { makeDataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import { playerView } from '@civ-clone/ui-worker-client/Client/View';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { registerPatchEvents } from '@civ-clone/ui-worker-client/Client/events/patchEvents';
import { workerRules } from '@civ-clone/ui-worker-client/workerRules';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL playerEras: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The key's value for `object`, as the client's payload would carry it.
const additional = (object: any, key: string): any =>
  additionalDataRegistryInstance
    .getByType(object.sourceClass())
    .find((additionalData) => additionalData.key() === key)
    ?.data(object);

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(40, 40, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    addPlayer = () => {
      const player = new Player(defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = addPlayer(),
    them = addPlayer(),
    // A third player, with no cities, whose advances walk the tiers.
    walker = addPlayer();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();
  await import('@civ-clone/ui-rules-civ1');

  // No advances to start with: Civ1 picks them at random, which would start a player in any of the first tiers.
  defaultGame.rules
    .getById('civ1-science:player/added/starting-advances')!
    .disable();

  [us, them, walker].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  expect(
    "the plain civ1 set has none of civ1-enhanced's rules, era or not",
    defaultGame.rules
      .entries()
      .filter((rule) => rule.id()?.startsWith('civ1-enhanced:')).length,
    0
  );

  const researchOf = (player: Player) =>
    defaultGame.playerResearch.getByPlayer(player);

  expect(
    'to begin with, every player is ancient',
    [us, them, walker].map((player) => additional(player, 'era')),
    ['ancient', 'ancient', 'ancient']
  );

  // Each tier in turn, by one of its advances: the latest known is the age.
  const walked = [
    Alphabet,
    CodeOfLaws,
    Feudalism,
    Banking,
    Railroad,
    Electricity,
    Automobile,
    SpaceFlight,
  ].map((AdvanceType) => {
    researchOf(walker).addAdvance(AdvanceType);

    return additional(walker, 'era');
  });

  expect(
    "each tier's age, Electric folded into Industrial and Space into Modern",
    walked,
    [
      'ancient',
      'classical',
      'medieval',
      'renaissance',
      'industrial',
      'industrial',
      'modern',
      'modern',
    ]
  );

  expect(
    "the worker rules' era is the AdditionalData's, for anyone",
    [us, walker].map((player) => workerRules().era!(player)),
    ['ancient', 'modern']
  );

  const ours = new City(us, world.get(10, 10), 'Ours', defaultGame.rules),
    theirs = new City(them, world.get(30, 30), 'Theirs', defaultGame.rules),
    // A rival's city the player has never been sent.
    unsent = new City(them, world.get(30, 10), 'Unsent', defaultGame.rules);

  // What the client patches for a rival's city the player has seen.
  defaultGame.playerWorlds
    .getByPlayer(us)
    .register(
      ...world
        .tiles()
        .filter(
          (tile: Tile) =>
            defaultGame.playerWorlds.getByPlayer(us).getByTile(tile) === null
        )
    );

  const view = playerView(() => us, {
      cities: defaultGame.cities,
      interactions: defaultGame.interactions,
      playerWorlds: defaultGame.playerWorlds,
    } as any),
    // Each client's listeners, by event: ours, then an observer's, the whole map's and a new game's seat's.
    clients: { [event: string]: ((...args: any[]) => void)[] }[] = [],
    patched: string[] = [];

  // A client's patch events, as the client registers them, with what each queues recorded, after `prefix`.
  const register = (clientView: typeof view, prefix: string): void => {
    const listeners: { [event: string]: ((...args: any[]) => void)[] } = {};

    clients.push(listeners);

    registerPatchEvents(
      {
        on: (event: string, listener: (...args: any[]) => void) =>
          (listeners[event] = [...(listeners[event] ?? []), listener]),
        off: () => {},
      } as any,
      {
        view: clientView,
        cities: defaultGame.cities,
        units: defaultGame.units,
        players: defaultGame.players,
        dataFilter: () => (object: any) => object,
        patches: {
          tile: (tile: any) =>
            tile && patched.push(`${prefix}tile ${tile.id()}`),
          unit: (unit: any) => patched.push(`${prefix}unit ${unit.id()}`),
          city: (city: any) => patched.push(`${prefix}city ${city.name()}`),
          update: (id: string) => patched.push(`${prefix}update ${id}`),
          playerKey: (key: string, player: Player) =>
            patched.push(`${prefix}playerKey ${key} ${player.id()}`),
          flush: () => {},
        },
      } as any
    );
  };

  register(view, '');

  // The engine's own event, as an advance raises it however it's gained (research, a hut, a theft, a parley), passed
  //  to each client's listener: only that one, as the rest are given only what this suite needs.
  defaultGame.engine.on('player:research-complete', (...args: unknown[]) =>
    clients.forEach((listeners) =>
      listeners['player:research-complete']!.forEach((listener) =>
        listener(...args)
      )
    )
  );

  const gain = (player: Player, AdvanceType: any): string[] => {
      patched.length = 0;
      researchOf(player).addAdvance(AdvanceType);

      return [...patched];
    },
    squareOf = (city: City) => `tile ${view.tile(city.tile())!.id()}`,
    research = `update ${researchOf(us).id()}`,
    theirStandIn = unknownPlayerOf(them);

  // Their city is sent, so its stand-in, and their stand-in, are made.
  unknownCityOf(theirs);

  expect(
    "a rival's stand-in carries its age",
    [theirStandIn.keys().includes('era'), theirStandIn.era()],
    [true, 'ancient']
  );

  expect(
    'our advances in the age we were in as the client started: our research alone',
    [gain(us, Alphabet), gain(us, BronzeWorking)],
    [[research], [research]]
  );

  expect(
    'our advance into a new age: our age, and our city with its square',
    [gain(us, CodeOfLaws), additional(us, 'era')],
    [[research, `playerKey era ${us.id()}`, squareOf(ours)], 'classical']
  );

  expect(
    "a rival's advances in the age it was in as the client started: nothing",
    [gain(them, Alphabet), gain(them, Pottery)],
    [[], []]
  );

  expect(
    "a rival's advance into a new age: the city we were sent goes again with its square, and its stand-in in it",
    [
      gain(them, Writing),
      theirStandIn.era(),
      (theirStandIn.toPlainObject() as any).objects?.[theirStandIn.id()]?.era ??
        null,
    ],
    [[squareOf(theirs)], 'classical', 'classical']
  );

  expect(
    'the city never sent got no stand-in from it',
    [
      defaultGame.cities.getByPlayer(them).includes(unsent),
      knownUnknownCity(unsent),
    ],
    [true, undefined]
  );

  // A player who joins once the client has started (a civil war's rebels): their age then isn't known to it.
  const late = addPlayer();

  // The rules now loaded have added its research already.
  late.setCivilization(new Greek());

  const lateCity = new City(late, world.get(20, 20), 'Late', defaultGame.rules);

  unknownCityOf(lateCity);

  expect(
    "a player who joined since: their first advance sends their city's square again, the next in that age nothing",
    [gain(late, Alphabet), gain(late, Pottery)],
    [[squareOf(lateCity)], []]
  );

  // An observer's view of us and them, us first: their age is ours to send too.
  register(
    {
      ...view,
      owners: () => [us, them],
      owns: (player: Player) => player === us || player === them,
    },
    'observer: '
  );

  expect(
    "another owner's advance into a new age, in an observer's view: its age, and its city with its square",
    [gain(them, Feudalism), additional(them, 'era')],
    [
      [
        squareOf(theirs),
        `observer: update ${researchOf(them).id()}`,
        `observer: playerKey era ${them.id()}`,
        `observer: ${squareOf(theirs)}`,
        // Its own there, so every one of its cities goes, the one we were never sent as a rival's too.
        `observer: ${squareOf(unsent)}`,
      ],
      'medieval',
    ]
  );

  // The whole map's view, which owns nobody, of us: our cities go as stand-ins, and we as the payload's own player.
  unknownCityOf(ours);
  register({ ...view, owners: () => [], owns: () => false }, 'whole map: ');

  expect(
    "the main player's advance into a new age, in every view: its age, and its city with its square",
    [gain(us, Feudalism), additional(us, 'era')],
    [
      [
        research,
        `playerKey era ${us.id()}`,
        squareOf(ours),
        `observer: ${research}`,
        `observer: playerKey era ${us.id()}`,
        `observer: ${squareOf(ours)}`,
        `whole map: playerKey era ${us.id()}`,
        `whole map: ${squareOf(ours)}`,
      ],
      'medieval',
    ]
  );

  expect(
    "a rival's advance into a new age, in the whole map's view: its city's square alone, its age going with it",
    gain(them, Banking).filter((patch) => patch.startsWith('whole map: ')),
    [`whole map: ${squareOf(theirs)}`]
  );

  // A new game's seat: the player made, with its starting advances, then its client, then the player registered.
  const seat = new Player(defaultGame.rules);

  defaultGame.playerWorlds.register(
    new PlayerWorld(seat, world, defaultGame.rules)
  );
  seat.setCivilization(new Greek());
  researchOf(seat).addAdvance(CodeOfLaws);
  register(
    playerView(() => seat, {
      cities: defaultGame.cities,
      interactions: defaultGame.interactions,
      playerWorlds: defaultGame.playerWorlds,
    } as any),
    'seat: '
  );
  defaultGame.players.register(seat);

  expect(
    "a new game's seat, on its client: an advance in the age it started in sends its research alone",
    gain(seat, Writing).filter((patch) => patch.startsWith('seat: ')),
    [`seat: update ${researchOf(seat).id()}`]
  );

  // Through the client's own queue and filter, as the page is sent them.
  const sent: [string, any][] = [],
    actions = new ActionsState(),
    patches = new PlayerPatches(
      {
        send: (channel: string, data: unknown) => sent.push([channel, data]),
      } as any,
      makeDataFilter(() => view, actions),
      actions,
      () => view
    );

  patches.playerKey('era');
  // Another owner's, as an observer's view sends it.
  patches.playerKey('era', them);
  patches.tile(view.tile(theirs.tile()));
  patches.flush();

  const patchOf = (id: string) =>
      (sent[0]?.[1] ?? []).find((patch: object) => id in patch)?.[id],
    ourEra = patchOf(us.id()),
    otherEra = patchOf(them.id()),
    theirSquare = patchOf(view.tile(theirs.tile())!.id());

  expect(
    "as sent: our age and another owner's, each an update of that key, and a rival's square with its stand-in inline, in its age",
    [
      sent.map(([channel]) => channel),
      ourEra?.index,
      ourEra?.value?.hierarchy,
      otherEra?.index,
      otherEra?.value?.hierarchy,
      theirSquare?.value?.objects?.[theirStandIn.id()]?.era,
    ],
    [['gameDataPatch'], 'era', 'medieval', 'era', 'renaissance', 'renaissance']
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL playerEras (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS playerEras (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL playerEras: ${error?.stack ?? error}\n`);
  process.exit(1);
});
