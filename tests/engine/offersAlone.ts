// A game with one person and computer players has nothing of offers between people in it (#1835): a leader the person has
//  met isn't one to offer anything to, whatever the page asks. The rule sets would allow it: `Game` says who is a person.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import Game from '@civ-clone/ui-worker-client/Game';
import Offer from '@civ-clone/base-diplomacy/Offer';
import civOnePlugins from './lib/plugins';
import { defaultGame } from '@civ-clone/core-game';
import makeContact from '@civ-clone/base-diplomacy-interaction-contact/makeContact';
import mayNegotiate from '@civ-clone/library-diplomacy/lib/mayNegotiate';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

type Message = { channel: string; data?: any; id?: number };

const failures: string[] = [],
  receivers = new Map<string, (data: any, meta?: any) => void>(),
  messages: Message[] = [],
  expect = (description: string, actual: unknown, expected: unknown) => {
    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  until = async (done: () => boolean, what: string): Promise<void> => {
    for (let i = 0; i < 6000 && !done(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    if (!done()) {
      throw new Error(`waited too long for ${what}`);
    }
  },
  has = (channel: string): boolean =>
    messages.some((message) => message.channel === channel),
  transport: any = {
    receive: (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => receivers.delete(channel);
    },
    receiveOnce: (channel: string, handler: (data: any) => void) => {
      const dispose = transport.receive(channel, (data: any): void => {
        dispose();
        handler(data);
      });

      return dispose;
    },
    reply: (channel: string, data: any, id: number) =>
      messages.push({ channel, data, id }),
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      const sent = data?.toPlainObject ? data.toPlainObject() : data;

      messages.push({ channel, data: sent });

      if (channel === 'chooseFromList') {
        const [choice] = (reconstituteData(sent) as any).choices;

        setTimeout(() => receivers.get('chooseFromList')!(choice.id));
      }
    },
  };

new Game(transport, civOnePlugins);

(async (): Promise<void> => {
  Object.entries({
    width: 40,
    height: 30,
    difficulty: 'Chieftain',
    players: 2,
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));
  receivers.get('start')!(null);
  await until(() => has('turnStarted'), 'the first turn');

  const [person, leader] = defaultGame.players.entries(),
    civilization = typeNameOf(leader!.civilization().sourceClass());

  makeContact(defaultGame.interactions, person!, leader!, defaultGame.rules);
  receivers.get('intelligence')!(null, { id: 1 });
  await until(() => messages.some(({ id }) => id === 1), 'the report');
  expect(
    'the report has nothing to offer a leader',
    messages
      .find(({ id }) => id === 1)!
      .data.map((row: any) => [row.civilization, row.offers]),
    [[civilization, null]]
  );

  receivers.get('action')!({
    name: 'MakeOffer',
    civilization,
    kind: 'PeaceTerm',
  });
  await until(() => has('actionHandled'), 'the answer');
  expect(
    'nor is one sent',
    defaultGame.interactions
      .entries()
      .filter((interaction) => interaction instanceof Offer).length,
    0
  );
  expect(
    'a leader may meet with them as ever',
    mayNegotiate(leader!, person!),
    true
  );

  if (failures.length > 0) {
    throw new Error(failures.join('\n  '));
  }

  process.stdout.write('PASS offersAlone: 3 checks\n');
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL offersAlone\n  ${error?.stack ?? error}\n`);
  process.exit(1);
});
