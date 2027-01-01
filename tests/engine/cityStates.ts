// City states (#2299), in games played through the worker as the page plays them, with the City states add-on: each
//  starts with its one city, and never has another; one is seated at its real place on the Earth; a save loads with them
//  city states still; and none of them stands in the way of a conquest. A game without the add-on refuses the seat.
//
//   --scenario played <file>     two city states among three civilizations, saved to <file> after `TURNS` turns
//   --scenario earth <file>      Venice and Singapore on the Earth, beside Rome's and China's neighbours
//   --scenario load <file>       load <file>, and say what its city states are
//   --scenario take <file>       load <file> with one of its city states made a person's, which the load refuses
//   --scenario gain <file>       a city captured by a city state, and one put to it in a treaty; and, with Religion,
//                                what a city state and a civilization with faith to spare may found
//   --scenario without <file>    a city state's seat in a game without the add-on
//   --scenario count <file>      a number of players and of city states, as New Game asks for, and no seats
//   --scenario greedy <file>     city states choosing civilizations the players need, which is refused
//   --scenario full <file>       more city states than there are nations left to play them
//   --scenario crowded <file>    as many as the Earth can be asked for, beside players yet to be given a civilization
//   --scenario uncounted <file>  a number of city states in a game without the add-on
//   --scenario alone <file>      the same seats as `played`, without the Civilizations add-on

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import { cityLimitOf } from '@civ-clone/base-city-limit/limits';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { execFileSync } from 'child_process';
import { isCityState } from '@civ-clone/base-city-state/cityStateOf';
import City from '@civ-clone/core-city/City';
import CityTerm from '@civ-clone/base-deal-term-city/CityTerm';
import Deal from '@civ-clone/core-deal/Deal';
import Palace from '@civ-clone/base-city-improvement-palace/Palace';
import { checkDeal } from '@civ-clone/core-deal/settle';
import { savedSeats } from '@civ-clone/ui-protocol/lib/savedSeats';
import { isSeat } from '@civ-clone/ui-protocol/lib/seats';
import { cityStateTypes } from '@civ-clone/ui-worker-client/lib/cityStates';
import { isConquest } from '@civ-clone/base-game-end/lib/conquest';
import { dirname, join } from 'path';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import pluginSets from '../../src/js/pluginSets';
import {
  allowedCivilizations,
  mapToPlay,
} from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import Civilization from '@civ-clone/core-civilization/Civilization';
import World from '@civ-clone/core-world/World';
import { tmpdir } from 'os';
import EarthStartTile from '@civ-clone/civ1-earth-generator/EarthStartTile';
import { instance as earthStartTiles } from '@civ-clone/civ1-earth-generator/EarthStartTileRegistry';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { maxReligions } from '@civ-clone/religion/numbers';
import { stateOf } from '@civ-clone/religion/lib/state';

const TURNS = Number(process.env.CITY_STATE_TURNS ?? 120),
  // Their starts on the 80 x 50 Earth (city-states-civ1's `EarthStartTiles`).
  VENICE = [36, 17],
  SINGAPORE = [66, 29];

// The scenarios that say how many of each there are, and not who.
const COUNTS: { [scenario: string]: { players: number; cityStates: number } } =
  {
    count: { players: 3, cityStates: 4 },
    full: { players: 5, cityStates: 30 },
    crowded: { players: 7, cityStates: 14 },
    uncounted: { players: 3, cityStates: 4 },
  };

type PlayerReport = {
  civilization: string;
  leader: string | null;
  cityState: boolean;
  // Whether its civilization is one that only ever plays as a city state.
  only: boolean;
  // As the pages are told, by the civilization's own attribute.
  marked: boolean;
  limit: number | null;
  cities: { name: string; x: number; y: number; size: number; built: number }[];
};

type Report = {
  error: string | null;
  // As the first turn starts, and as it was reported.
  first: PlayerReport[];
  last: PlayerReport[];
  // The most cities each city state had at the start of any turn.
  most: { [civilization: string]: number };
  // Whether the first civilization would have conquered the world with only the city states left, and with one more.
  conquest: boolean[];
  gained?: Gained;
  religion?: ReligionReport;
  // The civilizations playing that the rules wouldn't let play beside the others.
  barred: string[];
  // How many nations there are to play, city states' included.
  nations: number;
  // On the Earth: how many city states and civilizations have a start, and each start tile one shares with anyone, on any of its maps.
  starts?: { cityStates: number; others: number; shared: string[] };
};

