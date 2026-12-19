// What Civ1's rules send so the research estimates count research that counts twice (#174), with the civ1 set loaded as
//  a game loads it and rules-civ1's AdditionalData registered:
//
// - on Chieftain, a person's city sends `extraResearch`, the research it adds a second time (all of it, with no SETI
//   Program), and its research sends `extraResearchFor`, the advances that's toward: those another civilization
//   already discovered, among those offered while choosing, or the one being researched;
// - neither is sent for a computer player, nor above Chieftain, nor under Anarchy, when a city adds no research;
// - any city that adds no research sends `addsNoResearch` (#1680), and one whose gold isn't collected, `addsNoGold`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Chieftain, King } from '@civ-clone/civ1-difficulty/Difficulties';
import { River } from '@civ-clone/civ1-world/Terrains';
import { Anarchy, Despotism } from '@civ-clone/civ1-government/Governments';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Research } from '@civ-clone/civ1-science/Yields';
import { Scientist } from '@civ-clone/library-city/Specialists';
import { SetiProgram } from '@civ-clone/civ1-wonder/Wonders';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import World from '@civ-clone/core-world/World';
import Yield from '@civ-clone/core-yield/Yield';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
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
    process.stderr.write('FAIL extraResearch: stopped before the checks ran\n');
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
      new FillGenerator(40, 40, River),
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
    them = addPlayer();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();
  await import('@civ-clone/ui-rules-civ1');

  defaultGame.clients.register(new Client(us), new SimpleAIClient(them));

  [us, them].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  defaultGame.difficulty.set(Chieftain);

  const ours = new City(us, world.get(10, 10), 'Ours', defaultGame.rules),
    theirs = new City(them, world.get(30, 30), 'Theirs', defaultGame.rules),
    ourResearch = defaultGame.playerResearch.getByPlayer(us),
    theirResearch = defaultGame.playerResearch.getByPlayer(them),
    research = (city: City): number =>
      city
        .yields()
        .filter((cityYield: Yield) => cityYield instanceof Research)
        .reduce((total, cityYield: Yield) => total + cityYield.value(), 0),
    sent = () => [
      additional(ours, 'extraResearch'),
      additional(ourResearch, 'extraResearchFor'),
    ];

  // Its research from Scientists: a size 1 city works only its own square, whose trade goes to tax.
  const ourGrowth = defaultGame.cityGrowth.getByCity(ours);

  for (let size = 1; size < 3; size++) {
    ourGrowth.grow();
  }

  defaultGame.specialists.unregister(
    ...defaultGame.specialists.getBy('city', ours)
  );
  defaultGame.specialists.register(new Scientist(ours), new Scientist(ours));

  expect('the city has research to count', research(ours) > 0, true);

  expect(
    'before anyone else knows an advance, it counts for nothing more',
    sent(),
    [research(ours), undefined]
  );

  // Two of the advances we're offered: one they come to know, and one no one does.
  const [Known, Unknown] = ourResearch
    .offered()
    .filter((AdvanceType) => !theirResearch.completed(AdvanceType));

  theirResearch.addAdvance(Known!);

  expect(
    'while choosing, the offered advances another civilization knows',
    [ourResearch.offered().includes(Known!), sent()],
    [true, [research(ours), [Known!.name]]]
  );

  ourResearch.research(Unknown!);

  expect('researching an advance no one else knows: none', sent(), [
    research(ours),
    undefined,
  ]);

  ourResearch.research(Known!);

  expect('researching one they know: that one', sent(), [
    research(ours),
    [Known!.name],
  ]);

  // The SETI Program adds half as much again, after the doubling: not doubled itself.
  const beforeSeti = research(ours);

  defaultGame.wonders.register(new SetiProgram(ours, defaultGame.rules));

  expect(
    "the SETI Program's share isn't counted twice",
    [research(ours), additional(ours, 'extraResearch')],
    [beforeSeti + Math.floor(beforeSeti / 2), beforeSeti]
  );

  expect(
    "a computer player's: nothing",
    [
      additional(theirs, 'extraResearch'),
      additional(theirResearch, 'extraResearchFor'),
    ],
    [undefined, undefined]
  );

  // #1680: a city says when it adds no research, so the estimates leave out what its yields show.
  expect(
    'a city that adds its research says nothing',
    [additional(ours, 'addsNoResearch'), additional(theirs, 'addsNoResearch')],
    [undefined, undefined]
  );
  expect(
    'nor does one whose gold is collected',
    additional(ours, 'addsNoGold'),
    undefined
  );

  defaultGame.playerGovernments.getByPlayer(us).set(new Anarchy());

  expect(
    'under Anarchy, a city adds no research, so nothing more',
    additional(ours, 'extraResearch'),
    undefined
  );
  expect(
    "and says so, though its yields still show research; another player's city is as it was",
    [
      research(ours) > 0,
      additional(ours, 'addsNoResearch'),
      additional(theirs, 'addsNoResearch'),
    ],
    [true, true, undefined]
  );
  expect(
    'and that none of its gold is collected',
    [additional(ours, 'addsNoGold'), additional(theirs, 'addsNoGold')],
    [true, undefined]
  );

  defaultGame.playerGovernments.getByPlayer(us).set(new Despotism());
  defaultGame.difficulty.set(King);

  expect('above Chieftain: nothing', sent(), [undefined, undefined]);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL extraResearch (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS extraResearch (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL extraResearch: ${error?.stack ?? error}\n`);
  process.exit(1);
});
