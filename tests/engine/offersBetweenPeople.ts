// Peace one person offers another (#1835), through the worker's own `Game`: a host and a guest whose page is somewhere
//  else (#162), both playing by hand over stubs of their pages, and a computer player.
//
// - What each is told: the report has what may be offered, and an offer put to a player is an action of theirs, and
//   nobody else's.
// - Accepted, declined, withdrawn, left alone and accepted by a Senate, with the sender told once, as their turn starts.
// - What a page somewhere else may not do: answer its own offer or one withdrawn, offer what can't be, or at all when it
//   isn't its turn.
// - A guest who has gone: the computer answers nothing for them, and no leader meets with their seat.
// - A Diplomat's Meet with Leader against a person opens the report rather than a computer player's script.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import Democracy from '@civ-clone/base-government-democracy/Democracy';
import PeaceTerm from '@civ-clone/base-deal-term-peace/PeaceTerm';
import Despotism from '@civ-clone/base-government-despotism/Despotism';
import Effect from '@civ-clone/core-rule/Effect';
import Game from '@civ-clone/ui-worker-client/Game';
import Offer from '@civ-clone/base-diplomacy/Offer';
import Player from '@civ-clone/core-player/Player';
import Criterion from '@civ-clone/core-rule/Criterion';
import Deal from '@civ-clone/core-deal/Deal';
import { Gold } from '@civ-clone/library-city/Yields';
import GoldTerm from '@civ-clone/base-deal-term-gold/GoldTerm';
import TermOffered from '@civ-clone/base-diplomacy/Rules/TermOffered';
import { contribute } from '@civ-clone/ui-worker-client/contributions';
import TermCarriedOut from '@civ-clone/core-deal/Rules/TermCarriedOut';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import civOnePlugins from './lib/plugins';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { defaultGame } from '@civ-clone/core-game';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import makeContact from '@civ-clone/base-diplomacy-interaction-contact/makeContact';
import mayNegotiate from '@civ-clone/library-diplomacy/lib/mayNegotiate';
import { Peace } from '@civ-clone/library-diplomacy/Declarations';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { spawnSync } from 'child_process';
import { tmpdir } from 'os';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

