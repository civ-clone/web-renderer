// What the page is sent when a person takes a city in plain Civ2 and is asked which advance to take for it (#2422): the
//  engine settles what the city goes on building once they've answered, after the capture's own patch, so the page is
//  sent it then. The page's copy is kept by its own `applyDataPatches`, from a real `DataTransferClient`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Alphabet,
  Feudalism,
  Gunpowder,
  HorsebackRiding,
} from '@civ-clone/civ2-science/Advances';
import { Babylonian, Roman } from '@civ-clone/civ2-civilization/Civilizations';
import { Horseman, Musketman, Warrior } from '@civ-clone/civ2-unit/Units';
import Advance from '@civ-clone/core-science/Advance';
import City from '@civ-clone/core-city/City';
import Civilization from '@civ-clone/core-civilization/Civilization';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ2-world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import World from '@civ-clone/core-world/World';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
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
  },
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL civ2CapturedBuild: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
    new FillGenerator(40, 60, Grassland),
    defaultGame.rules,
    defaultGame.landMasses
  ).build();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();
  await import('@civ-clone/ui-rules-civ2');

  const addPlayer = (civilization: Civilization): Player => {
      const player = new Player(defaultGame.rules),
        playerWorld = new PlayerWorld(player, world, defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(playerWorld);
      player.setCivilization(civilization);
      playerWorld.register(
        ...world.tiles().filter((tile) => playerWorld.getByTile(tile) === null)
      );

      return player;
    },
    us = addPlayer(new Roman()),
    them = addPlayer(new Babylonian()),
    handlers = new Map<string, Set<(data: any) => void>>(),
    asked: any[] = [],
    plain = (value: any) =>
      JSON.parse(JSON.stringify(value.toPlainObject?.() ?? value));
  let page: any = { hierarchy: {}, objects: {} };

  const receive = (channel: string, handler: (data: any) => void) => {
      const listening = handlers.get(channel) ?? new Set();

      handlers.set(channel, listening.add(handler));

      return () => listening.delete(handler);
    },
    // What the page sends.
    say = (channel: string, data: unknown) =>
      [...(handlers.get(channel) ?? [])].forEach((handler) => handler(data)),
    client = new DataTransferClient(us, {
      receive,
      receiveOnce: (channel: string, handler: (data: any) => void) => {
        const stop = receive(channel, (data) => {
          stop();
          handler(data);
        });

        return stop;
      },
      send: (channel: string, data: any) => {
        if (channel === 'gameData') {
          page = plain(data);
        } else if (channel === 'gameDataPatch') {
          applyDataPatches(page, plain(data), { changed: () => {} } as any);
        } else if (channel === 'chooseFromList') {
          asked.push(data);
        }
      },
    } as any),
    researchOf = (player: Player) =>
      defaultGame.playerResearch.getByPlayer(player);

  defaultGame.clients.register(client, new SimpleAIClient(them));
  researchOf(us).addAdvance(Feudalism);
  new City(us, world.get(10, 10), 'Rome', defaultGame.rules);
  new City(them, world.get(40, 10), 'Babylon', defaultGame.rules);

  const build = (name: string, x: number, Item: unknown = Musketman) => {
      const city = new City(them, world.get(x, 10), name, defaultGame.rules),
        growth = defaultGame.cityGrowth.getByCity(city),
        cityBuild = defaultGame.cityBuilds.getByCity(city);

      growth.grow();
      growth.grow();
      cityBuild.build(Item as never);

      return cityBuild;
    },
    held = (value: any) => page.objects[value?.['#ref'] ?? value?.id] ?? value,
    // What the page has the city building.
    shown = (cityBuild: ReturnType<typeof build>) =>
      held(held(held(page.objects[cityBuild.id()])?.building)?.item)?._ ?? null,
    // Takes the city from beside it, answering with `Wanted`, and gives what the engine and the page have then.
    take = async (
      cityBuild: ReturnType<typeof build>,
      Wanted: typeof Advance
    ) => {
      const city = cityBuild.city(),
        unit = new Horseman(
          null,
          us,
          world.get(city.tile().x() - 1, 10),
          defaultGame.rules
        );

      unit.moves().set(2);
      say('action', {
        name: 'ActiveUnit',
        id: unit.id(),
        unitAction: unit
          .actions(city.tile())
          .map((action) => action.sourceClass().name)
          .find((name) => /Capture/.test(name)),
        target: defaultGame.playerWorlds
          .getByPlayer(us)
          .getByTile(city.tile())!
          .id(),
      });
      await wait(100);

      const question = asked.pop();

      if (question) {
        say(
          'chooseFromList',
          question
            .choices()
            .find((choice: any) => choice.value() === Wanted)
            .id()
        );
        await wait(100);
      }

      return [
        question?.key() ?? null,
        cityBuild.building()?.item().name ?? null,
        shown(cityBuild),
        page.objects[researchOf(us).id()]?.complete?.length ===
          researchOf(us).complete().length,
      ];
    },
    // Before the advance that leaves Warriors behind.
    third = build('Third', 35, Warrior);

  [Gunpowder, Alphabet].forEach((AdvanceType) =>
    researchOf(them).addAdvance(AdvanceType)
  );

  const first = build('First', 20),
    second = build('Second', 30);

  // Something left to choose from for the second.
  researchOf(them).addAdvance(HorsebackRiding);

  defaultGame.turn.increment();
  void client.takeTurn();
  await wait(100);

  expect(
    'the page shows the defender the city goes on to, and the advance taken, once the advance is chosen',
    await take(first, Alphabet),
    ['capture-city.steal-advance', 'Pikeman', 'Pikeman', true]
  );
  expect(
    'and the item kept, when the advance chosen lets us build it',
    await take(second, Gunpowder),
    ['capture-city.steal-advance', 'Musketman', 'Musketman', true]
  );

  // All but one of theirs known: there's nothing to ask.
  researchOf(them)
    .complete()
    .map((advance) => advance.sourceClass<typeof Advance>())
    .filter(
      (AdvanceType) =>
        AdvanceType !== HorsebackRiding &&
        !researchOf(us).completed(AdvanceType)
    )
    .forEach((AdvanceType) => researchOf(us).addAdvance(AdvanceType));

  expect(
    'and the defender when only one advance can be taken, which nobody is asked about',
    await take(third, HorsebackRiding),
    [null, 'Musketman', 'Musketman', true]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL civ2CapturedBuild (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2CapturedBuild (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2CapturedBuild: ${error?.stack ?? error}\n`);
  process.exit(1);
});
