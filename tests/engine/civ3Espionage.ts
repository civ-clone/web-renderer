// What diplomats and spies can be sent to do in Civilization III (#2548), as its window is told and as it asks for it: what
//  is offered, that the page's word is taken for nothing, and who is told of how it went.

import './lib/seed';
import '@civ-clone/ui-worker-client/Client/registerAdditionalData';
import '@civ-clone/ui-worker-client/Game';
import { Grassland } from '@civ-clone/civ3/world/Terrains';
import {
  agentNotSentNotice,
  agentNotice,
  agentsTold,
} from '@civ-clone/ui-rules-civ3/espionage';
import City from '@civ-clone/core-city/City';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import { Contact } from '@civ-clone/civ3/diplomacy/Interactions';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/civ3/city/Yields';
import PlantedSpy from '@civ-clone/civ3/espionage/Records/PlantedSpy';
import { Palace } from '@civ-clone/civ3/city-improvement/CityImprovements';
import Player from '@civ-clone/core-player/Player';
import handleAction from '@civ-clone/ui-worker-client/Client/handleAction';
import World from '@civ-clone/core-world/World';
import { Writing } from '@civ-clone/civ3/science/Advances';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import { civ3Rules } from '@civ-clone/ui-rules-civ3';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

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
    process.stderr.write('FAIL civ3Espionage: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const size = 40;

class Map extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, () => new Grassland())
    );
  }
}

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  const { rules } = defaultGame;

  // Two players are put on this world by hand, below, so it seats nobody and starts no game as it's built.
  rules.unregister(
    rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new Map(size, size, Grassland),
      rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world),
    found = (player: Player, x: number, y: number): City => {
      const city = new City(player, world.get(x, y), `${x}-${y}`, rules);

      if (!defaultGame.cities.entries().includes(city)) {
        defaultGame.cities.register(city);
      }

      if (!defaultGame.cityGrowth.filter((g) => g.city() === city).length) {
        defaultGame.cityGrowth.register(new CityGrowth(city, rules));
      }

      if (!defaultGame.cityBuilds.filter((b) => b.city() === city).length) {
        defaultGame.cityBuilds.register(
          new CityBuild(city, defaultGame.availableCityBuildItems, rules)
        );
      }

      defaultGame.cityImprovements.register(new Palace(city, rules));

      return city;
    };

  found(us, 10, 10);

  const capital = found(them, 20, 10),
    treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold),
    opened: unknown[] = [],
    refused: unknown[] = [],
    tell = (viewer: Player, outcome: object, from = us, to = them) => {
      const notice = agentNotice(
        { view: { owns: (player: Player) => player === viewer } } as never,
        from,
        to,
        { city: capital, caught: false, succeeded: true, ...outcome } as never
      );

      return notice === null ? null : notice.key();
    },
    sent: string[] = [],
    send = async (order: object): Promise<void> => {
      // As the page's order comes, through what finds which action it is.
      await handleAction(
        {
          player: () => us,
          actions: { unitWithActions: 'the unit in hand' },
          patches: {
            playerState: () => 'before',
            playerStateChanged: (before: string) => sent.push(before),
            unit: (unit: string) => sent.push(unit),
          },
        } as never,
        {
          name: 'SendAgent',
          id: them.id(),
          caution: 'immediately',
          city: capital.id(),
          gold: 1000,
          ...order,
        }
      );
    },
    told = () => agentsTold(us, true);

  treasury.set(1000);
  defaultGame.engine.on('city:investigated', (city: City, player: Player) =>
    opened.push([city.id(), player.id()])
  );
  defaultGame.engine.on('player:agent-not-sent', (by: Player, to: Player) =>
    refused.push([by.id(), to.id()])
  );

  expect('nobody met', told(), { gold: 1000, isOnTurn: true, rivals: [] });

  defaultGame.interactions.register(new Contact(us, them, rules));
  defaultGame.playerResearch.getByPlayer(us).addAdvance(Writing);

  const [rival] = told().rivals,
    [embassy] = rival.missions;

  expect(
    'an embassy to open',
    [
      told().rivals.length,
      rival.id,
      rival.agent,
      rival.isWatching,
      rival.missions.map(({ name }) => name),
      embassy.city,
      embassy.options.map(({ caution, chance }) => [caution, chance]),
    ],
    [
      1,
      them.id(),
      null,
      false,
      ['embassy'],
      // A capital they haven't seen isn't named.
      null,
      [['immediately', 100]],
    ]
  );

  // Nothing the page makes up is done.
  for (const order of [
    { mission: 'embassy', caution: 'nonsense' },
    { mission: 'investigate' },
    { mission: 'nonsense' },
    // For less than it costs, or without saying.
    { mission: 'embassy', gold: embassy.options[0].gold - 1 },
    { mission: 'embassy', gold: undefined },
    {},
  ]) {
    await send(order);
  }

  expect(
    'nothing made up',
    [treasury.value(), told().rivals[0].agent],
    [1000, null]
  );
  expect(
    'whoever asked is told each time',
    [
      refused.splice(0),
      agentNotSentNotice(
        { view: { owns: (player: Player) => player === us } } as never,
        us,
        them
      )?.key(),
      agentNotSentNotice(
        { view: { owns: (player: Player) => player === them } } as never,
        us,
        them
      ),
    ],
    [
      Array.from({ length: 6 }, () => [us.id(), them.id()]),
      'Civ3.agent.ours.not-sent',
      null,
    ]
  );

  sent.length = 0;
  await send({ mission: 'embassy', city: null, gold: embassy.options[0].gold });
  expect(
    'an embassy opened, for what it was said to cost',
    [treasury.value(), told().rivals[0].agent, sent],
    [1000 - embassy.options[0].gold, 'diplomat', ['before']]
  );

  const investigate = told().rivals[0].missions.find(
    ({ name }) => name === 'investigate'
  )!;

  expect(
    'a city to pick',
    [investigate.city?.id, opened, refused],
    [capital.id(), [], []]
  );
  await send({ mission: 'investigate' });
  expect('the city opens', opened, [[capital.id(), us.id()]]);

  // A spy's, as nobody is caught: what the unit in hand can bombard is told again with the plans.
  defaultGame.interactions.register(
    new PlantedSpy(us, them, rules, defaultGame.turn)
  );
  treasury.set(1000);
  sent.length = 0;

  const dice = defaultGame as unknown as { rng: () => number },
    { rng } = dice;

  dice.rng = () => 0;
  await send({ mission: 'steal-plans' });
  dice.rng = rng;
  expect('plans stolen tell the unit in hand again', sent, [
    'before',
    'the unit in hand',
  ]);

  // What it's told in: the city names are the page's to say.
  expect(
    'it all goes as plain data',
    JSON.parse(JSON.stringify(told())),
    told()
  );

  expect(
    'how it went, to whoever sent them',
    [
      { mission: 'embassy' },
      { mission: 'investigate' },
      { mission: 'steal-map', succeeded: false },
      { mission: 'steal-map', succeeded: false, caught: true },
      { mission: 'plant-spy', succeeded: false, caught: true },
      { mission: 'propaganda', succeeded: false },
      { mission: 'propaganda' },
      { mission: 'expose-spy', succeeded: false },
    ].map((outcome) => tell(us, outcome)),
    [
      'Civ3.agent.ours.embassy',
      null,
      'Civ3.agent.ours.failed',
      'Civ3.agent.ours.caught',
      'Civ3.agent.ours.plant-spy-caught',
      'Civ3.agent.ours.propaganda-failed',
      null,
      'Civ3.agent.ours.expose-spy-failed',
    ]
  );
  expect(
    'the city only where it was picked',
    ['steal-map', 'sabotage'].map(
      (mission) =>
        'city' in
        (agentNotice(
          { view: { owns: (player: Player) => player === us } } as never,
          us,
          them,
          { city: capital, caught: false, succeeded: true, mission } as never
        )!.data() as object)
    ),
    [false, true]
  );
  // Nobody is told of an agent they didn't catch.
  expect(
    'how it went, to the other side',
    [
      { mission: 'embassy' },
      { mission: 'investigate' },
      { mission: 'steal-map' },
      { mission: 'steal-map', succeeded: false },
      { mission: 'sabotage' },
      { mission: 'plant-spy' },
      { mission: 'steal-map', succeeded: false, caught: true },
      { mission: 'expose-spy' },
      { mission: 'expose-spy', succeeded: false },
    ].map((outcome) => tell(them, outcome)),
    [
      'Civ3.agent.theirs.embassy',
      null,
      null,
      null,
      null,
      null,
      'Civ3.agent.theirs.caught',
      'Civ3.agent.theirs.expose-spy',
      null,
    ]
  );
  expect(
    'nobody else is told',
    tell(null as never, { mission: 'steal-map', caught: true }),
    null
  );

  // A save keeps them.
  expect(
    'saved',
    ['PlantedSpy', 'SpiesWatchedFor'].map((name) =>
      civ3Rules.saveableClasses!.some((Class) => Class.name === name)
    ),
    [true, true]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Espionage (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Espionage (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ3Espionage: ${error?.stack ?? error}\n`);
  process.exit(1);
});