type Message = { channel: string; data?: any; id?: number };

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
  finish = (): never => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL offersBetweenPeople: ${
          failures.length
        } of ${checks}\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS offersBetweenPeople: ${checks} checks\n`);
    process.exit(0);
  };

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL offersBetweenPeople: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const until = async (done: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 6000; i++) {
    if (done()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  failures.push(`waited too long for ${what}`);
  finish();
};

const receivers = new Map<string, (data: any, meta?: any) => void>();

// One person at their page: what it has been sent, and how it sends.
class Page {
  messages: Message[] = [];
  player: Player | null = null;
  #held: ObjectMap | null = null;
  #id = 0;

  constructor(
    readonly say: (channel: string, data: unknown, id?: number) => void
  ) {}

  heard(message: Message): void {
    this.messages.push(message);

    // What the page holds of the game, kept as the page keeps it.
    if (message.channel === 'gameData') {
      this.#held = structuredClone(message.data);
    }

    if (message.channel === 'gameDataPatch') {
      applyDataPatches(this.#held!, structuredClone(message.data), {
        changed: () => {},
      });
    }

    // Whatever they're asked to choose, they take the first.
    if (message.channel === 'chooseFromList') {
      const [choice] = (reconstituteData(message.data) as any).choices;

      setTimeout(() => this.say('chooseFromList', choice.id));
    }
  }

  count(channel: string): number {
    return this.messages.filter((message) => message.channel === channel)
      .length;
  }

  async act(action: { name: string; [key: string]: any }): Promise<void> {
    const handled = this.count('actionHandled');

    this.say('action', action);
    await until(
      () => this.count('actionHandled') > handled,
      `the answer to ${JSON.stringify(action)}`
    );
  }

  async report(): Promise<any[]> {
    const id = ++this.#id + 1000;

    this.say('intelligence', null, id);
    await until(
      () => this.messages.some((message) => message.id === id),
      'the report'
    );

    return this.messages.find((message) => message.id === id)!.data;
  }

  // What the report has of offers with `other`.
  async offers(other: Page): Promise<any> {
    return (await this.report()).find(
      ({ civilization }) => civilization === other.civilization()
    )?.offers;
  }

  civilization(): string {
    return typeNameOf(this.player!.civilization().sourceClass());
  }

  // The offers the page has to show its player, by what it was sent: an action's offer is sent with it.
  shown(): any[] {
    const { objects } = this.#held!,
      of = (ref: any) => objects[ref['#ref']];

    return of({ '#ref': this.player!.id() })!
      .actions.map(of)
      .filter((action: any) => action._ === 'AnswerOffer')
      .map((action: any) => {
        const { id, civilization, kinds } = of(action.value) ?? {};

        return { id, civilization, kinds };
      });
  }

  // What the first of them has, by what the page was sent.
  shownDeal(): unknown {
    const { objects } = this.#held!,
      of = (ref: any) => objects[ref['#ref']];

    return of({ '#ref': this.player!.id() })!
      .actions.map(of)
      .filter((action: any) => action._ === 'AnswerOffer')
      .map((action: any) => of(action.value)?.deal)[0];
  }

  // What the last notice they were given is about.
  lastNews(): any {
    const { data } = this.messages
      .filter(({ channel }) => channel === 'gameNotification')
      .at(-1)!;

    return (reconstituteData(data) as any).data;
  }

  // The offers among the player's actions.
  toAnswer(): any[] {
    return this.player!.actions()
      .filter((action) => action.constructor.name === 'AnswerOffer')
      .map((action) => action.value());
  }

  // What they've been told of offers, each with who it's about.
  told(): [string, string][] {
    return this.messages
      .filter(
        ({ channel, data }) =>
          channel === 'gameNotification' &&
          JSON.stringify(data).includes('"Offers.')
      )
      .map(({ data }) => {
        const { key, data: about } = reconstituteData(data) as any;

        return [key, about.player.civilization._];
      });
  }

  // Their turn's other business, and its end.
  async endTurn(): Promise<void> {
    for (let step = 0; step < 60; step++) {
      const mandatory = this.player!.mandatoryActions().find(
        (action) => action.constructor.name !== 'EndTurn'
      );

      if (mandatory === undefined) {
        const ended = this.count('turnEnded');

        await this.act({ name: 'EndTurn' });
        await until(() => this.count('turnEnded') > ended, 'the turn to end');

        return;
      }

      const name = mandatory.constructor.name,
        value: any = mandatory.value();

      await this.act(
        name === 'ChooseResearch'
          ? { name, id: value.id(), chosen: value.available()[0].name }
          : {
              name: 'ActiveUnit',
              id: value.id(),
              unitAction: 'NoOrders',
              target: defaultGame.playerWorlds
                .getByPlayer(this.player!)
                .getByTile(value.tile())!
                .id(),
            }
      );
    }

    failures.push('a turn that never ran out of things to do');
  }
}

const host = new Page((channel, data, id) =>
    receivers.get(channel)!(data, { id })
  ),
  guest = new Page((channel, data, id) =>
    receivers.get('remote')!({
      seat: 'guest',
      message: structuredClone({ channel, data, id }),
    })
  ),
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
      host.heard({ channel, data, id }),
    request: () => new Promise(() => {}),
    send: (channel: string, data: any, id?: number) =>
      channel === 'remote'
        ? guest.heard(structuredClone(data.message))
        : host.heard({
            channel,
            data: data?.toPlainObject ? data.toPlainObject() : data,
            id,
          }),
  };

new Game(transport, civOnePlugins);

const atPeace = (): boolean =>
    defaultGame.interactions
      .getByPlayers(host.player!, guest.player!)
      .some(
        (interaction) => interaction instanceof Peace && interaction.active()
      ),
  endPeace = (): void =>
    defaultGame.interactions
      .getByPlayers(host.player!, guest.player!)
      .forEach((interaction) => {
        if (interaction instanceof Peace && interaction.active()) {
          interaction.expire(host.player!);
        }
      }),
  kept = (): number =>
    defaultGame.interactions
      .entries()
      .filter((interaction) => interaction instanceof Offer).length,
  // Ends `page`'s turn, and waits for the other's.
  pass = async (page: Page, to: Page): Promise<void> => {
    const started = to.count('turnStarted');

    await page.endTurn();
    await until(() => to.count('turnStarted') > started, 'the next turn');
  },
  offerPeace = async (by: Page, to: Page): Promise<void> =>
    by.act({
      name: 'MakeOffer',
      civilization: to.civilization(),
      kind: 'PeaceTerm',
    }),
  govern = (page: Page, GovernmentType: any): void =>
    defaultGame.playerGovernments
      .getByPlayer(page.player!)
      .set(new GovernmentType());

// The save this suite makes at its end, in a process of its own, as loading needs an engine that has played nothing. Its
//  guest isn't back: their seat is theirs still, and they are away, or it is given to the computer.
const answerInLoadedGame = async (
  save: string,
  // Whether the guest's seat is given to the computer as the save loads: it is a person's in the file (#2128), and
  //  they are away.
  computer: boolean
): Promise<void> => {
  const data = readFileSync(save, 'utf8'),
    file = JSON.parse(data),
    guestId = file.clients.find(
      ({ kind, playerId }: { kind: string; playerId: string }) =>
        kind === 'human' && playerId !== file.opensAs
    )?.playerId;

  receivers.get('load')!({
    data,
    ...(computer ? { seats: { [guestId]: { kind: 'computer' } } } : {}),
  });
  await until(() => host.count('turnStarted') > 0, 'the loaded game');

  const offer = defaultGame.interactions
    .entries()
    .find((interaction): interaction is Offer => interaction instanceof Offer)!;

  host.player = offer.to();
  guest.player = offer.by();

  const report = await host.offers(guest),
    [waiting] = host.toAnswer();

  await host.act({ name: 'AnswerOffer', id: waiting?.id(), accept: true });
  finished = true;
  process.stdout.write(
    `${JSON.stringify([
      report?.put?.kinds ?? null,
      offer.outcome(),
      host.told().at(-1)?.[0],
    ])}\n`
  );
  process.exit(0);
};

(async (): Promise<void> => {
  if (process.env.OFFERS_SAVE) {
    return answerInLoadedGame(
      process.env.OFFERS_SAVE,
      process.env.OFFERS_COMPUTER === '1'
    );
  }

  receivers.get('setOption')!({ name: 'remoteSeats', value: ['guest'] });
  Object.entries({
    width: 40,
    height: 30,
    difficulty: 'Chieftain',
    players: 3,
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));
  receivers.get('start')!(null);

  await until(() => host.count('turnStarted') > 0, "the host's first turn");

  const [first, second, computer] = defaultGame.players.entries();

  host.player = first!;
  guest.player = second!;
  expect(
    'the seats',
    [first, second, computer].map(
      (player) =>
        clientRegistryInstance.getBy('player', player)[0]?.constructor.name
    ),
    ['DataTransferClient', 'DataTransferClient', 'SimpleAIClient']
  );

  await offerPeace(host, guest);
  expect('nothing can be offered to someone not met', kept(), 0);

  [second!, computer!].forEach((other) =>
    makeContact(defaultGame.interactions, first!, other, defaultGame.rules)
  );

  expect(
    'no leader meets with another person',
    mayNegotiate(first!, second!),
    false
  );
  expect(
    'who may meet with a computer player as ever',
    mayNegotiate(computer!, first!),
    true
  );

  // What may be offered, and to whom.
  expect('what may be offered to the guest', await host.offers(guest), {
    may: ['PeaceTerm'],
    made: null,
    put: null,
  });
  expect(
    'and nothing to a computer player',
    (await host.report()).find(
      ({ civilization }) =>
        civilization === typeNameOf(computer!.civilization().sourceClass())
    ).offers,
    null
  );
  expect(
    "nor by the guest, whose turn it isn't",
    (await guest.offers(host)).may,
    []
  );

  // Accepted.
  await host.act({
    name: 'MakeOffer',
    civilization: guest.civilization(),
    kind: 'GoldTerm',
  });
  await host.act({
    name: 'MakeOffer',
    civilization: guest.civilization(),
    kind: 'constructor',
  });
  expect('nothing else can be offered', kept(), 0);

  await offerPeace(host, guest);

  const [made] = [(await host.offers(guest)).made];

  expect('the offer stands, as its sender is told', made?.kinds, ['PeaceTerm']);
  expect(
    'the guest is told nothing of it yet',
    [guest.toAnswer().length, (await guest.offers(host)).put],
    [0, null]
  );

  guest.say('action', { name: 'AnswerOffer', id: made.id, accept: true });
  await host.act({ name: 'AnswerOffer', id: made.id, accept: true });
  expect(
    'not answered by its sender, nor out of turn',
    [kept(), atPeace()],
    [1, false]
  );

  await pass(host, guest);

  const [toAnswer] = guest.toAnswer();

  expect(
    'it is put to the guest as their turn starts',
    [toAnswer?.id(), toAnswer?.civilization(), toAnswer?.kinds()],
    [made.id, host.civilization(), ['PeaceTerm']]
  );
  expect('and their page is sent what it says', guest.shown(), [
    { id: made.id, civilization: host.civilization(), kinds: ['PeaceTerm'] },
  ]);
  expect(
    'and their page is sent it',
    JSON.stringify(
      guest.messages.filter(({ channel }) => channel === 'gameDataPatch')
    ).includes(made.id),
    true
  );
  expect(
    "and not the host's",
    JSON.stringify(
      host.messages.filter(({ channel }) => channel === 'gameDataPatch')
    ).includes(made.id),
    false
  );
  expect(
    'nor the computer player',
    computer!
      .actions()
      .some((action) => action.constructor.name === 'AnswerOffer'),
    false
  );

  await guest.act({ name: 'WithdrawOffer', id: made.id });
  await guest.act({ name: 'AnswerOffer', id: made.id, accept: 'yes' });
  expect(
    'not withdrawn by the one it is to, nor taken by what is no answer',
    [kept(), atPeace()],
    [1, false]
  );

  await guest.act({ name: 'AnswerOffer', id: made.id, accept: true });
  expect('accepted, they are at peace', atPeace(), true);
  expect(
    'with nothing left to answer',
    [guest.toAnswer().length, guest.shown()],
    [0, []]
  );
  await guest.act({ name: 'AnswerOffer', id: made.id, accept: false });
  expect('and it stays made', atPeace(), true);
  expect('the host is told nothing yet', host.told(), []);

  await pass(guest, host);
  expect('the host is told as their turn starts', host.told(), [
    ['Offers.accepted', guest.civilization()],
  ]);
  expect('and it is kept no longer', kept(), 0);
  expect(
    'at peace, there is no peace to offer',
    (await host.offers(guest)).may,
    []
  );
  await offerPeace(host, guest);
  expect('nor any sent', kept(), 0);
  expect('which the host is told', host.told().at(-1)?.[0], 'Offers.refused');

  // Declined, by the host this time.
  endPeace();
  await pass(host, guest);
  await offerPeace(guest, host);
  await pass(guest, host);

  const [theirs] = host.toAnswer();

  expect("the host's page is sent it too", host.shown(), [
    {
      id: theirs.id(),
      civilization: guest.civilization(),
      kinds: ['PeaceTerm'],
    },
  ]);
  expect('the report has it to answer', (await host.offers(guest)).put, {
    id: theirs.id(),
    kinds: ['PeaceTerm'],
  });
  await host.act({ name: 'AnswerOffer', id: theirs.id(), accept: false });
  await pass(host, guest);
  expect(
    'declined, the guest is told',
    [guest.told(), atPeace()],
    [[['Offers.declined', host.civilization()]], false]
  );

  // Withdrawn, and one sent in its place left alone.
  await pass(guest, host);
  await offerPeace(host, guest);
  await host.act({
    name: 'WithdrawOffer',
    id: (await host.offers(guest)).made.id,
  });
  expect('withdrawn, nothing is left', kept(), 0);
  await offerPeace(host, guest);
  await offerPeace(host, guest);
  expect('sent again, only one stands', kept(), 1);

  const alone = defaultGame.interactions
      .entries()
      .find(
        (interaction): interaction is Offer => interaction instanceof Offer
      )!,
    outcomes: (string | null)[] = [],
    asComputerStarts = (player: Player): void => {
      if (player === computer) {
        outcomes.push(alone.outcome());
      }
    };

  engine.on('player:turn-start', asComputerStarts);
  await pass(host, guest);
  await pass(guest, host);
  expect("it's over as their turn ends", outcomes, ['lapsed']);
  expect(
    'left alone, it lapses',
    [host.told().at(-1), atPeace(), kept()],
    [['Offers.lapsed', guest.civilization()], false, 0]
  );

  // A Senate.
  govern(guest, Democracy);
  await offerPeace(host, guest);
  await pass(host, guest);
  expect(
    "a Democracy's Senate accepts it for them",
    [atPeace(), guest.toAnswer().length, guest.told().at(-1)],
    [true, 0, ['Offers.bound', host.civilization()]]
  );
  await pass(guest, host);
  expect('and the host is told it was accepted', host.told().at(-1), [
    'Offers.accepted',
    guest.civilization(),
  ]);
  govern(guest, Despotism);
  endPeace();

  // A Senate there is by the time they answer.
  await offerPeace(host, guest);
  await pass(host, guest);
  govern(guest, Democracy);
  await guest.act({
    name: 'AnswerOffer',
    id: guest.toAnswer()[0].id(),
    accept: false,
  });
  expect(
    'and whatever they answer themselves',
    [atPeace(), guest.told().at(-1)],
    [true, ['Offers.bound', host.civilization()]]
  );
  await pass(guest, host);
  govern(guest, Despotism);
  endPeace();

  // A rule that breaks as the Senate's peace is made.
  const breaks = new TermCarriedOut(
      'test:breaks',
      new Effect((): void => {
        throw new RangeError('It broke.');
      })
    ),
    { error } = console,
    reported: unknown[] = [];

  defaultGame.rules.register(breaks);
  console.error = (...all: unknown[]): number => reported.push(all[0]);
  govern(guest, Democracy);

  const toldBefore = guest.told().length;

  await offerPeace(host, guest);
  await pass(host, guest);
  console.error = error;
  defaultGame.rules.unregister(breaks);
  expect(
    'something going wrong is reported, and they are still told what their Senate did',
    [
      reported.map((one) => (one as Error).name),
      guest.told().slice(toldBefore),
    ],
    [['RangeError'], [['Offers.bound', host.civilization()]]]
  );
  await pass(guest, host);
  govern(guest, Despotism);
  endPeace();

  // The guest goes: the computer answers nothing for them, and no leader meets with them. Their turn waits for them
  //  (#2128) until the host, the only other person, has the computer play it.
  await offerPeace(host, guest);
  receivers.get('remote')!({ seat: 'guest', gone: true });
  expect(
    'no leader meets with a seat being minded',
    mayNegotiate(computer!, second!),
    false
  );

  const started = host.count('turnStarted');

  govern(guest, Democracy);

  const offered = host.count('passOn');

  await host.endTurn();
  await until(
    () => host.count('passOn') > offered,
    'the game to wait for the guest'
  );
  receivers.get('playFor')!(null);
  await until(
    () => host.count('turnStarted') > started,
    "the host's next turn"
  );
  expect(
    'the computer makes no agreement for someone away, nor does their Senate',
    [host.told().at(-1), atPeace()],
    [['Offers.lapsed', guest.civilization()], false]
  );
  govern(guest, Despotism);
  receivers.get('remote')!({ seat: 'guest', here: true });
  expect(
    'a leader may again once they are back',
    mayNegotiate(computer!, second!),
    true
  );

  // A Diplomat's Meet with Leader.
  const asked = host.count('chooseFromList');

  engine.emit('player:meet-with-leader', first, second);
  expect(
    'meeting a person opens the report on them',
    host.messages
      .filter(({ channel }) => channel === 'meetWithPerson')
      .map(({ data }) => data),
    [guest.civilization()]
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect('and no talks', host.count('chooseFromList'), asked);

  // With the computer playing the host's turns, what became of their offer waits until they play one.
  await offerPeace(host, guest);
  await pass(host, guest);
  await guest.act({
    name: 'AnswerOffer',
    id: guest.toAnswer()[0].id(),
    accept: false,
  });
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

  const before = host.told().length;

  await pass(guest, guest);
  expect(
    'nothing is told on a turn the computer plays',
    [host.told().length, kept()],
    [before, 1]
  );
  engine.emit('player:meet-with-leader', first, second);
  expect(
    'nor is the report opened',
    host.messages.filter(({ channel }) => channel === 'meetWithPerson').length,
    1
  );
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: false });
  await pass(guest, host);
  expect(
    'it is at the next they play',
    [host.told().slice(before), kept()],
    [[['Offers.declined', guest.civilization()]], 0]
  );

  // A whole deal, which a plugin makes of what its page part sent (`Contribution.offers`): here, gold.
  const purse = (page: Page) =>
      defaultGame.playerTreasuries.getByPlayerAndType(page.player!, Gold),
    offerDeal = (
      by: Page,
      to: Page,
      put: unknown,
      instead?: string
    ): Promise<void> =>
      by.act({
        name: 'MakeOffer',
        civilization: to.civilization(),
        put,
        ...(instead === undefined ? {} : { instead }),
      });

  purse(host).set(100);
  await offerDeal(host, guest, { gold: 40 });
  expect('no plugin, no deal', kept(), 0);

  // What it comes to, which can change while it waits.
  let comesTo: string | undefined,
    // Whom peace would break an agreement with.
    breaking: string[] = [];

  contribute('fixture-offers', {
    offers: {
      deal: (put: any, player, other) =>
        put.swapped
          ? new Deal(other, player, new GoldTerm(other, player, put.gold))
          : put.later
          ? (Promise.resolve(null) as any)
          : new Deal(player, other, new GoldTerm(player, other, put.gold)),
      told: (offer, player) => {
        const [term] = offer.deal().terms();

        return term instanceof GoldTerm
          ? {
              gold: term.amount(),
              ours: offer.by() === player,
              ...(comesTo === undefined ? {} : { comesTo }),
            }
          : null;
      },
      breaks: (deal, player) =>
        deal.terms(player).some((term) => term instanceof PeaceTerm)
          ? breaking
          : [],
    },
  });

  const complain = console.error;

  console.error = () => {};

  for (const put of [null, 'gold', { gold: 40 }, { gold: 500 }, { gold: -1 }]) {
    await offerDeal(host, guest, put);
  }

  console.error = complain;
  expect(
    'nor one the rules have nothing to say of, they cannot give, or that is none',
    kept(),
    0
  );
  defaultGame.rules.register(
    new TermOffered(
      new Criterion((term) => term instanceof GoldTerm),
      new Effect((): boolean => true)
    )
  );
  await offerDeal(host, guest, { gold: 500 });
  expect('what they cannot give is refused', kept(), 0);
  expect(
    'their report says a deal can be offered, on their turn alone',
    [(await host.offers(guest)).deals, (await guest.offers(host)).deals],
    [true, undefined]
  );
  expect(
    'and nobody that peace would break an agreement with, where there is none',
    (await host.offers(guest)).breaks,
    undefined
  );
  breaking = ['French'];

  const warned = await host.offers(guest);

  expect(
    'but whom, for each treaty they may offer now',
    [warned.may.includes('PeaceTerm'), warned.breaks],
    [true, { PeaceTerm: ['French'] }]
  );
  breaking = [];
  await offerDeal(host, guest, { gold: 40 });

  const sentDeal = (await host.offers(guest)).made;

  expect('and has the one they sent', sentDeal, {
    id: sentDeal?.id,
    kinds: ['GoldTerm'],
    deal: { gold: 40, ours: true },
  });
  await pass(host, guest);
  expect(
    "the guest is told of it as it is to them, on their page's action and in the report",
    [guest.shownDeal(), (await guest.offers(host)).put?.deal],
    [
      { gold: 40, ours: false },
      { gold: 40, ours: false },
    ]
  );

  comesTo = 'war';
  await guest.act({ name: 'WithdrawOffer', id: 'none' });
  expect(
    'what it comes to by the time they look is what their page has',
    guest.shownDeal(),
    { gold: 40, ours: false, comesTo: 'war' }
  );
  comesTo = undefined;

  const purses = (): number[] =>
      [host, guest].map((page) => purse(page).value()),
    held = purses();

  await guest.act({
    name: 'AnswerOffer',
    id: guest.toAnswer()[0].id(),
    accept: true,
  });
  expect('accepted, it is carried out', purses(), [held[0] - 40, held[1] + 40]);
  await pass(guest, host);
  expect(
    'and the host is told what was accepted',
    [host.told().at(-1)?.[0], host.lastNews().deal],
    ['Offers.accepted', { gold: 40, ours: true }]
  );

  // One sent back in answer to theirs: theirs is declined once it stands, and left alone if it can't be sent.
  await offerDeal(host, guest, { gold: 10 });
  await pass(host, guest);

  const put = guest.toAnswer()[0].id(),
    heard = guest.told().length;

  console.error = () => {};

  for (const bad of [
    { gold: 5000 },
    null,
    { gold: 10, swapped: true },
    { later: true },
  ]) {
    await offerDeal(guest, host, bad, put);
  }

  console.error = complain;
  expect(
    'one that can’t be sent back leaves theirs to be answered, and is said each time',
    [
      guest.toAnswer().map((offer) => offer.id()),
      (await guest.offers(host)).made,
      guest
        .told()
        .slice(heard)
        .map(([key]) => key),
    ],
    [[put], null, Array(4).fill('Offers.refused')]
  );
  await offerDeal(guest, host, { gold: 11 }, 'another');
  expect(
    'one that answers no offer of theirs declines none',
    [guest.toAnswer().length, (await guest.offers(host)).made?.deal],
    [1, { gold: 11, ours: true }]
  );
  await offerDeal(guest, host, { gold: 12 }, put);
  expect(
    'and one that can is in its place',
    [guest.toAnswer().length, (await guest.offers(host)).made?.deal],
    [0, { gold: 12, ours: true }]
  );
  await pass(guest, host);
  expect(
    'of which the host is told, and has it to answer',
    [host.told().at(-1)?.[0], host.shownDeal()],
    ['Offers.declined', { gold: 12, ours: false }]
  );
  await host.act({
    name: 'AnswerOffer',
    id: host.toAnswer()[0].id(),
    accept: false,
  });

  // In a save, waiting on the host's answer.
  await pass(host, guest);
  await offerPeace(guest, host);
  await pass(guest, host);
  receivers.get('save')!({ name: 'ours' });
  await until(() => host.count('saveGame') > 0, 'the save');
  expect(
    'a save has the offer',
    host.messages
      .find(({ channel }) => channel === 'saveGame')!
      .data.data.includes('"Offer"'),
    true
  );

  const directory = mkdtempSync(join(tmpdir(), 'offers-')),
    file = join(directory, 'save.json');

  writeFileSync(
    file,
    host.messages.find(({ channel }) => channel === 'saveGame')!.data.data
  );

  const [loaded, taken] = ['0', '1'].map((computer) =>
    spawnSync(process.execPath, [process.argv[1]], {
      encoding: 'utf8',
      env: { ...process.env, OFFERS_SAVE: file, OFFERS_COMPUTER: computer },
    })
  );

  rmSync(directory, { recursive: true });
  expect(
    'loaded with the guest away, whose seat is still theirs, it is theirs still, and can be accepted',
    loaded.stdout.trim().split('\n').at(-1),
    JSON.stringify([['PeaceTerm'], 'accepted', null])
  );
  expect(
    'loaded with their seat given to the computer, it can be answered, and has lapsed',
    taken.stdout.trim().split('\n').at(-1),
    JSON.stringify([null, 'lapsed', 'Offers.too-late'])
  );

  finish();
})().catch((error) => {
  failures.push(String(error?.stack ?? error));
  finish();
});