// With Religion, once each has the faith to found with: why a city state and a civilization can't found a pantheon and a
//  religion, or null when they can; how many religions the world can have; and how many it could with only the
//  civilizations counted.
type ReligionReport = {
  state: (string | null)[];
  civilization: (string | null)[];
  allowed: number;
  forCivilizations: number;
};

// What came of a city each way a city state, and then another civilization, could gain one.
type Gained = {
  // Why a deal that gives it a city can't be made, or null when it can.
  treaty: { state: string | null; civilization: string | null };
  // Whether the city captured still stands, and how many cities its captor went from and to.
  capture: { state: CaptureReport; civilization: CaptureReport };
};

type CaptureReport = { stands: boolean; before: number; after: number };

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1]!,
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2]!;

const nameOf = (player: Player): string =>
    typeNameOf(player.civilization().sourceClass()),
  playersNow = (): PlayerReport[] =>
    defaultGame.players
      .entries()
      .filter((player) => nameOf(player) !== 'Barbarian')
      .map((player) => {
        const leader = player.civilization().leader();

        return {
          civilization: nameOf(player),
          leader: leader === null ? null : typeNameOf(leader.sourceClass()),
          cityState: isCityState(defaultGame, player),
          only: cityStateTypes(defaultGame).some(
            (CityStateType) => typeNameOf(CityStateType) === nameOf(player)
          ),
          marked: player
            .civilization()
            .attributes()
            .some(
              (attribute) =>
                attribute.name() === 'cityState' && attribute.value() === true
            ),
          limit: cityLimitOf(defaultGame, player),
          cities: defaultGame.cities.getByPlayer(player).map((city) => ({
            name: city.name(),
            x: city.tile().x(),
            y: city.tile().y(),
            size: defaultGame.cityGrowth.getByCity(city).size(),
            built: defaultGame.cityImprovements.getByCity(city).length,
          })),
        };
      });

let world: World | null = null,
  nations = 0;

engine.on('world:built', (built: World): void => {
  world = built;
});

const barred = (): string[] => {
  const types = defaultGame.players
    .entries()
    .filter((player) => nameOf(player) !== 'Barbarian')
    .map(
      (player) => player.civilization().sourceClass() as typeof Civilization
    );

  return world === null
    ? []
    : types
        .filter(
          (type) =>
            allowedCivilizations(
              [type],
              types.filter((other) => other !== type),
              mapToPlay(world!),
              defaultGame.rules
            ).length === 0
        )
        .map((type) => typeNameOf(type));
};

// Both add-ons bring starts, and neither knows the other's, so only a game with both can say that they keep apart.
const earthStarts = (): Report['starts'] => {
  const starts = (
      earthStartTiles.filter(
        (start) => start instanceof EarthStartTile
      ) as EarthStartTile[]
    ).map((start) => ({
      name: typeNameOf(start.civilizationType()),
      cityState: cityStateTypes(defaultGame).includes(start.civilizationType()),
      places: Object.entries(start.startTiles()).map(
        ([map, { x, y }]) => `${map} ${x},${y}`
      ),
    })),
    cityStates = starts.filter(({ cityState }) => cityState);

  return {
    cityStates: cityStates.length,
    others: starts.length - cityStates.length,
    shared: cityStates.flatMap((cityState) =>
      starts
        .filter((start) => start !== cityState)
        .flatMap(({ name, places }) =>
          places
            .filter((place) => cityState.places.includes(place))
            .map((place) => `${cityState.name}, ${name}: ${place}`)
        )
    ),
  };
};

