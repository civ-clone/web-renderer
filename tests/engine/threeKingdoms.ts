// Does the Three Kingdoms scenario start, play, save, load and end as the page starts it (#2353, #2124)? The real
//  installed set, through the worker's own requests, in the order the Scenarios menu sends them: `pluginSets` (to read
//  the scenario's seats), `choosePluginSet`, `setOptions` with exactly what the page builds from those seats
//  (`scenarioOptions`), then `start`. One seat is a person's, played here by a stub that only ends its turns.
//
// Each game is a process of its own, as the plugins can't be unloaded:
//
//   --scenario play <file>   Shu a person's, the rest the computer's: 22 turns, then saved to <file>
//   --scenario load <file>   <file> loaded in a fresh worker, and played on three turns
//   --scenario ends          every seat the computer's, to the scenario's last year
//   --scenario refused       a seat left out, so the scenario refuses its opening: what the page is sent, in order
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import Game from '@civ-clone/ui-worker-client/Game';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import withoutIdleRevolution from '@civ-clone/ui-worker-client/lib/revolutionChoice';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { instance as yearInstance } from '@civ-clone/core-game-year/Year';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import Player from '@civ-clone/core-player/Player';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import {
  SCENARIO_REFUSED,
  ScenarioDescription,
  scenarioOptions,
} from '@civ-clone/ui-protocol/lib/scenario';
import { REFUSED_REASON } from '@civ-clone/core-scenario/placeOpening';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { civilopediaData } from '@civ-clone/ui-worker-client/lib/civilopedia';
import requirementsData from '@civ-clone/ui-worker-client/lib/requirements';

const SET = 'three-kingdoms',
  PLAY_AS = 'Shu',
  TURNS = 22;

type Report = {
  // The scenario as the worker told the page of it.
  told: { offered: unknown; scenario: ScenarioDescription | null } | null;
  // What the page sent as the game's options.
  options: unknown;
  chosen: unknown;
  // Every channel the page was sent on, in order, each once.
  channels: string[];
  // The world the person's page was sent.
  world: {
    width: unknown;
    height: unknown;
    wrapsX: unknown;
    wrapsY: unknown;
  } | null;
  // Who plays: each player's civilization, leader and client, in player order.
  players: { civilization: string; leader: string | null; client: string }[];
  // The person's own: the units and cities they have, by name.
  human: {
    civilization: string;
    leader: string | null;
    units: string[];
    // The governments the person could change to now.
    governments: string[];
    // Whether the rules offer the person a revolution, whether the list the page is patched with has it, and how many
    //  times it is in what the page was sent: the first `gameData`, and everything after.
    revolution: (boolean | number)[];
    cities: string[];
  } | null;
  turns: number;
  // The Civilopedia's entries, by kind, and what each advance is said to lead to.
  pedia: { [kind: string]: string[] };
  leadsTo: { [advance: string]: string[] };
  // What the worker says the game has none of.
  lacks: unknown;
  // How many turns a player finished.
  playerTurns: number;
  year: number | null;
  // Everything said on `console.error` and `console.warn`, and every `workerError`.
  errors: string[];
  workerErrors: string[];
  set: unknown;
  loadFailed: unknown;
  // How the game ended, if it did: `game:over`'s reason, and what the page was told.
  over: { reason: string; turn: number; year: number | null } | null;
  gameOver: any;
  // Why, each time the page was told the game was over, in order.
  gameOvers: string[];
  // The add-ons the scenario's set is played with unless told otherwise, as the worker told of them.
  ownAddOns: unknown;
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2];

