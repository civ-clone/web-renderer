// A hut the borders of a city take in as it's founded (Culture, #2324), in a game played through the worker as the page
//  plays it: the notice the page is sent holds the city's name, which its text gives, though Culture tells of the hut
//  while the city is still being made.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/ui-worker-client/Game';
import GoodyHut from '@civ-clone/core-goody-hut/GoodyHut';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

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
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 6000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    const failure = sent.find(({ channel }) => channel === 'workerError');

    throw new Error(`${what} never came: ${JSON.stringify(failure ?? null)}`);
  };

let turns = 0,
  failures = 0;

engine.on('turn:start', (): void => {
  turns++;
});

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures++;
    console.log(`FAIL ${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

new Game(transport, pluginsFrom(pluginSets));

(async (): Promise<void> => {
  receivers.get('choosePluginSet')!(
    { id: pluginSets.default, addOns: ['culture'] },
    { id: 1 }
  );
  await until('the add-on', () => replies.some(({ id }) => id === 1));

  Object.entries({
    width: 40,
    height: 25,
    difficulty: 'Chieftain',
    seats: [{ kind: 'human', civilization: 'Roman' }, { kind: 'computer' }],
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));

  receivers.get('start')!(null);
  await until('the first turn', () => turns > 0);

  const player = defaultGame.players
      .entries()
      .find((player) => player.civilization().constructor.name === 'Roman')!,
    foundCity = () =>
      defaultGame.units
        .getByPlayer(player)
        .flatMap((unit) => unit.actions(unit.tile()))
        .find((action) => typeNameOf(action.sourceClass()) === 'FoundCity');

  await until('the order to found a city', () => foundCity() !== undefined);

  const action = foundCity()!,
    beside = action
      .to()
      .getNeighbours()
      .find(
        (tile) =>
          tile.isLand() && defaultGame.units.getByTile(tile).length === 0
      )!;

  if (defaultGame.goodyHuts.getByTile(beside) === null) {
    defaultGame.goodyHuts.register(new GoodyHut(beside, defaultGame.rules));
  }

  action.perform();

  const [city] = defaultGame.cities.getByPlayer(player) as [City],
    told = (): any[] =>
      sent
        .filter(({ channel }) => channel === 'gameNotification')
        .map(({ data }) => data)
        .filter((data) => JSON.stringify(data).includes('Culture.hut-claimed'));

  expect(
    'the hut is opened as the city is founded',
    defaultGame.goodyHuts.getByTile(beside),
    null
  );
  await until('the notice of the hut', () => told().length > 0);

  const { objects } = told()[0],
    named = objects[city.id()];

  expect('the notice names the city', named?.name, city.name());
  expect(
    'and says whose it was first',
    named?.originalPlayer?.id ??
      objects[named?.originalPlayer?.['#ref']]?.id ??
      null,
    player.id()
  );

  console.log(failures === 0 ? 'PASS foundedHut' : 'FAIL foundedHut');
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => {
  console.log(`FAIL foundedHut: ${error?.stack ?? error}`);
  process.exit(1);
});
