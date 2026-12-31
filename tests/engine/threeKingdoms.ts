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
//   --scenario fog <power>   <power> a person's: 20 turns, watching what the page is sent of the other powers
//   --scenario researched    Shu a person's, who is given every advance there is, then three turns
//   --scenario story <file>   Wei a person's: six turns, saved to <file>, then given Ye, and a turn more
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import Game from '@civ-clone/ui-worker-client/Game';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import i18next from 'i18next';
import yearLabel from '@civ-clone/ui-client/lib/yearLabel';
import { join } from 'path';
import { tmpdir } from 'os';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import withoutIdleRevolution from '@civ-clone/ui-worker-client/lib/revolutionChoice';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { instance as yearInstance } from '@civ-clone/core-game-year/Year';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import Effect from '@civ-clone/core-rule/Effect';
import ObjectiveCompleted from '@civ-clone/core-objective/Rules/ObjectiveCompleted';
import { goldTreasuryOf } from '@civ-clone/core-objective';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from '@civ-clone/ui-client/game/NotificationQueue';
import {
  OBJECTIVES_REPORT,
  followObjectives,
} from '@civ-clone/ui-client/game/ObjectivesFollow';
import {
  objectiveChecks,
  objectiveCities,
} from '../../packages/client/lib/objectives';
import { playerStats } from '@civ-clone/ui-client/lib/playerStats';
import { pluginReports } from '@civ-clone/ui-client/lib/pluginReports';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';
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
  // Where the page opens the map, which is on the first of the person's cities as the first `gameData` lists them
  //  (`openingTile`): its name and place, whether its tile is among those sent, and how many tiles were.
  opening: {
    city: unknown;
    at: unknown[];
    sent: boolean;
    tiles: number;
    // Each of the person's cities as it was sent, with its size.
    sizes: [unknown, unknown][];
  } | null;
  // The year the first `gameData` says it is, and the year as each turn started, in order.
  yearSent: unknown;
  // How many years a turn the first `gameData` says the game has, if it says.
  yearsPerTurnSent: unknown;
  // How many times the game ended.
  overs: number;
  years: (number | null)[];
  // What the page was sent of the other powers: their units and cities in the first `gameData`, each with its place;
  //  how many times one was sent in all; and each sent on a tile the person hadn't seen as it was sent.
  fog: { first: string[]; others: number; unseen: string[] };
  // A person with nothing left to research: how many advances they know, what the rules say they could research and
  //  are researching, what the page was last sent of their research, how many times it was sent an action to choose
  //  research after that, and whether the rules still have one for them.
  research: {
    complete: number;
    available: string[];
    researching: string | null;
    sent: { available: unknown; researching: unknown; complete: number } | null;
    asked: number;
    offered: boolean;
  } | null;
  // The storyline (core-objective): each list of objectives the person's page was sent, in order, with the turn it
  //  was sent in and how; each objective core-objective says was completed, with the turn, whose, and the gold last
  //  paid into their treasury as it said so, which is its reward; how many messages
  //  to the page name one of Wei's objectives, and how many saves do; and the turn the person was given Ye in
  //  (`story`).
  story: {
    sent: { turn: number; channel: string; objectives: any[] }[];
    rewards: { turn: number; to: string; gold: number }[];
    named: number;
    saved: number;
    given: number | null;
    // The landmarks (core-landmark) the person's page was sent, each time: how many, and how many tiles of the
    //  Yellow River.
    marks: { turn: number; count: number; yellow: number }[];
  };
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
        watch(channel, data);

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

  // What the page knows, by id, as it is sent: a tile a unit names may have come in an earlier message.
  const known = new Map<string, any>(),
    fog: Report['fog'] = { first: [], others: 0, unseen: [] },
    years: Report['years'] = [];
  const story: Report['story'] = {
    sent: [],
    rewards: [],
    named: 0,
    saved: 0,
    given: null,
    marks: [],
  };
  let overs = 0,
    personId: string | null = null,
    research: Report['research'] = null,
    researchedAt = -1;

  // Every unit and city of another power in what the page is sent, as it is sent: whether the person has seen the
  //  tile it is on, as the engine has it at that moment.
  function watch(channel: string, data: any): void {
    // Only where a person plays: a game that is watched is sent everything.
    if (
      (channel !== 'gameData' && channel !== 'gameDataPatch') ||
      !['play', 'load', 'fog', 'researched', 'story'].includes(name)
    ) {
      return;
    }

    if (channel === 'gameData' && personId === null) {
      personId =
        data?.objects?.[data?.hierarchy?.['#ref']]?.player?.['#ref'] ?? null;
    }

    const found: any[] = [],
      looked = new Set<unknown>(),
      look = (value: any): void => {
        if (value === null || typeof value !== 'object' || looked.has(value)) {
          return;
        }

        looked.add(value);

        if (typeof value.id === 'string' && typeof value._ === 'string') {
          known.set(value.id, value);
          found.push(value);
        }

        // The person's objectives, wherever their player is in what is sent, whole or as a patch of it.
        if (value.id === personId && 'objectives' in value) {
          story.sent.push({
            turn: turns,
            channel,
            objectives: JSON.parse(JSON.stringify(value.objectives)),
          });
        }

        if (value.id === personId && Array.isArray(value.landmarks)) {
          story.marks.push({
            turn: turns,
            count: value.landmarks.length,
            yellow:
              value.landmarks.find(
                ({ id }: any) => id === 'three-kingdoms-yellow-river'
              )?.tiles?.length ?? 0,
          });
        }

        Object.values(value).forEach(look);
      };

    look(data);

    const person = human(),
      world =
        person === null
          ? null
          : playerWorldRegistryInstance.getByPlayer(person);

    found.forEach((object): void => {
      const owner = object.player?.['#ref'];

      if (
        typeof owner !== 'string' ||
        owner === personId ||
        object.tile === undefined
      ) {
        return;
      }

      const tile = known.get(object.tile?.['#ref']),
        what = `${object.name ?? object._} at ${tile?.x},${tile?.y}`;

      fog.others++;

      if (channel === 'gameData' && fog.others <= 200 && years.length <= 1) {
        fog.first.push(what);
      }

      if (
        tile === undefined ||
        world === null ||
        world.get(tile.x, tile.y).constructor.name !== 'PlayerTile'
      ) {
        if (fog.unseen.length < 50) {
          fog.unseen.push(what);
        }
      }
    });
  }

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
    openingSent = (): Report['opening'] => {
      const data = sent.find(({ channel }) => channel === 'gameData')?.data,
        // The data is sent as objects by id, each naming another by `#ref`.
        whole = (value: any): any =>
          typeof value?.['#ref'] === 'string'
            ? data.objects[value['#ref']]
            : value,
        list = (value: any): any[] =>
          Object.values(whole(value) ?? {}).map(whole),
        player = whole(whole(data?.hierarchy)?.player),
        city = list(player?.cities)[0];

      if (city === undefined) {
        return null;
      }

      const tile = whole(city.tile),
        tiles = list(whole(player.world)?.tiles);

      return {
        city: city.name,
        at: [tile?.x, tile?.y],
        sent: tiles.some(({ x, y }) => x === tile?.x && y === tile?.y),
        tiles: tiles.length,
        sizes: list(player?.cities)
          .map((city): [unknown, unknown] => [
            city.name,
            whole(city.growth)?.size ?? null,
          ])
          .sort(([a], [b]) => String(a).localeCompare(String(b))),
      };
    },
    report = (written: any = null): never => {
      const person = human();

      PlayerTreasury.prototype.add = add;

      process.stdout.write(
        JSON.stringify({
          told,
          options,
          chosen,
          channels: [...new Set(sent.map(({ channel }) => channel))],
          world: worldSent(),
          opening: openingSent(),
          yearSent: (() => {
            const data = sent.find(
                ({ channel }) => channel === 'gameData'
              )?.data,
              year = data?.objects?.[data?.hierarchy?.['#ref']]?.year;

            return data?.objects?.[year?.['#ref']]?.value ?? null;
          })(),
          yearsPerTurnSent: (() => {
            const data = sent.find(
              ({ channel }) => channel === 'gameData'
            )?.data;

            return data?.objects?.[data?.hierarchy?.['#ref']]?.yearsPerTurn;
          })(),
          years,
          overs,
          fog: { ...fog, first: [...fog.first].sort() },
          story: {
            ...story,
            // But for the save itself, which holds the records of whoever has any.
            named: sent.filter(
              ({ channel, data }) =>
                channel !== 'saveGame' &&
                // The Wei River is a landmark of the map, and everyone's to find.
                (JSON.stringify(data ?? null) ?? '')
                  .split('three-kingdoms-wei-river')
                  .join('')
                  .includes('three-kingdoms-wei-')
            ).length,
            saved: sent.filter(
              ({ channel, data }) =>
                channel === 'saveGame' &&
                // The Wei River is a landmark of the map, and everyone's to find.
                (JSON.stringify(data ?? null) ?? '')
                  .split('three-kingdoms-wei-river')
                  .join('')
                  .includes('three-kingdoms-wei-')
            ).length,
          },
          research,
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

        // And again where the turn was handed over, End turn was sent and the turn is still theirs half a second on:
        //  the rules don't take it while something must be done first, as when research is completed after the
        //  hand-over and there is another advance to choose.
        const index = (channel: string): number =>
            sent.map((message) => message.channel).lastIndexOf(channel),
          refused =
            waiting === handled &&
            ++waited >= 50 &&
            index('turnStarted') > index('turnEnded');

        if (waiting === handled && !refused) {
          return false;
        }

        handled = waiting;
        waited = 0;

        unitRegistryInstance
          .getByPlayer(person)
          .forEach((unit) => unit.moves().set(0));

        try {
          const research = playerResearchRegistryInstance.getByPlayer(person);

          if (
            name !== 'researched' &&
            research.researching() === null &&
            research.available()[0]
          ) {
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

  let handled = 0,
    waited = 0;

  engine.on('turn:start', (): void => {
    watchRewards();
    turns++;
    years.push(yearNow());
  });

  engine.on('player:turn-end', (): void => {
    playerTurns++;
  });

  engine.on('game:over', (gameResult: any): void => {
    overs++;
    over = {
      reason: gameResult.reason(),
      turn: gameResult.turn(),
      year: yearNow(),
    };
  });

  // Each reward core-objective pays, by its own rule for an objective done (`ObjectiveCompleted`), which is processed
  //  once for each, straight after the reward is given: what was last added to that player's gold as it is, which is
  //  the reward where one was paid. The treasuries' `add` is put back as the game is reported.
  const add = PlayerTreasury.prototype.add,
    lastAdded = new WeakMap<object, number>();
  let watchingRewards = false;

  PlayerTreasury.prototype.add = function (
    this: PlayerTreasury,
    ...args: any[]
  ): void {
    if (typeof args[0] === 'number') {
      lastAdded.set(this, args[0]);
    }

    return (add as any).apply(this, args);
  } as any;

  // Once the game's plugins have loaded, which is before its first turn, in a new game or a loaded one.
  const watchRewards = (): void => {
    if (watchingRewards) {
      return;
    }

    watchingRewards = true;
    ruleRegistryInstance.register(
      new ObjectiveCompleted(
        new Effect((playerObjective: any, definition: any, game: any): void => {
          const player = playerObjective.player(),
            treasury = goldTreasuryOf(player, game);

          story.rewards.push({
            turn: turns,
            to: civilizationOf(player),
            gold: (treasury && lastAdded.get(treasury)) ?? 0,
          });
        })
      )
    );
  };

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
      name === 'ends'
        ? null
        : name === 'fog'
        ? path!
        : name === 'story'
        ? 'Wei'
        : PLAY_AS,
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
      // And what follows it, if anything does.
      await new Promise((resolve) => setTimeout(resolve, 1500));

      report();

      return;
    }

    if (name === 'fog') {
      await endTurnsUntil(() => turns >= 20);

      report();

      return;
    }

    if (name === 'story') {
      // Past the turn the first step is done in, with the second to do: saved there, in the middle of the story.
      //  As the person's turn starts, before their page is handed it, so that what it is told that turn is told after:
      //  not whenever a timer next looks, which depends on how the worker paces the turns.
      let reached = false;

      const theirs = new Promise<void>((resolve) =>
        engine.on('player:turn-start', (player: unknown): void => {
          if (!reached && turns >= 6 && player === human()) {
            reached = true;
            resolve();
          }
        })
      );

      void endTurnsUntil(() => reached);
      await theirs;

      const written = saved();

      writeFileSync(path!, JSON.stringify(written));

      // Ye changes hands as a city taken does, through the rules, in the person's own turn.
      const person = human()!,
        ye = cityRegistryInstance
          .entries()
          .find((city) => city.name() === 'Ye')!;

      story.given = turns;
      ye.capture(person);

      const from = turns;

      await endTurnsUntil(() => turns >= from + 1);

      report(written);

      return;
    }

    if (name === 'researched') {
      await until(() => sent.some(({ channel }) => channel === 'turnStarted'));

      const person = human()!,
        playerResearch = playerResearchRegistryInstance.getByPlayer(person);

      // Every advance of the scenario's, each as research discovers it: all but Future Technology, which there is
      //  always another of.
      const left = (): any[] =>
        playerResearch
          .available()
          .filter((advance) => advance.name !== 'FutureTechnology');

      for (let i = 0; i < 100 && left().length > 0; i++) {
        playerResearch.research(left()[0]!);
        playerResearch.add(playerResearch.cost());
        playerResearch.check();
      }

      researchedAt = sent.length;

      // What the page is sent of it once the person does anything, with the choice left to the page: End turn here,
      //  which the rules don't take while there is research to choose.
      receivers.get('action')!({ name: 'EndTurn' });
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const last = [...known.values()]
        .filter(({ _ }) => _ === 'PlayerResearch')
        .pop();

      research = {
        complete: playerResearch.complete().length,
        available: playerResearch.available().map((advance) => advance.name),
        researching: playerResearch.researching()?.name ?? null,
        sent:
          last === undefined
            ? null
            : {
                available: last.available,
                researching: last.researching,
                complete: last.complete?.length,
              },
        asked: sent
          .slice(researchedAt)
          .filter(({ channel }) =>
            ['gameData', 'gameDataPatch'].includes(channel)
          )
          .reduce(
            (count, { data }) =>
              count +
              (JSON.stringify(data).match(/"_":"ChooseResearch"/g) ?? [])
                .length,
            0
          ),
        offered: person
          .actions()
          .some((action) => action.constructor.name === 'ChooseResearch'),
      };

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

  // The page's own words for a year, to say the last years as it does (`yearLabel`).
  i18next.init({
    lng: 'en',
    ns: ['default'],
    defaultNS: 'default',
    initAsync: false,
    resources: {},
  });
  require('@civ-clone/ui-client/translations/en');
  // Each objective's own words, as the scenario's UI package brings them to the page.
  require('@civ-clone/ui-three-kingdoms/translations/en');

  const text = (key: string): string =>
    i18next.t(key, { ns: 'default', nsSeparator: false });

  // What the page makes of the objectives a person was sent, by its own follower (`followObjectives`), in the order
  //  a game's page does it: made from the first data, begun once a notice can be shown, then told of each update.
  //  Whether the Objectives report and the top bar's line are there by the end, and each notice with the turn it was
  //  said in (0 as the page begins).
  const followed = (
    { story }: Report,
    loaded: boolean
  ): {
    there: boolean[];
    notices: { turn: number; key: string; title: unknown; text: unknown }[];
  } => {
    const [first, ...rest] = story.sent,
      scope = new GameScope(),
      listeners: (() => void)[] = [],
      notices: ReturnType<typeof followed>['notices'] = [];
    let turn = 0,
      player: any = {
        id: 'Player-person',
        ...(first?.channel === 'gameData'
          ? { objectives: first.objectives }
          : {}),
      };

    try {
      const following = followObjectives(scope, {
        player: () => player,
        onUpdated: (listener) => {
          listeners.push(listener);

          return () => void listeners.splice(listeners.indexOf(listener), 1);
        },
        notify: ({ key, data }: Notification) =>
          void notices.push({
            turn,
            key,
            title: data?.title,
            text: data?.text,
          }),
        open: () => {},
        fresh: () => !loaded,
        observing: false,
      });

      following.begin();

      (first?.channel === 'gameData' ? rest : story.sent).forEach(
        (update): void => {
          turn = update.turn;
          player = { ...player, objectives: update.objectives };
          listeners.forEach((listener) => listener());
        }
      );

      following.dispose();

      return {
        there: [
          reportEntries.has(OBJECTIVES_REPORT),
          pluginReports.has(OBJECTIVES_REPORT),
          playerStats.has(OBJECTIVES_REPORT),
        ],
        notices,
      };
    } finally {
      scope.dispose();
    }
  };

  const directory = mkdtempSync(join(tmpdir(), 'three-kingdoms-')),
    path = join(directory, 'three-kingdoms.json'),
    run = (name: string, asked: string = path): Report =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, asked],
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
      'the person is sent a world of 100 by 84 tiles with an edge on every side',
      played.world,
      { width: 100, height: 84, wrapsX: false, wrapsY: false }
    );
    expect(
      'the first of the person’s cities as the page is sent them is Chengdu, their capital, where the map opens, and its tile is among those sent: which are their own country’s, not the whole map’s, the rest being unseen',
      [
        played.opening?.city,
        played.opening?.at,
        played.opening?.sent,
        (played.opening?.tiles ?? 0) > 0,
        (played.opening?.tiles ?? 0) < (100 * 84) / 4,
      ],
      ['Chengdu', [24, 45], true, true, true]
    );
    expect(
      'each of those cities opens at size 3, and the capital at 4',
      played.opening?.sizes,
      [
        ['Baidi', 3],
        ['Chengdu', 4],
        ['Jiangzhou', 3],
        ['Langzhong', 3],
        ['Nanzheng', 3],
      ]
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
      'the person has Shu’s opening: Liu Bei and their five cities, Chengdu the capital, with the seven Halberdiers and the Migrants they open with, none lost by ending every turn, and the Halberdiers their cities built since',
      [
        played.human?.civilization,
        played.human?.leader,
        played.human?.cities,
        [...new Set(played.human?.units)],
        (played.human?.units ?? []).filter((unit) => unit === 'Halberdier')
          .length >= 7,
      ],
      [
        'Shu',
        'LiuBei',
        ['Baidi', 'Chengdu', 'Jiangzhou', 'Langzhong', 'Nanzheng'],
        ['Halberdier', 'Migrants'],
        true,
      ]
    );
    expect(
      `the game is played ${TURNS} turns, two to the year from 200, with nothing going wrong: no error logged, by the computer players at the edges or by anything else`,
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
      [true, 200 + (played.turns - 1) / 2, [], [], null]
    );
    expect(
      'the page is told with the game’s first data that a turn is half a year, read from the game’s own calendar, and so says the first turns as Early 200 CE, Late 200 CE and Early 201 CE',
      [
        played.yearsPerTurnSent,
        played.yearSent,
        played.years
          .slice(0, 3)
          .map((year) => yearLabel(year!, played.yearsPerTurnSent as number)),
      ],
      [0.5, 200, ['Early 200 CE', 'Late 200 CE', 'Early 201 CE']]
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
        ['Baidi', 'Chengdu', 'Jiangzhou', 'Langzhong', 'Nanzheng'],
        { width: 100, height: 84, wrapsX: false, wrapsY: false },
      ]
    );

    // Each power's seat in turn: what it is sent of the others.
    const seen = Object.fromEntries(
      SEATS.map(([civilization]) => [civilization, run('fog', civilization!)])
    );

    expect(
      'no seat is ever sent a unit or a city of another power on a tile it hasn’t seen, in its first data or in the twenty turns after, with nothing going wrong',
      Object.entries(seen).map(([civilization, { fog, errors, turns }]) => [
        civilization,
        fog.unseen,
        turns >= 20,
        errors.filter((line) => !line.startsWith('warn: No choice found for ')),
      ]),
      SEATS.map(([civilization]) => [civilization, [], true, []])
    );
    expect(
      'as the game opens Wei is sent Ye and Hebei is sent Chenliu, with who stands in them, which each has seen from its own country, and Shu and Wu are sent nobody else’s',
      Object.entries(seen).map(([civilization, { fog }]) => [
        civilization,
        fog.first.filter((what) => !what.startsWith('Halberdier ')).length > 0
          ? fog.first
              .filter((what) => /^(Ye|Chenliu) at /.test(what))
              .map((what) => what.split(' ')[0])
          : [],
      ]),
      [
        ['Wei', ['Ye']],
        ['Hebei', ['Chenliu']],
        ['Shu', []],
        ['Wu', []],
      ]
    );
    expect(
      'and Wei and Hebei, who are sent others’ units, show that the watch counts them',
      [seen.Wei!.fog.others > 0, seen.Hebei!.fog.others > 0],
      [true, true]
    );

    // The storyline (core-objective, through the plugin's own definitions): what a person is sent of it, and what the
    //  page's own follower makes of that, with the words the scenario's UI package brings.
    const WEI = 'three-kingdoms-wei',
      STEPS = [
        'hold-the-river',
        'take-ye',
        'take-nanpi',
        'unite-the-north',
        'march-south',
      ].map((step) => `${WEI}-${step}`),
      statuses = (list: any[] | undefined): unknown[] =>
        (list ?? []).map(({ id, status, completedTurn }) => [
          id,
          status,
          completedTurn,
        ]),
      standing = (
        ...done: (number | null)[]
      ): [string, string, number | null][] =>
        STEPS.map((id, index) => [
          id,
          index < done.length
            ? 'complete'
            : index === done.length
            ? 'active'
            : 'locked',
          done[index] ?? null,
        ]),
      // A notice as the follower makes it: a step done, with its own words and its reward, or a step to do.
      done = (turn: number, step: number, gold: number) => ({
        turn,
        key: 'Objective.completed',
        title: text(`Objectives.${STEPS[step]}.title`),
        text: `${text(`Objectives.${STEPS[step]}.completed`)}\n\n${text(
          'ObjectivesReport.reward'
        ).replace('{{gold, number}}', String(gold))}`,
      }),
      toDo = (turn: number, step: number) => ({
        turn,
        key: 'Objective.active',
        title: text(`Objectives.${STEPS[step]}.title`),
        text: text(`Objectives.${STEPS[step]}.story`),
      }),
      quiet = ({ errors, workerErrors }: Report): unknown[] => [
        errors.filter((line) => !line.startsWith('warn: No choice found for ')),
        workerErrors,
      ],
      asWei = seen.Wei!,
      weiFirst = asWei.story.sent[0],
      weiFollowed = followed(asWei, false);

    expect(
      'the plugin’s words are there for every step: a title, a story and what is said once it is done, each its own',
      [
        STEPS.every((id) =>
          ['title', 'story', 'completed'].every((part) => {
            const key = `Objectives.${id}.${part}`;

            return text(key) !== key && text(key).length > 3;
          })
        ),
        text(`Objectives.${STEPS[1]}.title`),
      ],
      [true, 'Take Ye']
    );
    expect(
      'a person as Wei is sent the landmarks of their own country with the game’s first data, 14 of the map’s 45 and the 29 tiles of the Yellow River they can see, and never fewer after',
      [
        asWei.story.marks[0],
        asWei.story.marks.every(
          ({ count, yellow }, at, all) =>
            at === 0 ||
            (count >= all[at - 1].count && yellow >= all[at - 1].yellow)
        ),
      ],
      [{ turn: 1, count: 14, yellow: 29 }, true]
    );
    expect(
      'a person as Wei is sent five objectives with the game’s first data: the first to do, the rest locked',
      [weiFirst?.channel, weiFirst?.turn, statuses(weiFirst?.objectives)],
      ['gameData', 1, standing()]
    );
    expect(
      'each as core-objective’s `PlayerObjectiveData` says, which is what the page’s own type says: these keys, of these kinds',
      (weiFirst?.objectives ?? []).map((objective: any) =>
        Object.entries(objective)
          .map(
            ([key, value]) =>
              `${key}:${
                value === null
                  ? 'null'
                  : Array.isArray(value)
                  ? 'array'
                  : typeof value
              }`
          )
          .join(' ')
      ),
      STEPS.map(
        () =>
          `id:string group:string status:string condition:object progress:object parts:array requires:array reward:object endsGame:null completedTurn:null failedTurn:null`
      )
    );
    expect(
      'the first asks for three cities kept until 202, each named by its id and sent with what it is called, and gives 50 gold, and the second is locked behind it with nothing counted yet',
      [
        weiFirst?.objectives[0]?.condition?.type,
        (weiFirst?.objectives[0]?.condition?.conditions ?? []).map(
          ({ type, city, name, year }: any) => [type, typeof city, name ?? year]
        ),
        weiFirst === undefined ? [] : objectiveCities(weiFirst.objectives[0]),
        weiFirst === undefined
          ? []
          : weiFirst.objectives.map(
              (objective) => objectiveCities(objective).length
            ),
        weiFirst?.objectives[0]?.progress,
        weiFirst === undefined
          ? []
          : weiFirst.objectives.map((objective) => objectiveChecks(objective)),
        weiFirst?.objectives[0]?.reward,
        weiFirst?.objectives[1]?.requires,
        weiFirst?.objectives[1]?.progress,
        weiFirst?.objectives[1]?.reward,
      ],
      [
        'all-of',
        [
          ['city-held', 'string', 'Xuchang'],
          ['city-held', 'string', 'Luoyang'],
          ['city-held', 'string', 'Chenliu'],
          ['year-reached', 'undefined', 202],
        ],
        ['Xuchang', 'Luoyang', 'Chenliu'],
        // Ye; Nanpi; the five cities Hebei opens with; the five Wu does.
        [3, 1, 1, 5, 5],
        { current: 3, target: 4 },
        // Each part on its own, for the one to do: a locked one is sent no parts.
        [
          [
            { text: '3/3 cities', done: true },
            { text: 'Hold until 202 CE', done: false },
          ],
          [],
          [],
          [],
          [],
        ],
        { gold: 50 },
        [STEPS[0]],
        { current: 0, target: 0 },
        { gold: 75 },
      ]
    );
    expect(
      'nothing changes until turn 5, which is in 202: there the first is complete and the second, to take Ye, is to do, and so it stays for the twenty turns',
      [
        asWei.years[4],
        [
          ...new Set(
            asWei.story.sent.map(
              ({ turn, objectives }) =>
                `${turn < 5 ? 'before' : 'from 5'} ${JSON.stringify(
                  statuses(objectives)
                )}`
            )
          ),
        ],
      ],
      [
        202,
        [
          `before ${JSON.stringify(standing())}`,
          `from 5 ${JSON.stringify(standing(5))}`,
        ],
      ]
    );
    expect(
      'the 50 gold is paid once, on that turn, and nothing else is in the twenty',
      asWei.story.rewards,
      [{ turn: 5, to: 'Wei', gold: 50 }]
    );
    expect(
      'the page’s follower, given what was sent, has the Objectives report and the top bar’s line, says the first step as the game begins, and on turn 5 says exactly one step done, with its reward, and one to do, in the plugin’s own words: nothing more in twenty turns',
      [weiFollowed.there, weiFollowed.notices],
      [
        [true, true, true],
        [toDo(0, 0), done(5, 0, 50), toDo(5, 1)],
      ]
    );
    expect(
      'and those words are the plugin’s: Cao Cao’s line held, and Ye to take',
      [
        String(weiFollowed.notices[1]?.text).startsWith('The line held.'),
        String(weiFollowed.notices[1]?.text).endsWith('Reward: 50 gold.'),
        weiFollowed.notices[2]?.title,
        String(weiFollowed.notices[2]?.text).endsWith('Take Ye.'),
      ],
      [true, true, 'Take Ye', true]
    );

    // Shu has a storyline of its own, and Wei's is for a person playing Wei: the computer, playing Wei, is set none.
    const SHU_FIRST = 'three-kingdoms-shu-settle-the-west',
      // Each of the other three powers' steps, in order: the first to do and the rest locked.
      opens = (power: string, ...steps: string[]): [string, string, null][] =>
        steps.map((step, index) => [
          `three-kingdoms-${power}-${step}`,
          index === 0 ? 'active' : 'locked',
          null,
        ]),
      shuStands = opens(
        'shu',
        'settle-the-west',
        'hold-hanzhong',
        'raise-the-crossbows',
        'take-wancheng',
        'take-luoyang'
      ),
      hebeiStands = opens(
        'hebei',
        'take-chenliu',
        'take-xuchang',
        'take-luoyang',
        'win-the-central-plains',
        'take-jianye'
      ),
      wuStands = opens(
        'wu',
        'settle-the-south',
        'hold-the-yangtze',
        'build-the-fleet',
        'take-baidi',
        'take-xiapi'
      ),
      shuFirst = played.story.sent[0],
      shuFollowed = followed(played, false);

    expect(
      'a person as Shu is sent Shu’s own five objectives with the game’s first data, the first asking for seven cities with their five counted, and so they stay for the twenty-two turns, as they found none',
      [
        shuFirst?.channel,
        [
          ...new Set(
            played.story.sent.map(({ objectives }) =>
              JSON.stringify(statuses(objectives))
            )
          ),
        ],
        shuFirst?.objectives[0]?.condition,
        [
          ...new Set(
            played.story.sent.map(({ objectives }) =>
              JSON.stringify(objectives[0]?.progress)
            )
          ),
        ],
        shuFirst?.objectives[0]?.reward,
      ],
      [
        'gameData',
        [JSON.stringify(shuStands)],
        { type: 'cities-owned', count: 7 },
        [JSON.stringify({ current: 5, target: 7 })],
        { gold: 40 },
      ]
    );
    expect(
      'nothing they are sent names one of Wei’s, and with the computer playing Wei nobody has any of them: nothing at all is paid for, and the save holds none of Wei’s',
      [played.story.named, played.story.rewards, played.story.saved],
      [0, [], 0]
    );
    expect(
      'their page has the Objectives report and the line in the top bar, and says the first step once, in the plugin’s own words',
      [shuFollowed.there, shuFollowed.notices],
      [
        [true, true, true],
        [
          {
            turn: 0,
            key: 'Objective.active',
            title: 'Settle the west',
            text: text(`Objectives.${SHU_FIRST}.story`),
          },
        ],
      ]
    );
    expect(
      'and after their save is loaded they have them still, and are told nothing again',
      [
        statuses(loaded.story.sent[0]?.objectives),
        loaded.story.named,
        followed(loaded, true),
      ],
      [shuStands, 0, { there: [true, true, true], notices: [] }]
    );
    expect(
      'a person as Hebei and a person as Wu are each sent their own five with the game’s first data, and every step of the three has its words',
      [
        statuses(seen.Hebei!.story.sent[0]?.objectives),
        statuses(seen.Wu!.story.sent[0]?.objectives),
        [...shuStands, ...hebeiStands, ...wuStands]
          .flatMap(([id]) =>
            ['title', 'story', 'completed'].map(
              (part) => `Objectives.${id}.${part}`
            )
          )
          .filter((key) => text(key) === key || text(key).length <= 3),
      ],
      [hebeiStands, wuStands, []]
    );

    // Wei again, saved in the middle of the story, and then given Ye through the rules, as a city taken is.
    const storyFile = join(directory, 'story.json'),
      story = run('story', storyFile),
      storyFollowed = followed(story, false),
      last = story.story.sent[story.story.sent.length - 1];

    expect(
      'given Ye on turn 6, Wei’s second step is complete on that same turn and not the next, the third, to take Nanpi, is to do, and 75 gold is paid once, after the 50, with nothing going wrong',
      [
        story.story.given,
        story.human?.cities.includes('Ye'),
        statuses(last?.objectives),
        story.story.rewards,
        quiet(story),
      ],
      [
        6,
        true,
        standing(5, 6),
        [
          { turn: 5, to: 'Wei', gold: 50 },
          { turn: 6, to: 'Wei', gold: 75 },
        ],
        [[], []],
      ]
    );
    expect(
      'and the page says each once: the first step as the game begins, on turn 5 the first done and Ye to take, on turn 6 Ye taken and Nanpi to take',
      storyFollowed.notices,
      [toDo(0, 0), done(5, 0, 50), toDo(5, 1), done(6, 1, 75), toDo(6, 2)]
    );

    const storyLoaded = run('load', storyFile),
      storyLoadedFirst = storyLoaded.story.sent[0];

    expect(
      'the save made on turn 6, before Ye, loads with the story as it stood, sent with the first data: the first step done on turn 5 and Ye to take, and so it stays as the game is played on, with nothing paid again and nothing going wrong',
      [
        storyLoaded.loadFailed,
        storyLoadedFirst?.channel,
        [
          ...new Set(
            storyLoaded.story.sent.map(({ objectives }) =>
              JSON.stringify(statuses(objectives))
            )
          ),
        ],
        storyLoaded.turns >= 3,
        storyLoaded.story.rewards,
        quiet(storyLoaded),
      ],
      [null, 'gameData', [JSON.stringify(standing(5))], true, [], [[], []]]
    );
    expect(
      'and the page of a loaded game has the report and the line, and says nothing of what was said before the save',
      followed(storyLoaded, true),
      { there: [true, true, true], notices: [] }
    );

    const researched = run('researched');

    expect(
      'a person who knows all eleven advances is offered Future Technology, as there is always another of: nothing is thrown, and the page is sent it as the one thing to research, with nothing being researched and an action to choose it, the turn not ending until it is',
      [
        researched.research?.complete,
        researched.research?.available,
        researched.research?.researching,
        (researched.research?.sent?.available as any[])?.map(({ _ }) => _),
        researched.research?.sent?.researching,
        researched.research?.sent?.complete,
        (researched.research?.asked ?? 0) > 0,
        researched.research?.offered,
        researched.turns,
        researched.errors,
        researched.workerErrors,
      ],
      [
        11,
        ['FutureTechnology'],
        null,
        ['FutureTechnology'],
        null,
        11,
        true,
        true,
        1,
        [],
        [],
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
      ['scenario-ended', 280, 161, [], []]
    );
    expect(
      'the game ends once, as turn 161 starts, and the page is told once, with half a year to the turn: the turn before it, 160, is in 279.5, which the page then says as Late 279 CE, and the last in 280, Early 280 CE',
      [
        ended.overs,
        ended.gameOvers.length,
        ended.years.length,
        ended.years[159],
        yearLabel(ended.years[159]!, ended.gameOver?.yearsPerTurn),
        ended.years[160],
        yearLabel(ended.gameOver?.year, ended.gameOver?.yearsPerTurn),
        ended.gameOver?.yearsPerTurn,
      ],
      [1, 1, 161, 279.5, 'Late 279 CE', 280, 'Early 280 CE', 0.5]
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
