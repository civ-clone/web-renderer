// A city on Auto chooses its own improvements (#194).
//
// Drives a seeded game with a human `DataTransferClient` over a stub transport. A `SimpleAIClient` for the same player
// plays the first turn, so the human has a city, and the player is given the advances for a Temple and a Granary. Then
// the test sends the actions the production picker sends and checks what the city builds, and that the UI is told the
// city is on Auto. And the production lock (#1815), which the city screen's lock sends.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import { CeremonialBurial, Pottery } from '@civ-clone/civ1-science/Advances';
import BuildItem from '@civ-clone/core-city-build/BuildItem';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import City from '@civ-clone/core-city/City';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import { workerRules } from '@civ-clone/ui-worker-client/workerRules';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Unit from '@civ-clone/core-unit/Unit';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { actionHandled, sendAction } from './lib/sendAction';

let started = false,
  humanPlayer: Player | null = null,
  helper: SimpleAIClient | null = null,
  actionHandler: ((action: any) => void) | null = null,
  pendingChoice: ((value: any) => void) | null = null,
  patches: any[] = [];

const checks: string[] = [];

const notices: [string, string | null, string][] = [];

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL autoProduction: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const pass = (check: string): void => {
  checks.push(check);
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const transport = {
  receive: (channel: string, handler: (...args: any[]) => void) => {
    if (channel === 'action') {
      actionHandler = handler;
    }

    return () => false;
  },
  receiveOnce: (channel: string, handler: (value: any) => void) => {
    if (channel === 'chooseFromList') {
      pendingChoice = handler;
    }

    return () => {
      pendingChoice = null;
    };
  },
  send: (channel: string, data: any): void => {
    if (channel === 'actionHandled') {
      actionHandled(data);

      return;
    }

    if (channel === 'chooseFromList') {
      const meta = data as ChoiceMeta<any>,
        respond = pendingChoice;

      // `receiveOnce` is registered after the send, so answer on the next tick.
      setTimeout(() =>
        helper!
          .chooseFromList(meta)
          .then((value) => {
            const [choice] = meta
              .choices()
              .filter((choice) => choice.value() === value);

            (pendingChoice ?? respond)!(choice?.id());
          })
          .catch((error) => fail('the helper could not choose', error))
      );

      return;
    }

    if (channel === 'gameNotification') {
      const { hierarchy, objects } = JSON.parse(JSON.stringify(data)),
        { key, data: told } = objects[hierarchy['#ref']];

      if (key.startsWith('City.build-refused.')) {
        notices.push([key, told.item._, objects[told.city['#ref']]?.name]);
      }
    }

    if (channel === 'gameDataPatch') {
      patches.push(JSON.parse(JSON.stringify(data)));
    }

    if (channel === 'turnStarted' && !started) {
      started = true;

      setTimeout(() => run().catch((error) => fail('the test threw', error)));
    }
  },
};

// Every `CityBuild` the patches since the last action sent, by id.
const sentCityBuilds = (): Map<string, any> => {
  const found = new Map<string, any>(),
    visit = (value: any): void => {
      if (Array.isArray(value)) {
        value.forEach(visit);

        return;
      }

      if (value === null || typeof value !== 'object') {
        return;
      }

      if (value._ === 'CityBuild' && typeof value.id === 'string') {
        found.set(value.id, value);
      }

      Object.values(value).forEach(visit);
    };

  visit(patches);

  return found;
};

// What the player was told of an item their city wouldn't take (#2025), since the last was looked at: once, and of what.
const expectNotice = (key: string, item: string | null): void => {
  const told = notices.splice(0);

  // Of the human's city, whatever the seeded draw named it.
  const [city] = cityRegistryInstance.getByPlayer(humanPlayer!);

  if (JSON.stringify(told) !== JSON.stringify([[key, item, city?.name()]])) {
    fail(`expected to be told ${key} of ${item}, not ${JSON.stringify(told)}`);
  }
};

// Sends what the production picker sends, as `CityBuild` while the city builds nothing, `ChangeProduction` otherwise.
const send = async (cityBuild: CityBuild, payload: object): Promise<void> => {
  patches = [];

  await sendAction(actionHandler!, {
    name: cityBuild.building() === null ? 'CityBuild' : 'ChangeProduction',
    id: cityBuild.id(),
    ...payload,
  });
};

const isUnit = (buildItem: BuildItem | null): boolean =>
  buildItem !== null &&
  Object.prototype.isPrototypeOf.call(Unit, buildItem.item());

const finish = (cityBuild: CityBuild): void => {
  cityBuild.progress().set(cityBuild.cost().value());
  cityBuild.check();
};

const run = async (): Promise<void> => {
  await wait(20);
  await helper!.takeTurn();
  await wait(50);

  const [city]: City[] = cityRegistryInstance.getByPlayer(humanPlayer!);

  if (!city) {
    fail('the human player has no city after the first turn');
  }

  const cityBuild = cityBuildRegistryInstance.getByCity(city);

  // At the start a player knows nothing that unlocks an improvement Auto would build, so the city would be left for
  //  its player. A Temple and a Granary give it something.
  [CeremonialBurial, Pottery].forEach((Advance) =>
    playerResearchRegistryInstance.getByPlayer(humanPlayer!).addAdvance(Advance)
  );

  if (cityBuild.auto()) {
    fail('a new city is on Auto');
  }

  // Off Auto, a finished build leaves the city for its player.
  if (cityBuild.building() === null) {
    cityBuild.build(cityBuild.available()[0].item());
  }

  finish(cityBuild);

  if (cityBuild.building() !== null) {
    fail('a city not on Auto chose its next build by itself');
  }

  pass('off Auto, a finished build leaves the city for its player');

  // Auto, with nothing being built: it starts an improvement straight away and the UI hears of it.
  await send(cityBuild, { auto: true });

  const started = cityBuild.building();

  if (!cityBuild.auto()) {
    fail('the Auto action did not put the city on Auto');
  }

  if (started === null || isUnit(started)) {
    fail(
      `a city put on Auto with nothing to build started ${
        started?.item().name ?? 'nothing'
      }, not an improvement`
    );
  }

  if (sentCityBuilds().get(cityBuild.id())?.auto !== true) {
    fail(
      "the patch after the Auto action did not tell the UI the city's on Auto"
    );
  }

  pass(`Auto started ${started!.item().name} and the UI was told`);

  // Finishing it, the city goes straight on to its next improvement.
  finish(cityBuild);

  const next = cityBuild.building();

  if (next === null || isUnit(next)) {
    fail(
      `a city on Auto followed a finished build with ${
        next?.item().name ?? 'nothing'
      }, not an improvement`
    );
  }

  pass(`a finished build was followed by ${next!.item().name}`);

  // Stopping Auto keeps the build.
  await send(cityBuild, { auto: false });

  if (cityBuild.auto() || cityBuild.building() !== next) {
    fail('stopping Auto did not leave the build as it was');
  }

  if (sentCityBuilds().get(cityBuild.id())?.auto !== false) {
    fail('the patch after stopping Auto did not tell the UI');
  }

  pass('stopping Auto kept the build');

  // Choosing a build by hand takes the city off Auto.
  await send(cityBuild, { auto: true });

  const chosen = cityBuild
    .available()
    .find((buildItem) => buildItem.item() !== next!.item())!;

  await send(cityBuild, { chosen: chosen.item().name });

  if (cityBuild.auto() || cityBuild.building()?.item() !== chosen.item()) {
    fail(
      'choosing a build by hand did not start it and take the city off Auto'
    );
  }

  pass('choosing by hand took the city off Auto');

  // It's saved: `_auto` is one of the fields a save holds.
  cityBuild.setAuto(true);

  if (!cityBuild.stateKeys().includes('_auto')) {
    fail("a city's Auto isn't among the fields a save holds");
  }

  pass('Auto is saved');

  // The queue (#774): what the build list's Add to queue and the city screen's rows send.
  cityBuild.setAuto(false);

  const [first, second] = cityBuild
      .available()
      .filter((buildItem) => buildItem.item() !== chosen.item()),
    queuedNames = (): string[] => cityBuild.queued().map((Item) => Item.name),
    // The patches send objects once, and refer to them by id elsewhere.
    sentById = (): Map<string, any> => {
      const found = new Map<string, any>(),
        visit = (value: any): void => {
          if (value === null || typeof value !== 'object') {
            return;
          }

          if (!Array.isArray(value) && typeof value.id === 'string') {
            found.set(value.id, value);
          }

          Object.values(value).forEach(visit);
        };

      visit(patches);

      return found;
    },
    sentQueue = (): string[] | undefined => {
      const byId = sentById(),
        resolve = (value: any): any =>
          value && typeof value === 'object' && '#ref' in value
            ? byId.get(value['#ref'])
            : value;

      return sentCityBuilds()
        .get(cityBuild.id())
        ?.queue?.map((buildItem: any) => resolve(resolve(buildItem)?.item)?._);
    };

  await send(cityBuild, { queue: { op: 'add', chosen: first.item().name } });
  await send(cityBuild, { queue: { op: 'add', chosen: second.item().name } });

  if (
    JSON.stringify(queuedNames()) !==
      JSON.stringify([first.item().name, second.item().name]) ||
    JSON.stringify(sentQueue()) !== JSON.stringify(queuedNames())
  ) {
    fail(`adding to the queue gave ${queuedNames()}, sent as ${sentQueue()}`);
  }

  await send(cityBuild, {
    queue: { op: 'move', index: 1, to: 0, queued: queuedNames() },
  });

  if (queuedNames()[0] !== second.item().name) {
    fail(`moving in the queue gave ${queuedNames()}`);
  }

  const seen = queuedNames();

  await send(cityBuild, {
    queue: { op: 'remove', index: 0, queued: seen },
  });
  // The same click again, sent before its update: the queue isn't the one it was sent from now, so nothing changes.
  await send(cityBuild, {
    queue: { op: 'remove', index: 0, queued: seen },
  });
  await send(cityBuild, {
    queue: { op: 'remove', index: 'x', queued: queuedNames() },
  });

  if (notices.length) {
    fail(
      `an edit to the queue gave the notices ${notices.map(([key]) => key)}`
    );
  }

  await send(cityBuild, { queue: { op: 'add', chosen: 'NotAThing' } });

  expectNotice('City.build-refused.unavailable.other', null);

  // An invalid position adds nothing, rather than adding at the end.
  for (const index of [1.5, -1, 'x']) {
    await send(cityBuild, {
      queue: { op: 'add', chosen: second.item().name, index },
    });
  }

  if (JSON.stringify(queuedNames()) !== JSON.stringify([first.item().name])) {
    fail(`removing from the queue gave ${queuedNames()}`);
  }

  await send(cityBuild, { queue: { op: 'clear' } });

  if (queuedNames().length !== 0) {
    fail(`clearing the queue left ${queuedNames()}`);
  }

  // Two of the same unit: a second Remove sent before the first's update leaves the other one.
  const twin = cityBuild
    .available()
    .find((buildItem) => buildItem.item().name === 'Warrior')!;

  await send(cityBuild, { queue: { op: 'add', chosen: twin.item().name } });
  await send(cityBuild, { queue: { op: 'add', chosen: twin.item().name } });

  const twins = queuedNames();

  await send(cityBuild, { queue: { op: 'remove', index: 0, queued: twins } });
  await send(cityBuild, { queue: { op: 'remove', index: 0, queued: twins } });

  if (JSON.stringify(queuedNames()) !== JSON.stringify([twin.item().name])) {
    fail(`a second Remove on one of two of the same left ${queuedNames()}`);
  }

  cityBuild.clearQueue();

  // An improvement goes in the build line once (#949): a second Add to queue, or one for the improvement being built,
  //  adds nothing.
  const granary = cityBuild
    .available()
    .find((buildItem) => buildItem.item().name === 'Granary')!;

  if (cityBuild.building()?.item().name !== 'Barracks') {
    fail(
      `expected the city to be building Barracks, not ${
        cityBuild.building()?.item().name
      }`
    );
  }

  await send(cityBuild, { queue: { op: 'add', chosen: granary.item().name } });
  await send(cityBuild, { queue: { op: 'add', chosen: granary.item().name } });

  expectNotice('City.build-refused.queued.city-improvement', 'Granary');

  await send(cityBuild, { queue: { op: 'add', chosen: 'Barracks' } });

  expectNotice('City.build-refused.queued.city-improvement', 'Barracks');

  if (
    JSON.stringify(queuedNames()) !== JSON.stringify(['Granary']) ||
    cityBuild.canEnqueue(granary.item())
  ) {
    fail(`queueing an improvement twice gave ${queuedNames()}`);
  }

  cityBuild.clearQueue();

  pass('the queue is added to, moved, removed from and cleared, and sent');

  // Building nothing, Add to queue starts the item, and takes the city off Auto as choosing does.
  cityBuild.cancel();
  cityBuild.setAuto(true);

  await send(cityBuild, { queue: { op: 'add', chosen: first.item().name } });

  if (
    cityBuild.building()?.item() !== first.item() ||
    cityBuild.queued().length !== 0 ||
    cityBuild.auto()
  ) {
    fail('adding to the queue of a city building nothing did not start it');
  }

  pass('a city building nothing starts what is added');

  // Choosing what's first in the queue starts that queued item, rather than leaving it queued to be built twice.
  await send(cityBuild, { queue: { op: 'add', chosen: second.item().name } });
  cityBuild.cancel();
  await send(cityBuild, { chosen: second.item().name });

  if (
    cityBuild.building()?.item() !== second.item() ||
    cityBuild.queued().length !== 0
  ) {
    fail(`choosing the first queued item left ${queuedNames()} in the queue`);
  }

  pass('choosing the first queued item takes it from the queue');

  // The lock (#1815): locking takes the city off Auto, and the UI is told the city's locked.
  const warrior = cityBuild
    .available()
    .find((buildItem) => buildItem.item().name === 'Warrior');

  if (!warrior) {
    fail('the city cannot build Warriors');
  }

  await send(cityBuild, { chosen: 'Warrior' });
  await send(cityBuild, { auto: true });

  if (!cityBuild.auto()) {
    fail('the city did not go on Auto');
  }

  // Taking the city off Auto by locking it tells the rules, as taking it off by hand does, so a ruleset that keeps a mode
  //  as well as the flag (Civ2's) forgets it. Civ1's has no such hook: one is lent for the lock.
  const rules = workerRules(),
    hadHook = rules.autoBuildStopped,
    stopped: unknown[] = [];

  rules.autoBuildStopped = (stoppedBuild) => stopped.push(stoppedBuild);

  await send(cityBuild, { lock: true });

  rules.autoBuildStopped = hadHook;

  if (stopped.length !== 1 || stopped[0] !== cityBuild) {
    fail(
      `locking a city on Auto told the rules ${stopped.length} times, not once for it`
    );
  }

  if (!cityBuild.locked() || cityBuild.auto()) {
    fail('the lock action did not lock the city and take it off Auto');
  }

  if (
    sentCityBuilds().get(cityBuild.id())?.locked !== true ||
    sentCityBuilds().get(cityBuild.id())?.auto !== false
  ) {
    fail("the patch after the lock action did not tell the UI it's locked");
  }

  // Locked, a finished unit is started again without asking.
  finish(cityBuild);

  if (cityBuild.building()?.item() !== warrior!.item() || !cityBuild.locked()) {
    fail(
      `a locked city followed its Warriors with ${
        cityBuild.building()?.item().name ?? 'nothing'
      }`
    );
  }

  // Unlocked, it asks again, as a person's city does after a unit as the game starts (#1813).
  await send(cityBuild, { lock: false });

  if (
    cityBuild.locked() ||
    sentCityBuilds().get(cityBuild.id())?.locked !== false
  ) {
    fail('unlocking did not unlock the city, or the UI was not told');
  }

  finish(cityBuild);

  if (cityBuild.building() !== null) {
    fail(
      `an unlocked city followed its Warriors with ${
        cityBuild.building()?.item().name
      }`
    );
  }

  // A city left building nothing while still locked (a build cancelled) comes off its lock when something is added to its
  //  queue, as that's a choice by hand too (#1833).
  await send(cityBuild, { chosen: 'Warrior' });
  await send(cityBuild, { lock: true });
  cityBuild.cancel();
  await send(cityBuild, { queue: { op: 'add', chosen: 'Warrior' } });

  if (cityBuild.locked() || cityBuild.building()?.item() !== warrior!.item()) {
    fail(
      'adding to the queue of a locked city building nothing left it locked'
    );
  }

  finish(cityBuild);

  // Building nothing, there's nothing to start again: a lock is ignored (#1833).
  await send(cityBuild, { lock: true });

  if (cityBuild.locked()) {
    fail('a city building nothing was locked');
  }

  // Choosing another by hand takes the city off its lock, which was for what it built before (#1833); confirming the
  //  same, as the Change window offers it, doesn't.
  await send(cityBuild, { chosen: 'Warrior' });
  await send(cityBuild, { lock: true });
  await send(cityBuild, { chosen: 'Warrior' });

  if (!cityBuild.locked()) {
    fail('confirming the Warriors the city was building took off its lock');
  }

  const other = cityBuild
    .available()
    .find((buildItem) => buildItem.item() !== warrior!.item())!;

  await send(cityBuild, { chosen: other.item().name });

  if (
    cityBuild.locked() ||
    sentCityBuilds().get(cityBuild.id())?.locked !== false
  ) {
    fail(
      `choosing ${
        other.item().name
      } by hand left the city locked, or the UI was not told`
    );
  }

  // An improvement can't be built twice: the lock goes once it's finished, and the city is left to its player.
  const improvement = cityBuild
    .available()
    .find((buildItem) => !isUnit(buildItem))!;

  await send(cityBuild, { chosen: improvement.item().name });
  await send(cityBuild, { lock: true });
  finish(cityBuild);

  if (cityBuild.locked() || cityBuild.building() !== null) {
    fail(
      `a locked city that finished ${
        improvement.item().name
      } kept its lock, or chose ${
        cityBuild.building()?.item().name ?? 'nothing'
      }`
    );
  }

  pass(
    'the lock takes the city off Auto, starts a finished unit again, and goes once an improvement is finished, or another is chosen by hand; unlocked, the city asks; building nothing, it is ignored'
  );

  console.log(`PASS autoProduction (${checks.join('; ')})`);

  process.exit(0);
};

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index === 0) {
      humanPlayer = player;
      helper = new SimpleAIClient(player);

      clientRegistryInstance.register(
        new DataTransferClient(player, transport as any)
      );

      return;
    }

    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
