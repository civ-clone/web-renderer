// What Civilization II's rules let a new game choose about its world, through the worker as the page asks and sends it:
//  every choice they offer has its words, each one picked reaches the world's generator and no other does, and one left
//  random after a game that had it is unset again, for the generator to roll. The world is then made.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import {
  offeredWorldChoices,
  worldChoiceOptions,
} from '@civ-clone/ui-client/lib/worldChoices';
import Game from '@civ-clone/ui-worker-client/Game';
import PickGenerator from '@civ-clone/core-world-generator/Rules/PickGenerator';
import { WorldSizesAnswer } from '@civ-clone/ui-protocol/Requests/WorldSizes';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

const receivers = new Map<string, (data: any, meta?: any) => void>(),
  sent: { channel: string; data: any }[] = [],
  replies = new Map<number, any>(),
  transport: any = {
    receive: (channel: string, handler: (data: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (channel: string, data: any, id: number) => replies.set(id, data),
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

let asked = 0,
  checks = 0,
  turns = 0;

const failures: string[] = [],
  expect = (description: string, actual: unknown, expected: unknown): void => {
    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    checks++;

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  ask = async (channel: string, data: any): Promise<any> => {
    const id = ++asked;

    receivers.get(channel)!(data, { id });
    await until(`the answer to ${channel}`, () => replies.has(id));

    // As the page gets it: nothing but plain data.
    return JSON.parse(JSON.stringify(replies.get(id) ?? null));
  },
  // What the generator a game started now would have is told, null for what it's left to roll.
  generatorSettings = (): (number | null)[] => {
    const [Picked] = defaultGame.rules.process(PickGenerator);

    return Object.values(
      (new (Picked as any)(50, 40) as any).settings() as {
        [name: string]: number | undefined;
      }
    ).map((value) => value ?? null);
  };

engine.on('turn:start', (): void => {
  turns++;
});

new Game(transport, pluginsFrom(pluginSets));

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../../translations/civ2-world/en');

  await ask('choosePluginSet', { id: 'civ2-enhanced', addOns: [] });

  const answer: WorldSizesAnswer = await ask('worldSizes', null),
    choices = offeredWorldChoices(answer);

  expect(
    'Civilization II’s rules offer five choices of three',
    choices.map(({ key, values }) => [key, values.length]),
    ['landMass', 'landForm', 'climate', 'temperature', 'worldAge'].map(
      (key) => [key, 3]
    )
  );
  expect(
    'each has words of its own, and so does each of its values',
    choices.flatMap(({ key, values }) =>
      ['name', ...values.map(({ key }) => key)]
        .map((name) => `WorldChoice.${key}.${name}`)
        .filter((name) => !i18next.exists(name, { ns: 'world' }))
    ),
    []
  );
  expect(
    'with nothing set, the generator rolls for them all',
    generatorSettings(),
    [null, null, null, null, null]
  );

  for (const [index, { key, values }] of choices.entries()) {
    for (const value of values) {
      await ask(
        'setOptions',
        worldChoiceOptions(choices, { [key]: value.key })
      );

      expect(
        `${key} picked as ${value.key} is the generator's, those picked before random again`,
        generatorSettings(),
        choices.map((_, other) => (other === index ? value.value : null))
      );
    }
  }

  await ask('setOptions', worldChoiceOptions(choices));

  expect(
    'all random after a game that had one, every one of them is unset',
    [
      generatorSettings(),
      await ask(
        'getOptions',
        choices.map(({ key }) => key)
      ),
    ],
    [
      [null, null, null, null, null],
      Object.fromEntries(choices.map(({ key }) => [key, null])),
    ]
  );

  await ask('setOptions', {
    topologyId: 'staggered-iso',
    earth: false,
    width: 40,
    height: 50,
    ...worldChoiceOptions(choices, { landMass: 'small', climate: 'dry' }),
    difficulty: 'Chieftain',
    seats: [{ kind: 'computer' }, { kind: 'computer' }, { kind: 'computer' }],
  });
  receivers.get('start')!(null);
  await until('the first turn', () => turns > 0);

  expect(
    'and a game starts on a world made with them',
    engine.option('climate'),
    -1
  );

  if (failures.length > 0) {
    console.log(
      `FAIL worldChoices (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}`
    );
    process.exit(1);
  }

  console.log(`PASS worldChoices (${checks} checks)`);
  process.exit(0);
})().catch((error) => {
  console.log(`FAIL worldChoices: ${error?.stack ?? error}`);
  process.exit(1);
});
