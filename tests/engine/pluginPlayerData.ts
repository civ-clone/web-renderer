// What a plugin has a player sent of themself (`Contribution.playerKeys`) and of the tiles they know
//  (`tilesChangedBy`), as Strategic resources (#2112) does: a key goes with the next patch whenever it isn't as it was
//  last sent, once, and again once the player has gone whole; the tiles an event changes go again to a player who knows
//  them, each as that player may know it; and neither reaches anyone else. What a player's cities are building goes with
//  a key that has changed, and a key's value can be 0 or nothing.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import {
  clearContributions,
  contribute,
} from '@civ-clone/ui-worker-client/contributions';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Player from '@civ-clone/core-player/Player';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import Tile from '@civ-clone/core-world/Tile';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { makeDataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import { registerPatchEvents } from '@civ-clone/ui-worker-client/Client/events/patchEvents';
import { stubView } from './lib/view';
import { unknownPlayerOf } from '@civ-clone/ui-worker-client/Client/standIns';
import {
  currentWorkerRules,
  setWorkerRules,
} from '@civ-clone/ui-worker-client/workerRules';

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
    process.stderr.write(
      'FAIL pluginPlayerData: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const refused = (given: object): boolean => {
    try {
      contribute('@civ-clone/ui-refused', given as any);
    } catch (error) {
      return error instanceof TypeError;
    }

    return false;
  },
  us = new Player(),
  them = new Player(),
  held = new Map<Player, number>([
    [us, 1],
    [them, 7],
  ]),
  tile = new Tile(1, 2, {} as any, {} as any),
  ourTile = new PlayerTile(tile, us),
  theirTile = new PlayerTile(tile, them),
  knowing = new Set<Player>();

us.setCivilization({} as any);
them.setCivilization({} as any);
// A tile's terrain and yields are no matter here, and need a world.
[ourTile, theirTile].forEach((playerTile) =>
  Object.assign(playerTile, {
    isCoast: () => false,
    isLand: () => true,
    isWater: () => false,
    terrain: () => null,
    yields: () => [],
  })
);

additionalDataRegistryInstance.register(
  new AdditionalData(Player, 'fixtureHeld', (player: Player) => ({
    iron: held.get(player),
  })),
  new AdditionalData(Player, 'fixtureBroken', () => {
    throw new Error('broken');
  }),
  // The player's own copy, so it can say whose it is.
  new AdditionalData(PlayerTile, 'fixtureDeposit', (playerTile: PlayerTile) =>
    knowing.has(playerTile.player()) ? 'iron' : null
  )
);

const clientOf = (
  player: Player,
  playerTile: PlayerTile | null,
  // Whom the view owns: the player alone, unless given.
  owners?: Player[]
) => {
  const sent: any[] = [],
    view = stubView(() => player, {
      getByTile: (asked: unknown) => (asked === tile ? playerTile : null),
      get: () => playerTile ?? {},
    }),
    patches = new PlayerPatches(
      { send: (_: string, data: any[]) => sent.push(...data) } as any,
      makeDataFilter(() => view, new ActionsState()),
      new ActionsState(),
      () => view
    ),
    listeners = new Map<string, ((...args: any[]) => void)[]>();

  if (owners) {
    view.owns = (owned) => owners.includes(owned);
  }

  registerPatchEvents(
    {
      on: (event: string, listener: any) =>
        listeners.set(event, [...(listeners.get(event) ?? []), listener]),
      off: () => {},
    } as any,
    {
      view,
      patches,
      players: { entries: () => [] },
      cities: {
        getByTile: () => null,
        getByPlayer: () => [],
        entries: () => [],
      },
      units: { getByTile: () => [] },
      automation: { automatedTurn: () => false },
    } as any
  );

  return {
    patches,
    raise: (event: string, ...args: unknown[]) =>
      listeners.get(event)?.forEach((listener) => listener(...args)),
    // The ids of what is sent, since it was last asked.
    ids: (): string[] => {
      patches.flush();

      return sent.splice(0).flatMap((patch) => Object.keys(patch));
    },
    // Every key of the player's sent on its own, and each deposit sent of a tile, since it was last asked.
    sent: () => {
      patches.flush();

      return sent
        .splice(0)
        .flatMap((patch) =>
          Object.entries(patch as Record<string, any>).flatMap(
            ([id, { index, value }]) =>
              id === player.id()
                ? [[index, value.hierarchy]]
                : Object.values(value?.objects ?? {}).flatMap((object: any) =>
                    'fixtureDeposit' in object
                      ? [['deposit', object.fixtureDeposit]]
                      : []
                  )
          )
        );
    },
  };
};

(() => {
  expect(
    'a key that is no name, and a change without its event or its tiles, are refused',
    [
      refused({ playerKeys: 'held' }),
      refused({ playerKeys: [''] }),
      refused({ tilesChangedBy: [['fixture:shown']] }),
      refused({ tilesChangedBy: [['', () => []]] }),
    ],
    [true, true, true, true]
  );

  // Before any plugin: nothing of the player goes on its own.
  expect('with no plugin, no key goes', clientOf(us, ourTile).sent(), []);

  contribute('@civ-clone/ui-fixture', {
    playerKeys: ['fixtureHeld', 'fixtureBroken'],
    tilesChangedBy: [
      [
        'fixture:shown',
        (viewer, player: Player) =>
          viewer.knowsAs(player) && viewer.seen(1, 2) ? [tile] : [],
      ],
      ['fixture:worn', () => [tile], { ours: true }],
      // Nothing that isn't a tile is sent, or stops the game.
      ['fixture:shown', () => [{}, null] as any],
      [
        'fixture:shown',
        () => {
          throw new Error('broken');
        },
      ],
    ],
  });

  const { error } = console;
  let logged = 0;

  console.error = () => logged++;

  try {
    const ours = clientOf(us, ourTile),
      theirs = clientOf(them, theirTile),
      blind = clientOf(us, null),
      // The whole map's watcher owns nobody, and is sent one player's copies (`worldView`).
      watcher = clientOf(us, ourTile, []);

    expect(
      'a key goes with the first patch, though another fails',
      [ours.sent(), logged > 0],
      [[['fixtureHeld', { iron: 1 }]], true]
    );
    expect('and not again as it is', ours.sent(), []);
    held.set(us, 2);
    expect('it goes again once it changes, whatever changed it', ours.sent(), [
      ['fixtureHeld', { iron: 2 }],
    ]);
    ours.patches.playerSent();
    expect('and once the player has gone whole', ours.sent(), [
      ['fixtureHeld', { iron: 2 }],
    ]);
    // The answer to an action that's done goes though another, waiting on talks, holds the rest (#1837).
    held.set(us, 5);

    const answer = clientOf(us, ourTile);

    answer.sent();
    held.set(us, 6);

    const whileHeld: unknown[] = [];

    void answer.patches.hold(() => {
      whileHeld.push(answer.sent());
      answer.patches.flushNow();
      whileHeld.push(answer.sent());

      return Promise.resolve();
    });
    expect(
      'it goes with the answer to an action, while another holds what else is sent',
      whileHeld,
      [[], [['fixtureHeld', { iron: 6 }]]]
    );
    held.set(us, 2);
    expect('each player is sent their own', theirs.sent(), [
      ['fixtureHeld', { iron: 7 }],
    ]);
    expect(
      'the stand-in another player is sent has none of it',
      JSON.stringify(
        (unknownPlayerOf(them) as any).toPlainObject((object: any) => object)
      ).includes('fixtureHeld'),
      false
    );

    blind.sent();
    watcher.sent();
    knowing.add(us);
    [ours, theirs, blind, watcher].forEach((client) =>
      client.raise('fixture:shown', us)
    );
    expect(
      'the tiles an event changes go again to the player it changes them for, who knows them, and to who watches through them',
      [ours.sent(), theirs.sent(), blind.sent(), watcher.sent()],
      [[['deposit', 'iron']], [], [], [['deposit', 'iron']]]
    );

    // What is on a tile goes again in full only where the event says it changed.
    const { onTiles } = ours.patches,
      whole: unknown[][] = [];

    ours.patches.onTiles = (...tiles) => {
      whole.push(tiles);
    };
    ours.raise('fixture:shown', us);

    const forShown = whole.splice(0).length;

    ours.raise('fixture:worn');
    expect(
      'what is ours on a tile goes with it where an event wears it down',
      [forShown, whole.length, whole[0]?.[0] === tile],
      [0, 1, true]
    );
    ours.patches.onTiles = onTiles;
    ours.sent();

    theirs.patches.tile(tile);
    expect(
      'and the same tile sent to another says only what they may know',
      theirs.sent(),
      [['deposit', null]]
    );

    // Watching several players, the tiles say what the first of them knows (`unionView`).
    const several = clientOf(us, ourTile, [us, them]);

    several.sent();
    several.raise('fixture:shown', them);

    const forTheOther = several.sent();

    several.raise('fixture:shown', us);
    expect(
      "watching several, what one but the first learns changes none of the tiles they're sent",
      [forTheOther, several.sent()],
      [[], [['deposit', 'iron']]]
    );

    const before = logged;

    ours.sent();
    ours.sent();
    expect("a key that can't be worked out is logged once", logged, before);

    // What a city builds may turn on what its player has: it goes with a change, and not without one.
    const { getByPlayer } = cityRegistryInstance,
      { getByCity } = cityBuildRegistryInstance,
      city = { player: () => us },
      build = {
        id: () => 'CityBuild-fixture',
        city: () => city,
        toPlainObject: () => ({ hierarchy: {}, objects: {} }),
      },
      // Being founded: no build yet, which mustn't stop the rest.
      founded = {},
      previousRules = currentWorkerRules();
    let wholeCities = 0;

    cityRegistryInstance.getByPlayer = () => [founded, city] as any;
    cityBuildRegistryInstance.getByCity = (of: unknown) => {
      if (of === founded) {
        throw new TypeError('no build');
      }

      return build as any;
    };
    // Rules where a choice of build can change its city's yields (Civ2's): the city goes with a choice, but a change
    //  of what the player has is no choice (#2132).
    setWorkerRules({ cityBuildYields: true } as any);

    const buildsSent = (client = ours) => {
      client.patches.city = () => {
        wholeCities++;
      };

      return client.ids().filter((id) => id === build.id()).length;
    };

    try {
      const unchanged = buildsSent(),
        first = buildsSent(clientOf(us, ourTile));

      ours.patches.playerSent();

      const whole = buildsSent();

      held.set(us, 3);

      const changed = buildsSent();

      ours.patches.playerSent();
      held.set(us, 4);

      expect(
        "each city's build goes as a key changes, the player gone whole or not, and only then: not with the first of it",
        [unchanged, first, whole, changed, buildsSent(), buildsSent()],
        [0, 0, 0, 1, 1, 0]
      );
      expect('and never the city with it', wholeCities, 0);

      ours.patches.cityBuild(build as any);
      expect(
        'which does go with a choice of build, under these rules',
        [buildsSent(), wholeCities],
        [1, 1]
      );
    } finally {
      setWorkerRules(previousRules as any);
      cityRegistryInstance.getByPlayer = getByPlayer;
      cityBuildRegistryInstance.getByCity = getByCity;
    }
  } finally {
    console.error = error;
    clearContributions();
  }

  // The page's own key (#2124): a player's objectives, which an engine package gives them and no UI package names.
  //  Kept up as a plugin's key is, in a game that has them, and not there at all in one that hasn't.
  {
    expect(
      'with no plugin, and nothing giving a player objectives, still no key goes',
      clientOf(us, ourTile).sent(),
      []
    );

    const step = (status: string, current = 0) => ({
        id: 'fixture:story/first.step',
        group: 'fixture',
        status,
        condition: { type: 'cities-owned', count: 2 },
        progress: { current, target: 2 },
        requires: [],
        reward: { gold: 50 },
        endsGame: null,
        completedTurn: null,
        failedTurn: null,
      }),
      set = new Map<Player, object[]>([[us, [step('active')]]]),
      objectives = new AdditionalData(
        Player,
        'objectives',
        (player: Player) => set.get(player) ?? []
      );

    additionalDataRegistryInstance.register(objectives);

    try {
      const ours = clientOf(us, ourTile),
        theirs = clientOf(them, theirTile),
        first = ours.sent(),
        again = ours.sent();

      set.set(us, [step('active', 1)]);

      const further = ours.sent();

      set.set(us, [step('complete', 2)]);

      const done = ours.sent();

      ours.patches.playerSent();
      expect(
        'in a game that gives a player objectives they go with the first patch, as they are, with no plugin naming them; not again as they are; again as one gets further, and as it is done; and once the player has gone whole',
        [first, again, further, done, ours.sent(), ours.sent()],
        [
          [['objectives', [step('active')]]],
          [],
          [['objectives', [step('active', 1)]]],
          [['objectives', [step('complete', 2)]]],
          [['objectives', [step('complete', 2)]]],
          [],
        ]
      );
      expect('and each player is sent their own', theirs.sent(), [
        ['objectives', []],
      ]);
      expect(
        'the stand-in another player is sent has none of it',
        JSON.stringify(
          (unknownPlayerOf(us) as any).toPlainObject((object: any) => object)
        ).includes('objectives'),
        false
      );
    } finally {
      additionalDataRegistryInstance.unregister(objectives);
    }

    expect(
      'and none goes once nothing gives them',
      clientOf(us, ourTile).sent(),
      []
    );
  }

  // The page's other key (#2124): the named parts of the map a player has seen, which can be thousands of tiles. It
  //  says only what they have seen, so it isn't worked out again until they see another tile or go whole.
  {
    const seen = new Map<Player, { x: number; y: number }[]>([
        [us, [{ x: 1, y: 2 }]],
        [them, []],
      ]),
      asked = new Map<Player, number>(),
      river = (player: Player) => ({
        id: 'fixture-yellow-river',
        kind: 'river',
        tiles: seen.get(player) ?? [],
      }),
      landmarks = new AdditionalData(Player, 'landmarks', (player: Player) => {
        asked.set(player, (asked.get(player) ?? 0) + 1);

        return (seen.get(player) ?? []).length > 0 ? [river(player)] : [];
      }),
      world = { id: () => 'PlayerWorld-fixture', entries: () => [ourTile] },
      // What is sent of the key, leaving out the tile that was seen.
      keys = (client: ReturnType<typeof clientOf>) =>
        client.sent().filter(([index]) => index === 'landmarks');

    additionalDataRegistryInstance.register(landmarks);

    try {
      const ours = clientOf(us, ourTile),
        theirs = clientOf(them, theirTile),
        first = keys(ours),
        askedFirst = asked.get(us),
        again = [keys(ours), keys(ours), keys(ours)],
        askedAgain = asked.get(us);

      // Seen by the engine, which the client hasn't been told of: nothing says the key may have changed.
      seen.set(us, [
        { x: 1, y: 2 },
        { x: 2, y: 2 },
      ]);

      const untold = keys(ours);

      ours.patches.seenTile(world as any, ourTile);

      const told = keys(ours),
        askedTold = asked.get(us),
        after = keys(ours);

      // A tile seen that is part of no landmark: worked out once more, found as it was, and not sent.
      ours.patches.seenTile(world as any, ourTile);

      const elsewhere = keys(ours),
        askedElsewhere = asked.get(us);

      ours.patches.playerSent();

      expect(
        'a player’s landmarks go with the first patch, with no plugin naming them, and are not worked out again with each patch after it; a tile seen has them worked out once more, and sent if they have changed; and once the player has gone whole they go again',
        [
          first,
          askedFirst,
          again,
          askedAgain,
          untold,
          told,
          askedTold,
          after,
          elsewhere,
          askedElsewhere,
          keys(ours),
          keys(ours),
          asked.get(us),
        ],
        [
          [['landmarks', [{ ...river(us), tiles: [{ x: 1, y: 2 }] }]]],
          1,
          [[], [], []],
          1,
          [],
          [['landmarks', [river(us)]]],
          2,
          [],
          [],
          3,
          [['landmarks', [river(us)]]],
          [],
          4,
        ]
      );
      expect(
        'each player is sent their own, one who has seen none an empty list',
        keys(theirs),
        [['landmarks', []]]
      );
      expect(
        'the stand-in another player is sent has none of it',
        JSON.stringify(
          (unknownPlayerOf(us) as any).toPlainObject((object: any) => object)
        ).includes('landmarks'),
        false
      );
    } finally {
      additionalDataRegistryInstance.unregister(landmarks);
    }

    expect(
      'and none goes once nothing gives them',
      clientOf(us, ourTile).sent(),
      []
    );
  }

  const objectMap = { hierarchy: {}, objects: { us: { count: 5 } } } as any;

  expect(
    'the page takes a key sent as 0, or as nothing, and skips one sent without a value',
    [0, 3, null, false, '', 4, undefined].map((hierarchy) => {
      const { error } = console;

      console.error = () => {};

      try {
        applyDataPatches(
          objectMap,
          [
            { us: { index: 'count', value: { hierarchy, objects: {} } } },
          ] as any,
          { changed: () => {} }
        );
      } finally {
        console.error = error;
      }

      return objectMap.objects.us.count;
    }),
    [0, 3, null, false, '', 4, 4]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL pluginPlayerData\n${failures.join('\n')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS pluginPlayerData (${checks} checks)\n`);
  process.exit(0);
})();
