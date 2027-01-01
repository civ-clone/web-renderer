// A player's age, as Civ1's rules send it for the map to draw their cities in (D9), with the plain civ1 set loaded as a
//  game loads it and rules-civ1's AdditionalData registered:
//
// - your own player's `era`: the latest of civ1-enhanced's research tiers they know an advance of, its eight ages
//   folded into six (Electric with Industrial, Space with Modern), with none of civ1-enhanced's rules registered;
//   and their `eraShares`, how much of it and every age before it they know: the share of each age's advances, of
//   every tier folded into it, to a tenth, an advance that can be repeated counting for none;
// - a rival's stand-in carries `era` and `eraShares` too, read as it's sent;
// - an advance raised through the engine that starts a new age, or takes a player further through theirs, sends it
//   again: your own player's `era` and `eraShares` keys, with your cities' squares; a rival's cities the player has
//   been sent, with their squares; another owner's age and cities in an observer's view, and the main player's in the
//   whole map's. An advance of the age before theirs does too, as that age's houses follow it. The ages are worked out
//   as the client starts, for the players registered and the client's own (a new game makes the client before
//   registering its player), so an advance in no age (Future Technology) sends nothing more than it did before; a
//   player who joins later counts as changed on their first advance. The squares a rival's units are on, and those of
//   the cities taken from it, go again too, for a view that knows none of its cities;
// - what the client's own queue and filter send for it;
// - through the observer's own views of several players and of the whole map, the age reaching the page's map (#1433).

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Alphabet,
  Automobile,
  Banking,
  BronzeWorking,
  CodeOfLaws,
  Currency,
  Electricity,
  Feudalism,
  FutureTechnology,
  Pottery,
  Railroad,
  SpaceFlight,
  Writing,
} from '@civ-clone/civ1-science/Advances';
import {
  Chinese,
  English,
  Greek,
  Roman,
  Zulu,
} from '@civ-clone/civ1-civilization/Civilizations';
import { Warrior } from '@civ-clone/civ1-unit/Units';
import { Viking } from '@civ-clone/civilizations/Civilizations';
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
import TileImprovement from '@civ-clone/core-tile-improvement/TileImprovement';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import {
  ObserverView,
  unionView,
  worldView,
} from '@civ-clone/ui-worker-client/ObserverViews';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import registries from '@civ-clone/ui-worker-client/Client/registries';
import World from '@civ-clone/core-world/World';
import advanceTiers from '@civ-clone/civ1-enhanced/lib/advanceTiers';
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

  // The plain civ1 set, with the Civilizations add-on ticked (#2298) for the rest of the world's civilizations.
  await pluginsFrom(pluginSets).compose!('civ1', ['civilizations']).load();
  await import('@civ-clone/ui-rules-civ1');

  // No advances to start with: Civ1's own rules give none as a player is added (#1646), where a random one would
  //  start a player in any of the first tiers.

  [us, them, walker].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  // The tradition each civilization's buildings are in on the 3D map, as Civ2 draws the same tribes.
  const styleOf = (civilization: {
    attributes(): { name(): string; value(): unknown }[];
  }) =>
    civilization
      .attributes()
      .find((attribute) => attribute.name() === 'buildingStyle')
      ?.value();

  expect(
    "each civilization's buildings in its own tradition, the rest of the world's too, on any player",
    [
      styleOf(us.civilization()),
      ...[new Zulu(), new Chinese(), new English(), new Viking()].map(styleOf),
    ],
    ['stone', 'earthen', 'eastern', 'timber', 'timber']
  );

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
  const sharesOf = (player: Player): { [era: string]: number } =>
      additional(player, 'eraShares'),
    startingShares = [us, them, walker].map(sharesOf),
    walked = [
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
    'to begin with, knowing no advances, no player knows any of their age',
    startingShares,
    [{ ancient: 0 }, { ancient: 0 }, { ancient: 0 }]
  );

  // Every advance of the ancient age's tier, a player at a time: each a little more of it, to a tenth, and all of them
  //  all of it.
  const tiers = advanceTiers(defaultGame),
    tierCount = (tier: number) =>
      [...tiers].filter(([, each]) => each === tier).length,
    ancients = [...tiers]
      .filter(([, tier]) => tier === 0)
      .map(([Type]) => Type),
    scholar = addPlayer(),
    tenth = (share: number) => Math.floor(share * 10 + 1e-9) / 10;

  scholar.setCivilization(new Greek());

  const climbed = ancients.map((AdvanceType, index) => {
    researchOf(scholar).addAdvance(AdvanceType);

    return [sharesOf(scholar).ancient, tenth((index + 1) / ancients.length)];
  });

  expect(
    "each of an age's advances a little more of it, to a tenth, the last all of it, as the worker rules say too",
    [
      climbed.length > 1,
      climbed.every(([share, expected]) => share === expected),
      climbed[climbed.length - 1]![0],
      workerRules().eraShares!(scholar),
      additional(scholar, 'era'),
    ],
    [true, true, 1, { ancient: 1 }, 'ancient']
  );

  // Into the next age, with one of its advances: as much of it as that one is, to a tenth, and all of the one before.
  researchOf(scholar).addAdvance(CodeOfLaws);

  expect(
    'into a new age, a player knows as much of it as the one advance of it they know, and still all of the one before',
    [additional(scholar, 'era'), sharesOf(scholar)],
    ['classical', { ancient: 1, classical: tenth(1 / tierCount(1)) }]
  );

  // An age of two tiers counts the advances of both: three of the Industrial tier are three of its fifteen with the
  //  Electric tier's, a fifth, not half of its own six.
  const builder = addPlayer();

  builder.setCivilization(new Greek());

  [...tiers]
    .filter(([, tier]) => tier === 4)
    .slice(0, 3)
    .forEach(([AdvanceType]) => researchOf(builder).addAdvance(AdvanceType));

  expect(
    "an age of two tiers, as much of it as its share of both tiers' advances",
    [additional(builder, 'era'), sharesOf(builder).industrial],
    ['industrial', tenth(3 / (tierCount(4) + tierCount(5)))]
  );

  // The walker, in the modern age: the shares of it and every age before it, Future Technology, which can be repeated
  //  and is in no tier, counting for none.
  const modernShares = sharesOf(walker);

  researchOf(walker).addAdvance(FutureTechnology);

  expect(
    'in the modern age, the shares of it and every age before; an advance that can be repeated counts for none',
    [Object.keys(modernShares), sharesOf(walker)],
    [
      [
        'ancient',
        'classical',
        'medieval',
        'renaissance',
        'industrial',
        'modern',
      ],
      modernShares,
    ]
  );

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
    "a rival's stand-in carries its age, and how much of it it knows",
    [
      theirStandIn.keys().includes('era'),
      theirStandIn.era(),
      theirStandIn.keys().includes('eraShares'),
      theirStandIn.eraShares(),
    ],
    [true, 'ancient', true, { ancient: 0 }]
  );

  const ourAge = [
    research,
    `playerKey era ${us.id()}`,
    `playerKey eraShares ${us.id()}`,
    squareOf(ours),
  ];

  expect(
    'our advance further through the age we were in as the client started: our age, and our city with its square',
    gain(us, Alphabet),
    ourAge
  );

  expect(
    'our advance into a new age: the same',
    [gain(us, CodeOfLaws), additional(us, 'era')],
    [ourAge, 'classical']
  );

  expect(
    'our advance of the age before ours: the same, as its houses follow it; one in no age, our research alone',
    [gain(us, BronzeWorking), gain(us, FutureTechnology)],
    [ourAge, [research]]
  );

  expect(
    "a rival's advance further through the age it was in as the client started: the city we were sent, with its square",
    gain(them, Alphabet),
    [squareOf(theirs)]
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

  // What a player has built that is its own (Civ3's colonies), drawn in its age too.
  class Outstation extends TileImprovement {
    readonly #owner: Player;

    constructor(tile: Tile, owner: Player) {
      super(tile, defaultGame.rules);

      this.#owner = owner;
      this.addKey('player');
    }

    player(): Player {
      return this.#owner;
    }
  }

  const outstation = new Outstation(world.get(33, 33), them),
    outstationSquare = `tile ${view.tile(outstation.tile())!.id()}`;

  if (!defaultGame.tileImprovements.includes(outstation)) {
    defaultGame.tileImprovements.register(outstation);
  }

  expect(
    "a rival's advance into a new age: what it built that is its own goes again too, and not one of ours",
    [gain(them, Currency), gain(us, Writing)],
    [[squareOf(theirs), outstationSquare], ourAge]
  );

  defaultGame.tileImprovements.unregister(outstation);

  const ourOutstation = new Outstation(outstation.tile(), us);

  if (!defaultGame.tileImprovements.includes(ourOutstation)) {
    defaultGame.tileImprovements.register(ourOutstation);
  }

  expect(
    'our own advance: what we built that is ours goes again, with our age and our city',
    gain(us, Currency),
    [...ourAge, outstationSquare]
  );

  defaultGame.tileImprovements.unregister(ourOutstation);

  // A rival known only by what it has where we can see: a unit of its, and a city that was its. What's held of it came
  //  with those squares, so they go again for its age to reach the page.
  const passing = addPlayer();

  passing.setCivilization(new Zulu());

  const unit = new Warrior(null, passing, world.get(12, 30), defaultGame.rules),
    taken = new City(passing, world.get(16, 36), 'Taken', defaultGame.rules);

  if (!defaultGame.units.includes(unit)) {
    defaultGame.units.register(unit);
  }

  // Taken with none of a capture's other rules, which need more of a game than there is here.
  (taken as unknown as { _player: Player })._player = us;

  const unitSquare = `tile ${view.tile(unit.tile())!.id()}`;

  expect(
    "a rival's advance into a new age: the squares its units are on go again, and those of a city taken from it",
    ((sent) => [sent.includes(unitSquare), sent.includes(squareOf(taken))])(
      gain(passing, CodeOfLaws)
    ),
    [true, true]
  );

  defaultGame.units.unregister(unit);
  defaultGame.cities.unregister(taken);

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
    "a player who joined since: their first advance sends their city's square again, as does one into a new age, and one in no age nothing",
    [
      gain(late, Alphabet),
      gain(late, CodeOfLaws),
      gain(late, FutureTechnology),
    ],
    [[squareOf(lateCity)], [squareOf(lateCity)], []]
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
        `observer: playerKey eraShares ${them.id()}`,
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
        ...ourAge,
        `observer: ${research}`,
        `observer: playerKey era ${us.id()}`,
        `observer: playerKey eraShares ${us.id()}`,
        `observer: ${squareOf(ours)}`,
        `whole map: playerKey era ${us.id()}`,
        `whole map: playerKey eraShares ${us.id()}`,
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
    "a new game's seat, on its client: an advance in no age sends its research alone",
    gain(seat, FutureTechnology).filter((patch) => patch.startsWith('seat: ')),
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
  patches.playerKey('eraShares');
  // Another owner's, as an observer's view sends it.
  patches.playerKey('era', them);
  patches.tile(view.tile(theirs.tile()));
  // Something of their own built where we see it.
  defaultGame.tileImprovements.register(outstation);
  view.tile(outstation.tile())!.update();
  patches.tile(view.tile(outstation.tile()));
  patches.flush();

  const patchOf = (id: string) =>
      (sent[0]?.[1] ?? []).find((patch: object) => id in patch)?.[id],
    ourEra = patchOf(us.id()),
    ourProgress = (sent[0]?.[1] ?? []).filter(
      (patch: object) => us.id() in patch
    )[1]?.[us.id()],
    otherEra = patchOf(them.id()),
    theirSquare = patchOf(view.tile(theirs.tile())!.id()),
    outstationSent = patchOf(view.tile(outstation.tile())!.id())?.value;

  expect(
    'and what a rival has built of its own goes with its stand-in, in its age',
    Object.values<any>(outstationSent?.objects ?? {}).flatMap((sent) =>
      sent._ === 'Outstation'
        ? [outstationSent.objects[sent.player?.['#ref']]?.era]
        : []
    ),
    [theirStandIn.era()]
  );

  defaultGame.tileImprovements.unregister(outstation);

  expect(
    "as sent: our age and another owner's, each an update of that key, and a rival's square with its stand-in inline, in its age",
    [
      sent.map(([channel]) => channel),
      ourEra?.index,
      ourEra?.value?.hierarchy,
      otherEra?.index,
      otherEra?.value?.hierarchy,
      theirSquare?.value?.objects?.[theirStandIn.id()]?.era,
      ourProgress?.index,
      JSON.stringify(ourProgress?.value?.hierarchy) ===
        JSON.stringify(sharesOf(us)),
      JSON.stringify(
        theirSquare?.value?.objects?.[theirStandIn.id()]?.eraShares
      ) === JSON.stringify(sharesOf(them)),
    ],
    [
      ['gameDataPatch'],
      'era',
      'medieval',
      'era',
      'renaissance',
      'renaissance',
      'eraShares',
      true,
      true,
    ]
  );

  // Through the observer's own views (#1433), whose member is a stand-in of its own: the page's map, as the view's
  //  first payload makes it, with what an advance into a new age sends applied to it.
  const applied = (
    observed: ObserverView,
    owner: Player,
    AdvanceType: any
  ): unknown[] => {
    let objectMap: any = null;

    const patches: any[] = [],
      watcher = new DataTransferClient(
        us,
        {
          receive: () => () => {},
          receiveOnce: () => () => {},
          send: (channel: string, data: unknown) => {
            const plain = JSON.parse(JSON.stringify(data ?? null));

            if (channel === 'gameData') {
              objectMap = plain;
            } else if (channel === 'gameDataPatch') {
              patches.push(...plain);
            }
          },
        } as any,
        { automationEnabled: true, readOnly: true, view: observed.view }
      );

    watcher.initialData();

    const before = objectMap.objects[owner.id()]?.era;

    researchOf(owner).addAdvance(AdvanceType);
    patches.splice(0);
    watcher.flush();

    const sentEra = patches.find(
      (patch) => patch[owner.id()]?.index === 'era'
    )?.[owner.id()].value.hierarchy;

    applyDataPatches(objectMap, patches, { changed: () => {} });
    watcher.dispose();
    observed.dispose();

    return [before, sentEra, objectMap.objects[owner.id()]?.era];
  };

  expect(
    "a group's view: another member's advance into a new age reaches the age the page holds them by",
    applied(unionView([us, them], registries), them, Railroad),
    ['renaissance', 'industrial', 'industrial']
  );

  expect(
    "the whole map's view: the main player's advance into a new age reaches the age the page holds them by",
    applied(worldView(us, registries), us, Banking),
    ['medieval', 'renaissance', 'renaissance']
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
