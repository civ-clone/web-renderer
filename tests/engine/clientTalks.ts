// Talks with another player (#449), checked with a stub transport, the real `PlayerPatches` and an empty rule registry,
//  in which every negotiation is over at its first step: gold given or taken in the talks is sent once they are over,
//  as nothing else would send it (#492), whether the talks end or fail. Then, counted in microtasks (#503), when the
//  talks a Meet with Leader starts and those the hand-over starts settle for an action that waits for them. Last, a deal
//  accepted in the talks, and one that can't be carried out (#2133).

import AIClient from '@civ-clone/core-ai-client/AIClient';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import { DataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import { Gold } from '@civ-clone/civ1-city/Yields';
import Player from '@civ-clone/core-player/Player';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import Criterion from '@civ-clone/core-rule/Criterion';
import Deal from '@civ-clone/core-deal/Deal';
import Effect from '@civ-clone/core-rule/Effect';
import Meets from '@civ-clone/library-diplomacy/Rules/Unit/Meets';
import Initiate from '@civ-clone/core-diplomacy/Negotiation/Initiate';
import { ActionContext } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import handleOpenTalks from '@civ-clone/ui-worker-client/Client/actions/talks';
import Civilization from '@civ-clone/core-civilization/Civilization';
import MayOpenTalks from '@civ-clone/base-diplomacy/Rules/MayOpenTalks';
import OpenedTalks from '@civ-clone/base-diplomacy/OpenedTalks';
import {
  WorkerRules,
  currentWorkerRules,
  setWorkerRules,
} from '@civ-clone/ui-worker-client/workerRules';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import ProposeDeal from '@civ-clone/core-diplomacy/Negotiation/ProposeDeal';
import Step from '@civ-clone/core-diplomacy/Rules/Negotiation/Step';
import Term from '@civ-clone/core-deal/Term';
import TermCarriedOut from '@civ-clone/core-deal/Rules/TermCarriedOut';
import TermInRules from '@civ-clone/core-deal/Rules/TermInRules';
import TermValid from '@civ-clone/core-deal/Rules/TermValid';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import Income, { IncomePart } from '@civ-clone/core-treasury/Rules/Income';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import Talks, { TalksContext } from '@civ-clone/ui-worker-client/Client/Talks';
import Timeout from '@civ-clone/ui-worker-client/Error/Timeout';
import { stubView } from './lib/view';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';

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
    process.stderr.write('FAIL clientTalks: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const ours = new Player(),
  rival = new Player(),
  view = stubView(() => ours),
  treasury = new PlayerTreasury(ours, Gold),
  rules = new RuleRegistry(),
  sent: [string, any][] = [],
  transport = {
    send: (channel: string, data: unknown) => sent.push([channel, data]),
  },
  // Nothing here needs filtering: the treasury's only reference is to the player.
  dataFilter = (() => (object: any) =>
    object instanceof Player
      ? { '#ref': object.id() }
      : object) as unknown as DataFilter,
  patches = new PlayerPatches(
    transport as any,
    dataFilter,
    new ActionsState(),
    () => view
  ),
  // What each step does to our gold, standing in for a proposal resolved (`civ1-diplomacy`'s `give`), which raises no
  //  event.
  step: { onChoose: () => void } = { onChoose: () => {} },
  client = {
    chooseFromList: async (meta: any) => {
      step.onChoose();

      return meta.choices()[0].value();
    },
  },
  interactions = { register: (): void => {} },
  talks = new Talks({
    player: () => ours,
    clients: { getByPlayer: () => client },
    interactions,
    patches,
    rules,
    transport,
    turn: { value: () => 1 },
    units: { getByPlayer: () => [], getByTile: () => [] },
  } as unknown as TalksContext),
  treasuryPatches = (): any[] =>
    sent
      .filter(([channel]) => channel === 'gameDataPatch')
      .flatMap(([, patch]) => patch)
      .filter((patch: any) => treasury.id() in patch)
      .map(
        (patch: any) => patch[treasury.id()].value.objects[treasury.id()].value
      );

playerTreasuryRegistryInstance.register(treasury);
playerResearchRegistryInstance.register(new PlayerResearch(ours));

(async () => {
  treasury.add(100);

  // Tribute paid in the talks.
  step.onChoose = () => treasury.subtract(50);

  await talks.handleNegotiation(rival);

  expect(
    'gold paid in the talks is sent once they are over',
    treasuryPatches(),
    [50]
  );

  sent.splice(0);

  // Talks that change nothing send no treasury.
  step.onChoose = () => {};

  await talks.handleNegotiation(rival);

  expect('talks that change no gold send no treasury', treasuryPatches(), []);

  sent.splice(0);

  // An agreement made in the talks changes only what the treasury gains each turn (core-treasury's `Income`): it is sent.
  let agreed = 0;

  ruleRegistryInstance.register(
    new Income(
      new Effect((): IncomePart[] =>
        agreed === 0 ? [] : [{ source: 'agreements', value: agreed }]
      )
    )
  );
  step.onChoose = () => {
    agreed = 3;
  };

  await talks.handleNegotiation(rival);

  expect(
    'talks that change only what the treasury gains each turn send it',
    treasuryPatches().length,
    1
  );

  sent.splice(0);

  // Gold received, then the talks fail as they end: what changed is sent all the same.
  step.onChoose = () => treasury.add(25);
  interactions.register = () => {
    throw new Error('the talks fell through');
  };

  let thrown: unknown = null;

  try {
    await talks.handleNegotiation(rival);
  } catch (e) {
    thrown = e;
  }

  expect(
    'talks that fail still fail',
    (thrown as Error | null)?.message,
    'the talks fell through'
  );
  expect(
    'gold received in talks that failed is sent all the same',
    treasuryPatches(),
    [75]
  );

  sent.splice(0);

  // Talks a Meet with Leader started that fail don't fail the talks after them, or the actions that wait for them (#470).
  const logged = console.error;
  let pendingFailed = false;

  console.error = () => {};
  talks.meetWithLeader(rival);
  await talks.pending.catch(() => {
    pendingFailed = true;
  });
  console.error = logged;

  interactions.register = () => {};
  step.onChoose = () => treasury.add(5);
  talks.meetWithLeader(rival);
  await talks.pending;

  expect(
    'talks that failed leave the talks under way settled, and the next go ahead',
    [pendingFailed, talks.underWay, treasuryPatches()],
    [false, false, [100, 105]]
  );

  sent.splice(0);

  // A chooser that fails every time is not asked for ever: the talks end, and the UI is told (#470). Here it gives in
  //  after 20 tries, so that without the limit this ends, and fails, rather than hanging.
  let asked = 0;

  step.onChoose = () => {
    asked++;

    if (asked <= 20) {
      throw new Error('no answer');
    }
  };

  console.error = () => {};

  const givenUp = await talks.handleNegotiation(rival);

  console.error = logged;

  expect(
    'talks whose chooser fails every time end after a few tries, and say so',
    [
      asked,
      givenUp.terminated(),
      sent
        .filter(([channel]) => channel === 'workerError')
        .map(([, data]) => data.message),
    ],
    // Three rounds without a step (`maxStalledRounds`).
    [3, true, ['no answer']]
  );

  sent.splice(0);

  // One that is only slow, as a computer player that misses its 500 ms each time, ends the talks too, but nothing has
  //  gone wrong to say.
  asked = 0;
  step.onChoose = () => {
    asked++;

    throw new Timeout('too slow');
  };

  console.error = () => {};

  const timedOut = await talks.handleNegotiation(rival);

  console.error = logged;

  expect(
    'talks whose chooser only times out end after a few tries, unsaid',
    [
      asked,
      timedOut.terminated(),
      sent.filter(([channel]) => channel === 'workerError'),
    ],
    [3, true, []]
  );

  // Counted in microtasks from the call, with the negotiation, or the talks with the players met, over at once (#503):
  //  an action waits for `pending` before it offers its own talks, inside the hold on flushes, so a link more or less
  //  on the chain moves its patch and `actionHandled` with it (`clientHandleAction.ts`, `clientTurnHandover.ts`).
  let tick = 0,
    pumping = false;

  const timeline: string[] = [],
    record = (name: string) => timeline.push(`${name}@${tick}`),
    pump = (): void => {
      if (!pumping) {
        return;
      }

      tick++;

      if (tick > 50) {
        pumping = false;

        return;
      }

      queueMicrotask(pump);
    },
    counted = (start: (talks: Talks) => void): Promise<string[]> => {
      const chained = new Talks({
        player: () => ours,
        // No units of ours to look round as the turn is handed over.
        units: { getByPlayer: () => [] },
      } as unknown as TalksContext);

      Object.assign(chained, {
        handleNegotiation: async (): Promise<string> => {
          record('handleNegotiation');

          return 'the negotiation';
        },
        talkToPlayersMet: async (): Promise<void> => {
          record('talkToPlayersMet');
        },
      });

      timeline.splice(0);
      tick = 0;
      pumping = true;
      queueMicrotask(pump);

      start(chained);
      chained.pending.then((value) =>
        record(`pending settled(${String(value)})`)
      );

      return new Promise((resolve) =>
        setTimeout(() => {
          pumping = false;
          resolve(timeline.splice(0));
        })
      );
    };

  expect(
    "a Meet with Leader's talks are over, with nothing, for what waits for them on the 5th microtask",
    await counted((chained) => chained.meetWithLeader(rival)),
    ['handleNegotiation@1', 'pending settled(undefined)@5']
  );
  expect(
    "the hand-over's talks are over, with nothing, for what waits for them on the 5th microtask",
    await counted((chained) => chained.handOver()),
    ['talkToPlayersMet@1', 'pending settled(undefined)@5']
  );

  // Who is met as the turn is handed over (#733): the players the rules have our units meet where they stand, each
  //  talked to once, and not those whose units are only next door, who are met by a unit that has moved.
  {
    const added = new Player(),
      meetingRules = new RuleRegistry(),
      // Two of our units, each beside the same unit of `rival`'s and one of our own.
      neighbour = { owners: [rival, ours] },
      unit = () => ({
        player: () => ours,
        tile: () => ({ getNeighbours: () => [neighbour] }),
      }),
      talkedTo: Player[] = [],
      // Those played by somebody (#162), and what plays everybody else: a computer player's client.
      people: Set<Player> = new Set(),
      computer = Object.create(AIClient.prototype),
      meeting = new Talks({
        player: () => ours,
        clients: {
          getByPlayer: (player: Player) =>
            people.has(player) ? client : computer,
        },
        interactions: { getByPlayers: () => [], register: (): void => {} },
        patches,
        rules: meetingRules,
        transport,
        turn: { value: () => 1 },
        units: {
          getByPlayer: (player: Player) =>
            player === ours ? [unit(), unit()] : [],
          getByTile: (tile: typeof neighbour) =>
            tile.owners.map((owner) => ({ player: () => owner })),
        },
      } as unknown as TalksContext),
      who = (): string[] =>
        talkedTo
          .splice(0)
          .map((player) =>
            player === rival ? 'rival' : player === added ? 'added' : 'another'
          );

    Object.assign(meeting, {
      handleNegotiation: async (player: Player): Promise<void> => {
        talkedTo.push(player);
      },
    });

    meeting.handOver();
    await meeting.pending;

    expect(
      'with no rule that adds anyone, nobody is talked to as the turn starts, whoever is next door',
      who(),
      []
    );

    meetingRules.register(new Meets(new Effect((): Player[] => [added, ours])));

    meeting.handOver();
    await meeting.pending;

    expect(
      'the players the rules add are talked to as the turn starts, once, and never ourselves',
      who(),
      ['added']
    );

    meeting.meetNeighboursOf(unit() as any);
    await meeting.talkToPlayersMet();

    expect(
      'a unit that has moved meets those next door and those the rules add',
      who(),
      ['rival', 'added']
    );

    // Talks are a computer player's script: with another person they would hold both up (#162).
    people.add(rival);

    meeting.meetNeighboursOf(unit() as any);

    expect(
      'another person met is not talked to, and whoever else was met still is',
      [await meeting.talkToPlayersMet(), who()],
      [[added], ['added']]
    );
  }

  // A deal accepted in the talks (#2133): carried out, or, if it can't be by then, recorded as lapsed rather than
  //  accepted, with nothing given, and the talks end without its being put again.
  {
    class Favour extends Term {}

    const held = async (
      canBeGiven: boolean
    ): Promise<{ given: number; steps: string[] }> => {
      const dealRules = new RuleRegistry();
      let given = 0;

      dealRules.register(
        new TermInRules(new Effect((): boolean => true)),
        new TermValid(new Effect((): boolean => canBeGiven)),
        new TermCarriedOut(
          new Effect((): void => {
            given++;
          })
        ),
        new Step(
          new Criterion(
            (negotiation: Negotiation): boolean =>
              negotiation.lastInteraction() instanceof Initiate
          ),
          new Effect(
            (negotiation: Negotiation) =>
              new ProposeDeal(
                new Deal(ours, rival, new Favour(rival, ours)),
                ours,
                negotiation,
                {},
                dealRules
              )
          )
        ),
        new Step(
          new Criterion(
            (negotiation: Negotiation): boolean =>
              negotiation.lastInteraction() instanceof ProposeDeal
          ),
          new Effect(
            (negotiation: Negotiation) =>
              new Accept(
                rival,
                negotiation.lastInteraction() as ProposeDeal,
                dealRules
              )
          )
        )
      );

      const negotiation = await new Talks({
        player: () => ours,
        clients: {
          getByPlayer: () => ({
            chooseFromList: async (meta: any) => meta.choices()[0].value(),
          }),
        },
        interactions: { register: (): void => {} },
        patches,
        rules: dealRules,
        transport,
        turn: { value: () => 1 },
        units: { getByPlayer: () => [], getByTile: () => [] },
      } as unknown as TalksContext).handleNegotiation(rival);

      return {
        given,
        steps: negotiation
          .interactions()
          .map((action: object) => action.constructor.name),
      };
    };

    expect('a deal accepted is carried out, once', await held(true), {
      given: 1,
      steps: ['Initiate', 'ProposeDeal', 'Accept', 'Terminate'],
    });
    expect(
      "a deal accepted that can't be carried out lapses, with nothing given, and isn't put again",
      await held(false),
      { given: 0, steps: ['Initiate', 'ProposeDeal', 'Lapsed', 'Terminate'] }
    );
  }

  // Talks the player opens: refused, and said so, unless a rule set or an add-on's rule (`MayOpenTalks`) allows them. An
  //  add-on's are of a kind of their own, with the player first, so the rule set can tell them from its own meetings.
  {
    class Roman extends Civilization {}

    rival.setCivilization(new Roman());

    const opening = async (
      workerRules: WorkerRules | null,
      ...answers: boolean[]
    ): Promise<unknown> => {
      const openRules = new RuleRegistry(),
        held: Negotiation[] = [],
        notices: string[] = [],
        before = currentWorkerRules();

      openRules.register(
        ...answers.map(
          (answer) =>
            new MayOpenTalks(
              new Effect((player: Player, other: Player): boolean => {
                return player === ours && other === rival && answer;
              })
            )
        )
      );
      setWorkerRules(workerRules as WorkerRules);

      const opener = new Talks({
        player: () => ours,
        clients: { getByPlayer: () => client },
        interactions: {
          register: (negotiation: Negotiation) => held.push(negotiation),
        },
        notifier: {
          notify: (notice: any) => notices.push(notice.key()),
        },
        patches,
        rules: openRules,
        transport,
        turn: { value: () => 1 },
        units: { getByPlayer: () => [], getByTile: () => [] },
      } as unknown as TalksContext);

      step.onChoose = () => {};
      // As the report's button asks.
      await handleOpenTalks(
        {
          hasMet: () => true,
          player: () => ours,
          players: { entries: () => [ours, rival] },
          talks: opener,
        } as unknown as ActionContext,
        {
          civilization: 'Roman',
        }
      );
      setWorkerRules(before as WorkerRules);

      return [
        notices.length,
        held.map((negotiation) => [
          negotiation.constructor === OpenedTalks,
          negotiation.initiator() === ours,
        ]),
      ];
    };

    expect(
      'talks the player opens are refused with no rule for them',
      await opening(null),
      [1, []]
    );
    expect(
      'an add-on’s rule lets them, as talks of a kind of their own',
      await opening({} as WorkerRules, true),
      [0, [[true, true]]]
    );
    expect(
      'but not where another of its rules says no',
      await opening({} as WorkerRules, true, false),
      [1, []]
    );
    expect(
      'a rule set that lets them has its own kind of meeting',
      await opening({ mayOpenTalks: () => true } as unknown as WorkerRules),
      [0, [[false, true]]]
    );
    expect(
      'whatever an add-on’s rule says',
      await opening(
        { mayOpenTalks: () => true } as unknown as WorkerRules,
        true
      ),
      [0, [[false, true]]]
    );
    expect(
      'one that doesn’t let them with this player leaves it to the add-on, in talks of its kind',
      await opening(
        { mayOpenTalks: () => false } as unknown as WorkerRules,
        true
      ),
      [0, [[true, true]]]
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientTalks (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS clientTalks (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL clientTalks: ${error?.stack ?? error}\n`);
  process.exit(1);
});