const play = (name: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    replies: { data: any; id: number }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any, id: number) =>
        replies.push({ data, id }),
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => sent.push({ channel, data }),
    },
    until = async (done: () => boolean, tries = 30000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length;

      receivers.get(channel)!(data, { id });

      if (!(await until(() => replies.some((reply) => reply.id === id)))) {
        throw new Error(`${channel} wasn't answered`);
      }

      return replies.find((reply) => reply.id === id)!.data;
    },
    failed = (): string | null =>
      sent.find(
        ({ channel }) => channel === 'workerError' || channel === 'loadFailed'
      )?.data?.message ?? null,
    most: { [civilization: string]: number } = {},
    citiesOf = (player: Player): City[] =>
      defaultGame.cities.getByPlayer(player),
    civilizations = (): Player[] =>
      defaultGame.players
        .entries()
        .filter(
          (player) =>
            nameOf(player) !== 'Barbarian' && !isCityState(defaultGame, player)
        ),
    // A civilization with a city to give, one to lose to each captor, and its capital besides: each past size 1, as
    //  Civilization's rules destroy a smaller one that's captured, whoever takes it.
    spare = (player: Player): City[] =>
      citiesOf(player).filter(
        (city) =>
          defaultGame.cityGrowth.getByCity(city).size() > 1 &&
          !defaultGame.cityImprovements
            .getByCity(city)
            .some((improvement) => improvement instanceof Palace)
      ),
    giver = (): Player | undefined =>
      civilizations().find((player) => spare(player).length > 1),
    gain = (): Gained => {
      const from = giver()!,
        [forState, forCivilization] = spare(from),
        state = defaultGame.players
          .entries()
          .find((player) => isCityState(defaultGame, player))!,
        civilization = civilizations().find((player) => player !== from)!,
        treatyWith = (to: Player, city: City): string | null =>
          checkDeal(
            new Deal(from, to, new CityTerm(from, to, city)),
            defaultGame.rules
          )?.reason ?? null,
        treaty = {
          state: treatyWith(state, forState!),
          civilization: treatyWith(civilization, forCivilization!),
        },
        captureBy = (captor: Player, city: City): CaptureReport => {
          const before = citiesOf(captor).length;

          city.capture(captor);

          return {
            stands: !city.destroyed(),
            before,
            after: citiesOf(captor).length,
          };
        };

      return {
        treaty,
        capture: {
          state: captureBy(state, forState!),
          civilization: captureBy(civilization, forCivilization!),
        },
      };
    },
    religion = (): ReligionReport => {
      const religions = stateOf(defaultGame)!,
        all = defaultGame.players
          .entries()
          .filter(
            (player) =>
              nameOf(player) !== 'Barbarian' &&
              religions.cities(player).length > 0
          ),
        state = all.find((player) => isCityState(defaultGame, player))!,
        civilization = all.find((player) => !isCityState(defaultGame, player))!,
        refusals = (player: Player): (string | null)[] => {
          religions.store(player).add(10_000);

          return [
            religions.pantheonRefusal(player),
            religions.foundingRefusal(player),
          ];
        };

      return {
        state: refusals(state),
        civilization: refusals(civilization),
        allowed: religions.religionsAllowed(),
        forCivilizations: maxReligions(
          all.filter((player) => !isCityState(defaultGame, player)).length
        ),
      };
    },
    report = (
      first: PlayerReport[],
      gained?: Gained,
      religion?: ReligionReport
    ): never => {
      const last = playersNow(),
        players = defaultGame.players.entries(),
        [conqueror, rival] = players.filter(
          (player) =>
            nameOf(player) !== 'Barbarian' && !isCityState(defaultGame, player)
        ),
        states = players.filter((player) => isCityState(defaultGame, player));

      process.stdout.write(
        `\n${JSON.stringify({
          error: failed(),
          first,
          gained,
          religion,
          last,
          most,
          barred: barred(),
          nations,
          ...(name === 'earth' ? { starts: earthStarts() } : {}),
          conquest:
            conqueror === undefined || rival === undefined
              ? []
              : [
                  [conqueror, ...states],
                  [conqueror, rival, ...states],
                ].map((left) =>
                  isConquest(
                    { entries: () => left } as any,
                    defaultGame.playerWorlds,
                    defaultGame.rules
                  )
                ),
        } as Report)}\n`
      );
      process.exit(0);
    };

  let turns = 0,
    first: PlayerReport[] = [];

  engine.on('turn:start', (): void => {
    turns++;

    const now = playersNow();

    if (turns === 1) {
      first = now;
    }

    now
      .filter(({ cityState }) => cityState)
      .forEach(({ civilization, cities }) => {
        most[civilization] = Math.max(most[civilization] ?? 0, cities.length);
      });
  });

  console.error = () => {};
  console.warn = () => {};

  new Game(transport, pluginsFrom(pluginSets));

  (async (): Promise<void> => {
    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

    if (name === 'load' || name === 'take') {
      const data = readFileSync(path, 'utf8'),
        taken = savedSeats(JSON.parse(data)).find(({ seat }) => seat.cityState);

      receivers.get('load')!({
        data,
        ...(name === 'take'
          ? {
              seats: {
                'Player-1': { kind: 'computer' },
                [taken!.playerId]: { kind: 'human' },
              },
            }
          : {}),
      });

      await until(() =>
        sent.some(
          ({ channel, data }) =>
            channel === 'loadFailed' ||
            (channel === 'notification' &&
              typeof data === 'string' &&
              data.startsWith('loaded'))
        )
      );

      report(playersNow());

      return;
    }

    await ask('choosePluginSet', {
      id: pluginSets.default,
      addOns:
        name === 'without' || name === 'uncounted'
          ? []
          : name === 'alone' || name === 'full' || name === 'greedy'
          ? ['city-states']
          : [
              'city-states',
              'civilizations',
              ...(name === 'gain' ? ['deals', 'religion'] : []),
            ],
    });

    Object.entries({
      ...(name === 'earth' || name === 'crowded'
        ? { topologyId: 'square', earth: true, width: 80, height: 50 }
        : name === 'played'
        ? // Room for every civilization to have a second city by the end, whoever is drawn: Chieftain's computer players
          //  are slow to spread.
          { width: 64, height: 40 }
        : { width: 40, height: 25 }),
      difficulty: 'Chieftain',
      ...COUNTS[name],
      seats:
        COUNTS[name] !== undefined
          ? undefined
          : name === 'earth'
          ? [
              { kind: 'human', civilization: 'English' },
              { kind: 'computer', civilization: 'Zulu' },
              { kind: 'computer' },
              { kind: 'computer', cityState: true, civilization: 'Venetian' },
              {
                kind: 'computer',
                cityState: true,
                civilization: 'Singaporean',
                leader: 'YusofIshak',
              },
              { kind: 'computer', cityState: true },
            ]
          : name === 'greedy'
          ? [
              { kind: 'human' },
              { kind: 'computer' },
              // All of Civ1's civilizations but one.
              ...(
                defaultGame.civilizations.entries() as (typeof Civilization)[]
              )
                .slice(1)
                .map((CivilizationType) => ({
                  kind: 'computer',
                  cityState: true,
                  civilization: typeNameOf(CivilizationType),
                })),
            ]
          : [
              // Not drawn where the game is played on until someone has cities to give: a game that goes on.
              {
                kind: 'human',
                ...(name === 'gain' ? { civilization: 'Roman' } : {}),
              },
              { kind: 'computer' },
              { kind: 'computer' },
              { kind: 'computer', cityState: true },
              { kind: 'computer', cityState: true, civilization: 'Greek' },
            ],
    }).forEach(([option, value]) =>
      receivers.get('setOption')!({ name: option, value })
    );

    // Before they're given out: each one played is taken from those left.
    nations = new Set([
      ...defaultGame.civilizations.entries(),
      ...cityStateTypes(defaultGame),
    ]).size;

    receivers.get('start')!(null);

    if (name === 'gain') {
      const over = (): boolean =>
        sent.some(({ channel }) => channel === 'gameOver');

      await until(() => giver() !== undefined || failed() !== null || over());

      if (giver() === undefined && over()) {
        throw new Error('The game was over before anyone had cities to give.');
      }

      if (failed() !== null) {
        report(first);
      }

      // Before any city changes hands.
      const founding = religion();

      report(first, gain(), founding);

      return;
    }

    await until(
      () =>
        turns >= (name === 'played' ? TURNS : 1) ||
        failed() !== null ||
        sent.some(({ channel }) => channel === 'gameOver')
    );

    if (name === 'played' && failed() === null) {
      receivers.get('save')!({ name: 'city states' });
      writeFileSync(
        path,
        sent.find(({ channel }) => channel === 'saveGame')!.data.data
      );
    }

    report(first);
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  play(scenario, file!);
} else {
  const failures: string[] = [];
  let checks = 0,
    finished = false;

  const expect = (
    description: string,
    actual: unknown,
    expected: unknown
  ): void => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  };

  // A run that stops before it reports has checked nothing (#473).
  process.on('exit', (code: number): void => {
    if (code === 0 && !finished) {
      process.stderr.write('FAIL cityStates: stopped before the checks ran\n');
      process.exitCode = 1;
    }
  });

  const run = (name: string, path: string): Report => {
      try {
        const output = execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            env: process.env,
            maxBuffer: 256 * 1024 * 1024,
            timeout: 5 * 60 * 1000,
          }
        );

        return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
      } catch (error) {
        process.stderr.write(
          `FAIL cityStates: ${name} did not report\n${
            (error as any)?.stderr || (error as any)?.message || error
          }\n`
        );
        process.exit(1);
      }
    },
    states = (players: PlayerReport[]): PlayerReport[] =>
      players.filter(({ cityState }) => cityState),
    path = join(mkdtempSync(join(tmpdir(), 'city-states-')), 'game.json');

  expect(
    'only a computer’s seat is a city state’s, and only by `true`',
    [
      { kind: 'computer', cityState: true },
      { kind: 'human', cityState: true },
      { kind: 'computer', cityState: 'yes' },
      { kind: 'computer', cityState: false },
    ].map(isSeat),
    [true, false, false, false]
  );
  expect(
    'and only a city state’s seat has a type of one, by name',
    [
      { kind: 'computer', cityState: true, cityStateType: 'GoldCityState' },
      { kind: 'computer', cityStateType: 'GoldCityState' },
      { kind: 'human', cityStateType: 'GoldCityState' },
      { kind: 'computer', cityState: true, cityStateType: 1 },
    ].map(isSeat),
    [true, false, false, false]
  );

  const played = run('played', path);

  if (process.argv.includes('--show')) {
    process.stdout.write(`${JSON.stringify(played, null, 1)}\n`);
  }

  expect('the game starts', played.error, null);
  expect(
    'the two seats are city states, after the civilizations, and no one else is',
    played.first.map(({ cityState }) => cityState),
    [false, false, false, true, true]
  );
  expect(
    'one of any civilization can be a city state',
    played.first[4]?.civilization,
    'Greek'
  );
  expect(
    'one left to chance is one that only ever plays as a city state, and no one else is',
    played.first.map(({ only }) => only),
    [false, false, false, true, false]
  );
  expect(
    'each starts with one city, which is its limit, and has a leader',
    states(played.first).map(({ cities, limit, leader }) => [
      cities.length,
      limit,
      leader !== null,
    ]),
    [
      [1, 1, true],
      [1, 1, true],
    ]
  );
  expect(
    'each is marked for the pages, and no civilization is',
    played.first.map(({ marked }) => marked),
    [false, false, false, true, true]
  );
  expect(
    `neither has a second city in ${TURNS} turns`,
    Object.values(played.most),
    [1, 1]
  );
  expect(
    'the civilizations have more, on the same land',
    played.last.some(
      ({ cityState, cities }) => !cityState && cities.length > 1
    ),
    true
  );
  expect(
    'a civilization has conquered the world with only city states left beside it, and not with a rival',
    played.conquest,
    [true, false]
  );

  const loaded = run('load', path),
    kept = (players: PlayerReport[]) =>
      states(players).map(({ civilization, limit, marked, cities }) => ({
        civilization,
        limit,
        marked,
        cities,
      }));

  expect('the save loads', loaded.error, null);
  expect(
    'with the same city states, their cities, limits and marks',
    kept(loaded.last),
    kept(played.last)
  );

  // As beta saved it, when the Civilizations add-on brought city states (`saveRepairs.ts`' `city-states-add-on`).
  const old = join(dirname(path), 'beta.json'),
    beta = JSON.parse(readFileSync(path, 'utf8')),
    since = (name: string): boolean => name.includes('city-states');

  beta.addOns = beta.addOns.filter((id: string) => !since(id));
  beta.also = beta.also.filter((name: string) => !since(name));
  Object.keys(beta.engine.plugins)
    .filter(since)
    .forEach((name) => delete beta.engine.plugins[name]);
  writeFileSync(old, JSON.stringify(beta));

  const fromBeta = run('load', old);

  expect(
    'and so does one from when the Civilizations add-on brought them',
    [beta.addOns, beta.also, fromBeta.error, kept(fromBeta.last)],
    [
      ['civilizations'],
      ['@civ-clone/civilizations-civ1'],
      null,
      kept(played.last),
    ]
  );

  const taken = run('take', path);

  expect(
    'a save isn’t loaded with a city state made a person’s',
    taken.error,
    "A city state can't be played by a person."
  );

  const { gained, religion } = run('gain', path);

  // A civilization may have founded its own by now, or be too late to: never is it one of those who can't.
  expect(
    'a city state founds no pantheon and no religion, where a civilization may',
    [
      religion?.state,
      religion?.civilization.some((refusal) => refusal === 'not-a-founder'),
    ],
    [['not-a-founder', 'not-a-founder'], false]
  );
  expect(
    'nor does it make room for another religion in the world',
    religion?.allowed ?? null,
    religion?.forCivilizations
  );

  expect(
    'no treaty gives a city state a second city, where the same one can give a civilization another',
    [gained?.treaty.state !== null, gained?.treaty.civilization],
    [true, null]
  );
  expect(
    'a city a city state captures is destroyed, and it keeps its one',
    gained?.capture.state,
    { stands: false, before: 1, after: 1 }
  );
  expect(
    'where a civilization keeps the one it captures',
    [
      gained?.capture.civilization.stands,
      (gained?.capture.civilization.after ?? 0) -
        (gained?.capture.civilization.before ?? 0),
    ],
    [true, 1]
  );

  const earth = run('earth', path);

  if (process.argv.includes('--show')) {
    process.stdout.write(`${JSON.stringify(earth, null, 1)}\n`);
  }

  expect('the Earth game starts', earth.error, null);
  expect(
    'Venice and Singapore are at their places on the Earth, with the leader chosen',
    [
      states(earth.first)
        .slice(0, 2)
        .map(({ cities: [city] }) => [city?.name, city?.x, city?.y]),
      states(earth.first)[1]?.leader,
    ],
    [
      [
        ['Venice', ...VENICE],
        ['Singapore', ...SINGAPORE],
      ],
      'YusofIshak',
    ]
  );
  expect(
    'and no city state starts where another does, on any Earth map, with both add-ons’ civilizations there',
    earth.starts,
    { cityStates: 8, others: 73, shared: [] }
  );
  expect(
    'and the third, left to chance, is a city state too',
    [
      states(earth.first).length,
      states(earth.first).every(
        ({ cities, only }) => cities.length === 1 && only
      ),
    ],
    [3, true]
  );
  expect(
    'without the add-on, a city state’s seat is refused before the game starts',
    run('without', path).error,
    'This game has no city states to seat.'
  );

  expect(
    'and so are city states that leave the players too few civilizations',
    run('greedy', path).error,
    'The city states have chosen civilizations the players need.'
  );

  const alone = run('alone', path);

  expect(
    'and it needs no other add-on: city states play without the Civilizations add-on',
    [
      alone.error,
      states(alone.first).map(({ only, limit, cities }) => [
        only,
        limit,
        cities.length,
      ]),
    ],
    [
      null,
      [
        [true, 1, 1],
        [false, 1, 1],
      ],
    ]
  );

  const numbers = ({ error, first, barred }: Report) => [
    error,
    first.length - states(first).length,
    states(first).length,
    barred,
  ];

  expect(
    'a game can say how many city states it has, beside its players and not among them',
    numbers(run('count', path)),
    [null, 3, 4, []]
  );
  expect(
    'and has none without the add-on, whatever it says',
    numbers(run('uncounted', path)),
    [null, 3, 0, []]
  );

  const fullReport = run('full', path),
    full = numbers(fullReport);

  expect(
    'asked for more than there are nations to play them, it has as many as there are, and every player still has a civilization',
    [full[0], full[1], full[3]],
    [null, 5, []]
  );
  expect(
    'which are all the city states and the civilizations left',
    full[2],
    fullReport.nations - 5
  );

  const crowded = numbers(run('crowded', path));

  expect(
    'on the Earth they leave the players room: nobody starts too near another',
    [crowded[0], crowded[1], crowded[3]],
    [null, 7, []]
  );
  expect(
    'and there are still at least as many as it has by default',
    Number(crowded[2]) >= 7,
    true
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL cityStates (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS cityStates (${checks} checks)\n`);
}