// One game in this process, driven through the worker's receivers as the page drives it, which reports what it saw as
//  a last line of JSON and exits.
const play = (name: string, path: string | null): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    once = new Map<string, (data: any) => void>(),
    replies: { channel: string; data: any; id: number }[] = [],
    errors: string[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: (channel: string, handler: (data: any) => void) => {
        once.set(channel, handler);

        return () => {
          if (once.get(channel) === handler) {
            once.delete(channel);
          }
        };
      },
      reply: (channel: string, data: any, id: number) => {
        replies.push({ channel, data, id });
      },
      // Whatever the worker asks of the page is never answered: a person who only ends their turns answers nothing.
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        sent.push({ channel, data });

        // A question put to the person, as a neighbour's envoy puts one: they answer nothing in particular, which the
        //  worker takes as it would no answer at all, so the game goes on.
        if (channel === 'chooseFromList') {
          setTimeout((): void => {
            const answer = once.get(channel);

            once.delete(channel);
            answer?.('nothing in particular');
          }, 0);
        }
      },
    },
    until = async (done: () => boolean, tries = 6000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    // A request as the page makes one: answered with a reply carrying its id, or refused with a `requestFailed`.
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length + sent.length;

      receivers.get(channel)!(data, { id });

      for (let i = 0; i < 3000; i++) {
        const reply = replies.find((candidate) => candidate.id === id),
          failure = sent.find(
            (candidate) =>
              candidate.channel === 'requestFailed' && candidate.data?.id === id
          );

        if (reply) {
          return reply.data;
        }

        if (failure) {
          throw new Error(failure.data.message);
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      throw new Error(`${channel} was never answered`);
    },
    said =
      (kind: string) =>
      (...args: unknown[]): void => {
        errors.push(
          `${kind}: ${args
            .map((arg) =>
              arg instanceof Error ? arg.stack ?? arg.message : String(arg)
            )
            .join(' ')}`.slice(0, 600)
        );
      };

  let turns = 0,
    playerTurns = 0,
    over: Report['over'] = null,
    told: Report['told'] = null,
    ownAddOns: unknown = null,
    lacks: unknown = null,
    options: unknown = null,
    chosen: unknown = null;

  const yearNow = (): number | null => {
      try {
        return yearInstance.value(turnInstance.value());
      } catch {
        return null;
      }
    },
    human = (): Player | null =>
      playerRegistryInstance
        .entries()
        .find((player) =>
          clientRegistryInstance
            .getBy('player', player)
            .some((client) => client.constructor.name === 'DataTransferClient')
        ) ?? null,
    civilizationOf = (player: Player): string =>
      typeNameOf(player.civilization().sourceClass()),
    leaderOf = (player: Player): string | null => {
      const leader = player.civilization().leader();

      return leader === null ? null : typeNameOf(leader.sourceClass());
    },
    // The world in the first `gameData` the page was sent: wherever in it the player's world is.
    worldSent = (): Report['world'] => {
      const message = sent.find(({ channel }) => channel === 'gameData');

      if (message === undefined) {
        return null;
      }

      const seen = new Set<unknown>();
      let found: any = null;

      const look = (value: any): void => {
        if (
          found !== null ||
          value === null ||
          typeof value !== 'object' ||
          seen.has(value)
        ) {
          return;
        }

        seen.add(value);

        if (value._ === 'PlayerWorld' && 'width' in value) {
          found = value;

          return;
        }

        Object.values(value).forEach(look);
      };

      look(message.data);

      return found === null
        ? null
        : {
            width: found.width,
            height: found.height,
            wrapsX: found.wrapsX,
            wrapsY: found.wrapsY,
          };
    },
    report = (written: any = null): never => {
      const person = human();

      process.stdout.write(
        JSON.stringify({
          told,
          options,
          chosen,
          channels: [...new Set(sent.map(({ channel }) => channel))],
          world: worldSent(),
          players: playerRegistryInstance.entries().map((player) => ({
            civilization: civilizationOf(player),
            leader: leaderOf(player),
            client:
              clientRegistryInstance.getBy('player', player)[0]?.constructor
                .name ?? '',
          })),
          human:
            person === null
              ? null
              : {
                  civilization: civilizationOf(person),
                  leader: leaderOf(person),
                  units: unitRegistryInstance
                    .getByPlayer(person)
                    .map((unit) => unit.constructor.name)
                    .sort(),
                  governments: playerGovernmentRegistryInstance
                    .getByPlayer(person)
                    .available()
                    .map((Government) => Government.name)
                    .sort(),
                  revolution: [
                    ...[
                      person.actions(),
                      withoutIdleRevolution(person.actions(), person),
                    ].map((actions) =>
                      actions.some(
                        (action) => action.constructor.name === 'Revolution'
                      )
                    ),
                    ...[
                      sent.filter(({ channel }) => channel === 'gameData')[0],
                      ...sent.filter(({ channel }) => channel !== 'gameData'),
                    ]
                      .map(
                        (message) =>
                          JSON.stringify(message ?? null).split(
                            '"_":"Revolution"'
                          ).length - 1
                      )
                      .reduce(
                        (counts: number[], count, index) =>
                          index === 0
                            ? [count, 0]
                            : [counts[0]!, counts[1]! + count],
                        [0, 0]
                      ),
                    // That the first data does carry the person's actions, by another it has.
                    JSON.stringify(
                      sent.filter(({ channel }) => channel === 'gameData')[0] ??
                        null
                    ).includes('"_":"AdjustTradeRates"'),
                  ],
                  cities: cityRegistryInstance
                    .getByPlayer(person)
                    .map((city) => city.name())
                    .sort(),
                },
          turns,
          lacks,
          pedia: civilopediaData().reduce((kinds, { kind, name }) => {
            (kinds[kind] ??= []).push(name);

            return kinds;
          }, {} as { [kind: string]: string[] }),
          leadsTo: requirementsData().reduce((leads, { subject, targets }) => {
            targets.forEach((target) => {
              if ('class' in target) {
                (leads[target.class] ??= []).push(subject);
              }
            });

            return leads;
          }, {} as { [advance: string]: string[] }),
          playerTurns,
          year: yearNow(),
          errors,
          workerErrors: sent
            .filter(({ channel }) => channel === 'workerError')
            .map(({ data }) => String(data?.message)),
          set: written?.pluginSet ?? null,
          loadFailed:
            sent.find(({ channel }) => channel === 'loadFailed')?.data
              ?.message ?? null,
          over,
          gameOver:
            sent.find(({ channel }) => channel === 'gameOver')?.data ?? null,
          gameOvers: sent
            .filter(({ channel }) => channel === 'gameOver')
            .map(({ data }) => String(data?.reason)),
          ownAddOns,
        } as Report) + '\n'
      );
      process.exit(0);
    },
    // The file the worker writes for the page's Save.
    saved = (): any => {
      receivers.get('save')!({ name: 'three kingdoms' });

      const message = [...sent]
        .reverse()
        .find(({ channel }) => channel === 'saveGame');

      if (!message) {
        throw new Error(
          `nothing was saved: ${JSON.stringify(
            sent.filter(({ channel }) => channel === 'notification').slice(-5)
          )}`
        );
      }

      return JSON.parse(message.data.data);
    },
    // A person who does nothing but end their turns: with nothing left to do first (no moves, something researched),
    //  as the page's End turn is sent.
    endTurnsUntil = async (done: () => boolean): Promise<boolean> =>
      until(() => {
        if (done()) {
          return true;
        }

        const person = human();

        if (person === null || over !== null) {
          return false;
        }

        // Once for each turn the person is handed.
        const waiting = sent.filter(
          ({ channel }) => channel === 'turnStarted'
        ).length;

        if (waiting === handled) {
          return false;
        }

        handled = waiting;

        unitRegistryInstance
          .getByPlayer(person)
          .forEach((unit) => unit.moves().set(0));

        try {
          const research = playerResearchRegistryInstance.getByPlayer(person);

          if (research.researching() === null && research.available()[0]) {
            research.research(research.available()[0]!);
          }
        } catch {
          // Nothing to research.
        }

        // A city with nothing to build builds the first thing it can.
        cityRegistryInstance.getByPlayer(person).forEach((city) => {
          const cityBuild = cityBuildRegistryInstance.getByCity(city);

          if (cityBuild.building() === null && cityBuild.available()[0]) {
            cityBuild.build(cityBuild.available()[0]!.item());
          }
        });

        receivers.get('action')!({ name: 'EndTurn' });

        return false;
      }, 30000);

  let handled = 0;

  engine.on('turn:start', (): void => {
    turns++;
  });

  engine.on('player:turn-end', (): void => {
    playerTurns++;
  });

  engine.on('game:over', (gameResult: any): void => {
    over = {
      reason: gameResult.reason(),
      turn: gameResult.turn(),
      year: yearNow(),
    };
  });

  console.error = said('error');
  console.warn = said('warn');

  new Game(transport, pluginsFrom(pluginSets));

  (async (): Promise<void> => {
    if (name === 'load') {
      receivers.get('load')!({ data: readFileSync(path!, 'utf8') });

      if (
        !(await until(() =>
          sent.some(
            ({ channel, data }) =>
              channel === 'loadFailed' ||
              (channel === 'notification' &&
                typeof data === 'string' &&
                data.startsWith('loaded'))
          )
        ))
      ) {
        throw new Error('the save never finished loading');
      }

      const from = turns;

      await endTurnsUntil(() => turns >= from + 3);

      report(saved());

      return;
    }

    // As the Scenarios menu does: which scenarios there are, for a page with no art but its own.
    const answer = await ask('pluginSets', []),
      set = answer.sets.find(({ id }: { id: string }) => id === SET);

    told =
      set === undefined
        ? null
        : { offered: set.offered ?? null, scenario: set.scenario ?? null };

    ownAddOns =
      set === undefined
        ? null
        : [set.coreAddOns ?? [], set.defaultAddOns ?? []];

    if (set?.scenario === undefined) {
      report();
    }

    // By its id alone, as the page asks for a set with no add-ons of its own and none ticked (`playGame`).
    chosen = await ask('choosePluginSet', SET);

    const description: ScenarioDescription =
      name === 'refused'
        ? // A seat short: the scenario can't place its opening.
          { ...set.scenario, seats: set.scenario.seats.slice(0, 3) }
        : set.scenario;

    options = scenarioOptions(
      description,
      // In the refused game too, where a computer player is first to be given a turn.
      name === 'ends' ? null : PLAY_AS,
      (await ask('difficulties', null))[0]?.name ?? ''
    );

    await ask('setOptions', options);

    receivers.get('start')!(null);

    if (name === 'refused') {
      await until(
        () =>
          over !== null && sent.some(({ channel }) => channel === 'gameOver'),
        1500
      );
      // And what follows it, if anything does.
      await new Promise((resolve) => setTimeout(resolve, 1500));

      report();

      return;
    }

    if (name === 'ends') {
      await until(() => over !== null, 60000);

      report();

      return;
    }

    if (!(await endTurnsUntil(() => turns >= TURNS))) {
      process.stderr.write(
        `the game stopped at turn ${turns}: ${JSON.stringify({
          errors,
          workerErrors: sent.filter(({ channel }) => channel === 'workerError'),
          last: sent.slice(-8).map(({ channel }) => channel),
        })}\n`
      );
      process.exit(1);
    }

    lacks = [await ask('gameLacks', null), await ask('cityFounders', null)];

    const written = saved();

    writeFileSync(path!, JSON.stringify(written));

    report(written);
  })().catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  play(scenario, file ?? null);
} else {
  const failures: string[] = [];
  let checks = 0;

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

  const directory = mkdtempSync(join(tmpdir(), 'three-kingdoms-')),
    path = join(directory, 'three-kingdoms.json'),
    run = (name: string): Report =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            env: process.env,
            maxBuffer: 256 * 1024 * 1024,
            timeout: 8 * 60 * 1000,
          }
        )
          .trim()
          .split('\n')
          .pop()!
      );

  const SEATS = [
    ['Wei', 'CaoCao'],
    ['Hebei', 'YuanShao'],
    ['Shu', 'LiuBei'],
    ['Wu', 'SunQuan'],
  ];

  try {
    const played = run('play');

    expect(
      "the worker tells the page of the scenario: a set New Game doesn't offer, with its four seats, each a person may play, on the square grid",
      played.told,
      {
        offered: false,
        scenario: {
          seats: SEATS.map(([civilization, leader]) => ({
            civilization,
            leader,
            choosable: true,
          })),
          topologyId: 'square',
        },
      }
    );
    expect(
      'the page sends the level, every rule set as it starts and exactly those seats, the one chosen a person’s: no size, grid, edges or number of players',
      [played.chosen, played.options],
      [
        SET,
        {
          difficulty: 'Chieftain',
          ruleSets: [],
          seats: SEATS.map(([civilization, leader]) => ({
            kind: civilization === PLAY_AS ? 'human' : 'computer',
            civilization,
            leader,
          })),
        },
      ]
    );
    expect(
      'the person is sent a world of 40 by 30 tiles with an edge on every side',
      played.world,
      { width: 40, height: 30, wrapsX: false, wrapsY: false }
    );
    expect(
      'the four powers are seated in the scenario’s order, each with its leader, the one chosen played by the page',
      played.players.filter(({ civilization }) => civilization !== 'Barbarian'),
      SEATS.map(([civilization, leader]) => ({
        civilization,
        leader,
        client:
          civilization === PLAY_AS ? 'DataTransferClient' : 'SimpleAIClient',
      }))
    );
    expect(
      'the person has Shu’s opening: Liu Bei, Chengdu and Nanzheng, with the four Halberdiers and the Migrants they open with, none lost by ending every turn, and the Halberdiers their cities built since',
      [
        played.human?.civilization,
        played.human?.leader,
        played.human?.cities,
        [...new Set(played.human?.units)],
        (played.human?.units ?? []).filter((unit) => unit === 'Halberdier')
          .length >= 4,
      ],
      [
        'Shu',
        'LiuBei',
        ['Chengdu', 'Nanzheng'],
        ['Halberdier', 'Migrants'],
        true,
      ]
    );
    expect(
      `the game is played ${TURNS} turns, a year a turn from 200, with nothing going wrong: no error logged, by the computer players at the edges or by anything else`,
      [
        played.turns >= TURNS,
        played.year,
        // But for this test's own stand-in, which answers a neighbour's envoy with nothing in particular.
        played.errors.filter(
          (line) => !line.startsWith('warn: No choice found for ')
        ),
        played.workerErrors,
        played.over,
      ],
      [true, 200 + played.turns - 1, [], [], null]
    );
    expect(
      'the set has no add-ons of its own, so the page asks for it by its id alone, as this did',
      played.ownAddOns,
      [[], []]
    );
    expect('its save names the scenario’s set', played.set, SET);

    // What the scenario took out of Civilization isn't in its game (#2353): not listed, and not named by what is.
    const listed = Object.values(played.pedia).flat();

    expect(
      'the Civilopedia lists the advances, units, buildings and governments the scenario has, and none it took out: no Wonder, no spaceship part, and no government whose advance is gone',
      [
        played.pedia.advance,
        played.pedia.unit,
        played.pedia.improvement,
        played.pedia.government,
        played.pedia.wonder ?? [],
        played.pedia.spaceship ?? [],
      ],
      [
        [
          'Alphabet',
          'BronzeWorking',
          'CeremonialBurial',
          'CodeOfLaws',
          'Currency',
          'HorsebackRiding',
          'IronWorking',
          'MapMaking',
          'Masonry',
          'Monarchy',
          'Pottery',
          'FutureTechnology',
        ],
        ['Halberdier', 'Crossbowman', 'Lancer', 'TowerShip', 'Migrants'],
        [
          'Palace',
          'Granary',
          'Marketplace',
          'CityWalls',
          'BeaconTower',
          'AncestralShrine',
        ],
        ['Anarchy', 'Despotism', 'Monarchy'],
        [],
        [],
      ]
    );
    expect(
      'the person, who knows no Monarchy yet, can change to no other government',
      played.human?.governments,
      ['Despotism']
    );
    expect(
      'so, though the rules offer a revolution as they always do, the page is not given one that would only bring Anarchy and Despotism again: not in the first data of a new game, where its buttons are made from, nor in anything sent after',
      played.human?.revolution,
      [true, false, 0, 0, true]
    );
    expect(
      'and the worker says the game has no spaceship, Temple or Wonders, for the page to leave out what is about them, and that Migrants found its cities: there is Monarchy to change to, so a revolution is offered, and Future Technology and pollution are still in it',
      played.lacks,
      [['spaceship', 'temple', 'wonders'], ['Migrants']]
    );
    expect(
      'an advance is said to lead only to what is in the game: Currency to the Marketplace, and not to Trade or Construction',
      [
        played.leadsTo.Currency,
        Object.values(played.leadsTo)
          .flat()
          // The advance Monarchy is named apart from the government.
          .filter((name) => !listed.includes(name.replace(/Advance$/, ''))),
      ],
      [['Marketplace'], []]
    );

    const loaded = run('load');

    expect(
      'the save loads in a fresh worker whose default is civ1-enhanced, as the scenario, and plays on',
      [
        loaded.loadFailed,
        loaded.set,
        loaded.turns >= 3,
        // Nothing is said but by this test's own stand-in, which answers a neighbour's envoy with nothing in
        //  particular: no warning that the save's rule sets name rules that are not here.
        loaded.errors.filter(
          (line) => !line.startsWith('warn: No choice found for ')
        ),
        loaded.workerErrors,
      ],
      [null, SET, true, [], []]
    );
    expect(
      'with the person still Shu, in the same cities, on the same world',
      [
        loaded.human?.civilization,
        loaded.human?.leader,
        loaded.human?.cities,
        loaded.world,
      ],
      [
        'Shu',
        'LiuBei',
        ['Chengdu', 'Nanzheng'],
        { width: 40, height: 30, wrapsX: false, wrapsY: false },
      ]
    );

    const ended = run('ends');

    expect(
      'with every seat the computer’s, the game ends with the turn in 280, for the scenario’s own reason, with no error',
      [
        ended.over?.reason,
        ended.over?.year,
        ended.over?.turn,
        ended.errors,
        ended.workerErrors,
      ],
      ['scenario-ended', 280, 81, [], []]
    );
    expect(
      'the page is told of that ending, with the score and no rating: a scenario’s game is none for the Hall of Fame',
      [
        ended.gameOver?.reason,
        ended.gameOvers,
        typeof ended.gameOver?.score?.total,
        ended.gameOver?.rating,
        ended.gameOver?.famousLeader,
      ],
      ['scenario-ended', ['scenario-ended'], 'number', null, null]
    );
    expect(
      'and its score has no row for Wonders or a spaceship, which the game has none of',
      (ended.gameOver?.score?.terms ?? []).map(
        ({ term }: { term: string }) => term
      ),
      ['citizens', 'pollution', 'peace', 'future-technology']
    );
    expect(
      'and every seat is a computer player’s',
      ended.players
        .filter(({ civilization }) => civilization !== 'Barbarian')
        .map(({ client }) => client),
      SEATS.map(() => 'SimpleAIClient')
    );

    const refused = run('refused');

    expect(
      'a scenario that isn’t given every seat refuses its opening: the game is over before its first turn, for that reason',
      [refused.over?.reason, refused.turns <= 1],
      [SCENARIO_REFUSED, true]
    );
    expect(
      'the page is told so with nothing to score and nothing to keep playing, and the game stops there: nobody takes a turn, a person or a computer player, and no game is sent to draw',
      [
        refused.gameOver?.reason,
        refused.gameOver?.score,
        refused.gameOver?.rating,
        refused.gameOver?.keepPlaying,
        refused.playerTurns,
        refused.channels.filter((channel) =>
          ['gameData', 'gameDataPatch', 'turnStarted', 'turnEnded'].includes(
            channel
          )
        ),
        refused.human?.units,
        refused.human?.cities,
      ],
      [SCENARIO_REFUSED, null, null, false, 0, [], [], []]
    );
    expect(
      'and it is told once, of nothing but the refusal',
      refused.gameOvers,
      [SCENARIO_REFUSED]
    );
    expect(
      'the reason the page knows a refused scenario by is core-scenario’s own',
      SCENARIO_REFUSED,
      REFUSED_REASON
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL threeKingdoms (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS threeKingdoms (${checks} checks)\n`);
  process.exit(0);
}
