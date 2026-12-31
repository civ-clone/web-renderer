// Talks under Civ2's rules (M2d, #1007), through the client's own `Talks` with the civ2 set loaded and a computer player
//  answering as it does in a game (simple-ai-client): talks the person opens from the Foreign Advisor (`OpenTalks`), led
//  by the person, whose menu is civ2-diplomacy's at each treaty level (`diplo_proposal_menu`), with the favours and the
//  gifts among it; maps shared; a gift of gold given; and an audience a computer player asks for
//  (`civ2-diplomacy:audience-due`), held at the next hand-over, led by the computer player.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import mayNegotiate from '@civ-clone/library-diplomacy/lib/mayNegotiate';
import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Aztec,
  Babylonian,
  Celtic,
  Chinese,
  Egyptian,
  Greek,
  Japanese,
  Mongol,
  Roman,
  Zulu,
} from '@civ-clone/civ2-civilization/Civilizations';
import {
  AGGRESSOR,
  AGGRESSOR_LONG,
  CHANGED_THIS_TURN,
  HOSTILE_INTENT,
  WAR_THIS_TURN,
  clearBoth,
} from '@civ-clone/civ2-diplomacy/lib/flags';
import Civilization from '@civ-clone/core-civilization/Civilization';
import {
  AlexanderTheGreat,
  JuliusCaesar,
  Shaka,
} from '@civ-clone/civ2-civilization/Leaders';
import { Fundamentalism } from '@civ-clone/civ2-government/Governments';
import PlayerTradeRates from '@civ-clone/core-trade-rate/PlayerTradeRates';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import leaderTitleData from '@civ-clone/ui-rules-civ2/AdditionalData/leaderTitle';
import {
  limitedRates,
  maxRates,
} from '@civ-clone/ui-rules-civ2/AdditionalData/tradeRates';
import {
  cancelAlliance,
  declareWar,
  makeAlliance,
  makeCeasefire,
  makePeace,
} from '@civ-clone/base-diplomacy/lib/declareWar';
import Added from '@civ-clone/core-player/Rules/Added';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/library-city/Yields';
import { Grassland } from '@civ-clone/civ2-world/Terrains';
import { MapMaking } from '@civ-clone/civ2-science/Advances';
import JoinWar from '@civ-clone/library-diplomacy/Proposals/JoinWar';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Talks, {
  TalksContext,
  registerTalkEvents,
} from '@civ-clone/ui-worker-client/Client/Talks';
import { askAudience } from '@civ-clone/civ2-diplomacy/lib/audiences';
import ConductsDiplomacy from '@civ-clone/civ2-diplomacy/Rules/ConductsDiplomacy';
import Terminate from '@civ-clone/core-diplomacy/Negotiation/Terminate';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import World from '@civ-clone/core-world/World';
import { attitude } from '@civ-clone/civ2-diplomacy/lib/relations';
import { currentWorkerRules } from '@civ-clone/ui-worker-client/workerRules';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import handleOpenTalks from '@civ-clone/ui-worker-client/Client/actions/talks';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { makeCityState } from '@civ-clone/base-city-state/cityStateOf';
import makeContact from '@civ-clone/base-diplomacy-interaction-contact/makeContact';
import { patience } from '@civ-clone/base-diplomacy/lib/patience';
import { registerCityStates } from '@civ-clone/base-city-state/registerCityStates';
import { registerRelations } from '@civ-clone/city-states-civ2/registerRelations';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stubView } from './lib/view';
import { talksGroup } from '@civ-clone/ui-client/lib/talksMenu';
import { DIALOGUE } from '@civ-clone/civ2-diplomacy/lib/talks';
import Effect from '@civ-clone/core-rule/Effect';
import Denunciation from '@civ-clone/civ2-diplomacy/Dialogues/Denunciation';
import Dialogue from '@civ-clone/core-diplomacy/Negotiation/Dialogue';
import { reconstituteData } from '@civ-clone/core-data-client/reconstituteData';
import { standalone } from '@civ-clone/ui-worker-client/Client/refs';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { interactionLabel } from '@civ-clone/ui-client/lib/interactionLabels';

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
    process.stderr.write('FAIL civ2Talks: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The class names the UI keys a choice on, as `instanceOf` reads them from a choice sent (`__`).
const inheritance = (object: object): string[] => {
  const names: string[] = [];

  for (
    let prototype = Object.getPrototypeOf(object);
    prototype !== null && prototype !== Object.prototype;
    prototype = Object.getPrototypeOf(prototype)
  ) {
    names.push(prototype.constructor.name);
  }

  return names;
};

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(30, 30, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    add = (): Player => {
      const player = new Player(defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = add(),
    them = add(),
    third = add();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();

  [us, them, third].forEach((player, index) => {
    player.setCivilization([new Roman(), new Greek(), new Zulu()][index]!);
    defaultGame.rules.process(Added, player);
  });

  expect(
    'the civ2 set’s worker rules let a person open talks and name the audience event',
    [
      typeof currentWorkerRules()?.mayOpenTalks,
      currentWorkerRules()?.audienceEvents,
    ],
    ['function', ['civ2-diplomacy:audience-due']]
  );

  // The person: proposes `target` once, if the menu offers it, and leaves; turns down what the computer player asks.
  let target: ((step: any) => boolean) | null = null,
    receives = false;
  const menus: string[][] = [],
    said: string[] = [],
    person = Object.assign(Object.create(Client.prototype), {
      player: () => us,
      chooseFromList: async (meta: any) => {
        const choices = meta.choices().map((choice: any) => choice.value());

        if (meta.key() !== 'negotiation.next-step') {
          said.push(`list ${meta.key()}`);

          return choices[0];
        }

        const leave = choices.find((step: any) => step instanceof Terminate);

        // The menu: the step that offers leaving, with the proposals.
        if (leave !== undefined && choices.length > 1) {
          menus.push(choices.map((step: any) => step.constructor.name));

          const proposal = target === null ? undefined : choices.find(target);

          target = null;

          const step = proposal ?? leave;

          said.push(step.constructor.name);

          return step;
        }

        // An answer: what costs nothing is first (#674), so the last, a refusal, keeps the treaty where it is. With
        //  `receives`, an emissary is let in, once.
        const step = choices[receives ? 0 : choices.length - 1];

        receives = false;

        said.push(`answer ${step.constructor.name}`);

        return step;
      },
    }),
    computers = new Map<Player, SimpleAIClient>(
      [them, third].map((player) => [player, new SimpleAIClient(player)])
    ),
    clientOf = (player: Player) =>
      player === us ? person : computers.get(player)!;

  defaultGame.clients.register(person, ...computers.values());

  // M2d's other worker data under Civ2's rules: the maximum rates a person may set (60% each under Despotism, 80% under
  //  Fundamentalism), the research Fundamentalism limits at the split (50%), and the leader's title.
  us.civilization().setLeader(new JuliusCaesar());

  const rates = defaultGame.playerTradeRates.getByPlayer(us),
    playerGovernment = defaultGame.playerGovernments.getByPlayer(us),
    rateData = () => [
      maxRates().data(rates),
      limitedRates().data(rates),
      leaderTitleData().data(us.civilization()),
    ];

  expect(
    'under Despotism, each rate at most 60%, none limited, and the leader a tyrant',
    rateData(),
    [{ Luxuries: 60, Research: 60, Tax: 60 }, {}, 'LeaderTitle.civ2.Despotism']
  );

  const despotism = playerGovernment.current()!;

  playerGovernment.set(new Fundamentalism());

  expect(
    'under Fundamentalism, each at most 80%, research limited to 50% at the split, and the leader’s title its own',
    rateData(),
    [
      { Luxuries: 80, Research: 80, Tax: 80 },
      { Research: 50 },
      'LeaderTitle.civ2.Fundamentalism',
    ]
  );

  playerGovernment.set(despotism);

  expect(
    'and the rules-civ2 data is sent with the rates and with every civilization',
    [
      additionalDataRegistryInstance
        .getByType(PlayerTradeRates)
        .map((data) => data.key())
        .filter((key) => ['maxRates', 'limitedRates'].includes(key)),
      additionalDataRegistryInstance
        .getByType(Civilization)
        .map((data) => data.key())
        .includes('leaderTitle'),
    ],
    [['maxRates', 'limitedRates'], true]
  );

  // Another computer player to talk to, in contact with the person.
  const computerPlayer = (CivilizationType: new () => Civilization): Player => {
    const player = add(),
      [LeaderType] = defaultGame.leaders.getByCivilization(CivilizationType);

    player.setCivilization(new CivilizationType());

    // Led, as every player in a game is, so the talks can name the leader (#1948).
    if (LeaderType !== undefined) {
      player.civilization().setLeader(new LeaderType());
    }

    // Added once the rules are in, as a player joining a game is.
    if (defaultGame.playerResearch.getBy('player', player).length === 0) {
      defaultGame.rules.process(Added, player);
    }

    computers.set(player, new SimpleAIClient(player));
    defaultGame.clients.register(computers.get(player)!);
    makeContact(
      defaultGame.interactions,
      us,
      player,
      defaultGame.rules,
      defaultGame.turn
    );

    return player;
  };

  const dependencies: any = {
      clientRegistry: defaultGame.clients,
      interactionRegistry: defaultGame.interactions,
      ruleRegistry: defaultGame.rules,
      turn: defaultGame.turn,
    },
    negotiations: Negotiation[] = [],
    notices: string[] = [],
    talks = new Talks({
      player: () => us,
      clients: { getByPlayer: clientOf },
      interactions: {
        register: (...interactions: any[]) => {
          negotiations.push(
            ...interactions.filter(
              (interaction) => interaction instanceof Negotiation
            )
          );

          return defaultGame.interactions.register(...interactions);
        },
        getByPlayers: (...players: Player[]) =>
          defaultGame.interactions.getByPlayers(...players),
      },
      patches: {
        playerState: () => null,
        playerStateChanged: () => {},
        flush: () => {},
      },
      rules: defaultGame.rules,
      transport: { send: () => {} },
      turn: defaultGame.turn,
      units: { getByPlayer: () => [], getByTile: () => [] },
      players: defaultGame.players,
      notifier: {
        notify: (notification: any) => notices.push(notification.key()),
      },
    } as unknown as TalksContext),
    actionContext: any = {
      player: () => us,
      players: defaultGame.players,
      hasMet: (player: Player) => player !== us,
      interactions: defaultGame.interactions,
      rules: defaultGame.rules,
      turn: defaultGame.turn,
      talks,
    },
    // A fresh turn, as a person comes back to talk: the turn-start rules, patience spent on neither side, and a warm
    //  computer player, so the menu and the answers aren't cut short by the last meeting.
    freshTurn = (computer: Player = them, feeling: number = 20): void => {
      defaultGame.turn.set(defaultGame.turn.value() + 3);
      defaultGame.rules.process(TurnStart, computer);
      defaultGame.rules.process(TurnStart, us);
      // As civ2-diplomacy's own signing leaves them: a treaty made or a war declared here goes straight to
      //  base-diplomacy, which leaves the original's marks of who started a war (`diplo_ai_meet_player` ends a meeting
      //  with an aggressor at once).
      clearBoth(
        dependencies,
        us,
        computer,
        AGGRESSOR |
          AGGRESSOR_LONG |
          WAR_THIS_TURN |
          HOSTILE_INTENT |
          CHANGED_THIS_TURN
      );
      patience(dependencies, computer, us).reset();
      patience(dependencies, us, computer).reset();
      attitude(dependencies).set(computer, us, feeling);
    },
    openTalks = async (computer: Player = them): Promise<Negotiation> => {
      menus.length = 0;
      said.length = 0;

      await handleOpenTalks(actionContext, {
        civilization: computer.civilization().sourceClass().name,
      });

      return negotiations[negotiations.length - 1]!;
    };

  expect(
    'without contact, a person may not open talks, and is told so',
    [
      currentWorkerRules()!.mayOpenTalks!(us, them, dependencies),
      await handleOpenTalks(actionContext, { civilization: 'Greek' }),
      negotiations.length,
      notices.splice(0),
    ],
    [false, false, 0, ['Talks.refused']]
  );

  // Rules under which nobody talks just after a war begins (Civ3's) have that said instead.
  const rulesNow = currentWorkerRules()!;

  rulesNow.tooSoonToTalk = (player, other) => player === us && other === them;
  await handleOpenTalks(actionContext, { civilization: 'Greek' });
  delete rulesNow.tooSoonToTalk;
  expect(
    'and is told if it is only too soon',
    [negotiations.length, notices.splice(0)],
    [0, ['Talks.too-soon']]
  );

  makeContact(
    defaultGame.interactions,
    us,
    them,
    defaultGame.rules,
    defaultGame.turn
  );
  makeContact(
    defaultGame.interactions,
    us,
    third,
    defaultGame.rules,
    defaultGame.turn
  );

  expect(
    'in contact, a person may open talks with a computer player, but a computer player not with a person, nor a person with itself',
    [
      currentWorkerRules()!.mayOpenTalks!(us, them, dependencies),
      currentWorkerRules()!.mayOpenTalks!(them, us, dependencies),
      currentWorkerRules()!.mayOpenTalks!(us, us, dependencies),
    ],
    [true, false, false]
  );

  // As City states has it. Its rule goes again, for the talks below.
  const holdsNone = new ConductsDiplomacy(
    new Effect((one: Player, other: Player): boolean =>
      [one, other].every((player) => player !== them)
    )
  );

  defaultGame.rules.register(holdsNone);
  expect(
    'nor with one Civilization II’s rules hold no talks with, whatever contact they have',
    currentWorkerRules()!.mayOpenTalks!(us, them, dependencies),
    false
  );
  defaultGame.rules.unregister(holdsNone);

  // The menu at each treaty level: civ2-diplomacy's `diplo_proposal_menu`.
  const firstLevel = (menu: string[]): string[] =>
      menu.filter(
        (name) =>
          !['ExchangeKnowledge', 'JoinWar', 'ShareMaps', 'Gift'].includes(name)
      ),
    levels: [string, new () => Civilization, (computer: Player) => void][] = [
      ['contact', Babylonian, () => {}],
      ['war', Egyptian, (computer) => declareWar(dependencies, us, computer)],
      [
        'ceasefire',
        Aztec,
        (computer) => makeCeasefire(dependencies, us, computer),
      ],
      ['peace', Chinese, (computer) => makePeace(dependencies, us, computer)],
      [
        'alliance',
        Celtic,
        (computer) => makeAlliance(dependencies, us, computer),
      ],
    ],
    menuAt: { [level: string]: string[] } = {},
    computerAt: { [level: string]: Player } = {},
    stepName = (step: any): string =>
      `${step.constructor.name}${
        typeof step.proposal === 'function'
          ? `(${step.proposal().constructor.name})`
          : ''
      }:${step.by() === us ? 'P' : 'C'}`;

  let warSteps: string[] = [];
  let warGreeting = '';
  const // Neither warm nor cold, so the computer player has nothing of its own to raise but at war.
    feeling = 50;

  for (const [level, CivilizationType, setUp] of levels) {
    const computer = computerPlayer(CivilizationType);

    computerAt[level] = computer;

    setUp(computer);
    freshTurn(computer, feeling);

    const negotiation = await openTalks(computer);

    menuAt[level] = menus[0] ?? [];

    if (level === 'war') {
      warSteps = negotiation.interactions().map(stepName);
      warGreeting =
        (
          negotiation.interactions()[2] as Partial<Dialogue> | undefined
        )?.key?.() ?? '';
    }

    expect(
      `at ${level}, the talks the person opens are led by the person, and end`,
      [negotiation.initiator() === us, negotiation.terminated()],
      [true, true]
    );
  }

  expect(
    'the menu’s first level at each treaty level, as the original’s: peace offered without a peace, an alliance at peace, tribute and withdrawal below an alliance, an ally’s help and an end to the alliance with one; at war the computer player offers a ceasefire first, and a refusal ends the talks',
    Object.fromEntries(
      Object.entries(menuAt).map(([level, menu]) => [level, firstLevel(menu)])
    ),
    {
      contact: ['OfferPeace', 'DemandTribute', 'Terminate'],
      war: [],
      ceasefire: ['OfferPeace', 'DemandTribute', 'Terminate'],
      peace: [
        'ProposeAlliance',
        'DemandTribute',
        'DemandWithdrawal',
        'Terminate',
      ],
      alliance: ['AskAlly', 'CancelAlliance', 'Terminate'],
    }
  );

  expect(
    'the favours are offered wherever the menu is: war on each other civilization, and sharing maps',
    Object.entries(menuAt)
      .filter(([level]) => level !== 'war')
      .map(([, menu]) => [
        menu.includes('JoinWar'),
        menu.filter((name) => name === 'ShareMaps').length,
      ]),
    [
      [true, 1],
      [true, 1],
      [true, 1],
      [true, 1],
    ]
  );
  expect(
    'at war, the greeting is one of the four greetings',
    /^civ2\.greeting(-vendetta)?\.[0-3]$/.test(warGreeting),
    true
  );
  expect(
    'at war, the person is greeted, asked to answer the ceasefire offered, then hears the war go on',
    warSteps,
    [
      'Initiate:P',
      'Accept(Initiate):C',
      // Its greeting (#1938).
      'Dialogue:C',
      'Acknowledge(Dialogue):P',
      'OfferCeasefire:C',
      'Decline(OfferCeasefire):P',
      'Dialogue:C',
      'Acknowledge(Dialogue):P',
      'Terminate:C',
    ]
  );

  // Gold to give: the gift picker.
  const treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold);

  treasury.add(200 - treasury.value());
  freshTurn();
  await openTalks();

  const gifts = menus[0]!.filter((name) => name === 'Gift');

  expect(
    'with gold in the treasury, the gift picker has gifts of gold, under the gifts (`talksGroup`), the favours under the favours',
    [
      gifts.length > 0,
      negotiations[negotiations.length - 1]!.interactions().length > 0,
    ],
    [true, true]
  );

  // Every gift and favour offered as a step: grouped by the class names the UI reads.
  freshTurn();
  target = (step: any) =>
    step.constructor.name === 'Gift' && step.kind() === 'gold';

  const goldBefore = treasury.value(),
    giftTalks = await openTalks(),
    given = giftTalks
      .interactions()
      .find(
        (step: any) => step.constructor.name === 'Gift' && step.by() === us
      ) as any;

  expect(
    'a gift of gold chosen from the picker is given: our gold goes down by the amount, and the computer player answers it',
    [
      given !== undefined,
      goldBefore - treasury.value() === given?.gift().value(),
      giftTalks
        .interactions()
        .some(
          (step: any) =>
            typeof step.proposal === 'function' && step.proposal() === given
        ),
    ],
    [true, true, true]
  );

  expect(
    'a gift is in the gifts’ list and an exchange, a war and maps in the favours’, as the windows group them',
    [
      talksGroup({ __: inheritance(given ?? {}) } as any),
      ...['ExchangeKnowledge', 'JoinWar', 'ShareMaps'].map((name) =>
        talksGroup({ __: [name] } as any)
      ),
      talksGroup({ __: ['OfferPeace'] } as any),
    ],
    ['gift', 'favour', 'favour', 'favour', null]
  );

  // Maps shared: allied, warm, and both knowing Map Making (`diplomacy.cpp:2397`).
  [us, them].forEach((player) => {
    const research = defaultGame.playerResearch.getByPlayer(player);

    if (!research.completed(MapMaking)) {
      research.addAdvance(MapMaking);
    }
  });

  let mapsShared: Player[] | null = null;
  const sharedListener = (person: Player, computer: Player): void => {
    mapsShared = [person, computer];
  };

  engine.on('civ2-diplomacy:maps-shared', sharedListener);

  const allied = computerAt.alliance!;

  [allied].forEach((player) => {
    const research = defaultGame.playerResearch.getByPlayer(player);

    if (!research.completed(MapMaking)) {
      research.addAdvance(MapMaking);
    }
  });

  freshTurn(allied, 20);
  target = (step: any) => step.constructor.name === 'ShareMaps';

  const mapTalks = await openTalks(allied);

  engine.off('civ2-diplomacy:maps-shared', sharedListener);

  expect(
    'allied, warm and both knowing Map Making, the person proposes to share maps, the computer player accepts, and the maps are shared',
    [
      said.includes('ShareMaps'),
      mapTalks
        .interactions()
        .some(
          (step: any) =>
            step.constructor.name === 'Accept' &&
            step.proposal().constructor.name === 'ShareMaps'
        ),
      mapsShared === null
        ? null
        : (mapsShared as Player[]).map((player) => player === us),
    ],
    [true, true, [true, false]]
  );

  // The computer player's audience (`civ2-diplomacy:audience-due`): heard at the next hand-over, once however often it
  //  is asked for, and led by the computer player.

  const dispose = registerTalkEvents(engine, {
      view: stubView(() => us),
      talks,
      automation: { enabled: false } as any,
      isPerson: () => false,
      transport: { send: () => {} } as any,
    }),
    before = negotiations.length;

  freshTurn();
  menus.length = 0;
  said.length = 0;

  engine.emit('civ2-diplomacy:audience-due', them, us);
  engine.emit('civ2-diplomacy:audience-due', them, us);
  // Not ours: another player's audience.
  engine.emit('civ2-diplomacy:audience-due', them, third);

  expect(
    'an audience asked for isn’t held at once',
    negotiations.length,
    before
  );

  talks.handOver();
  await talks.pending;
  dispose();

  // Those with `them`: a computer player whose audience earlier in the game was never held is owed it still, and is
  //  heard at this hand-over too, as the game keeps it (#1850).
  const audiences = negotiations
    .slice(before)
    .filter((negotiation) => negotiation.players().includes(them));

  expect(
    'the hand-over holds it, once, led by the computer player, who asks to be received',
    [
      audiences.length,
      audiences[0]?.initiator() === them,
      audiences[0]?.interactions()[0]?.constructor.name,
      audiences[0]?.terminated(),
    ],
    [1, true, 'Initiate', true]
  );

  // The hand-over holds the audiences before the talks with players met on the way (#1788): a computer player just heard
  //  isn't talked to again at a border, as the rules space the meetings.
  expect(
    'no border meeting straight after an audience with the same computer player',
    mayNegotiate(
      them,
      us,
      defaultGame.rules,
      defaultGame.interactions,
      defaultGame.turn
    ),
    false
  );

  // Not with a computer player no longer in contact or in the game, nor while
  //  automation plays the turn (its computer player does its own talking).
  const stranger = computerPlayer(Egyptian),
    count = (): number => negotiations.length;

  defaultGame.interactions
    .getByPlayers(us, stranger)
    .filter((interaction) => interaction.constructor.name === 'Contact')
    .forEach((contact) => defaultGame.interactions.unregister(contact));

  let held = count();

  freshTurn();
  talks.audienceDue(stranger);
  await talks.holdAudiences();

  expect(
    'no audience with a computer player out of contact',
    count() - held,
    0
  );

  // Nor one who asked before a person took its seat, as a saved game may have it.
  const seated = computerPlayer(Aztec);

  computers.set(seated, new Client(seated) as SimpleAIClient);
  held = count();
  freshTurn();
  talks.audienceDue(seated);
  await talks.holdAudiences();

  expect('no audience with a person', count() - held, 0);

  // Asked for while automation plays the turn, twice: kept, once, for the first hand-over the person plays.
  const automated = registerTalkEvents(engine, {
    view: stubView(() => us),
    talks,
    automation: { enabled: true } as any,
    isPerson: () => false,
    transport: { send: () => {} } as any,
  });

  held = count();
  engine.emit('civ2-diplomacy:audience-due', them, us);
  engine.emit('civ2-diplomacy:audience-due', them, us);
  automated();
  freshTurn();
  talks.handOver();
  await talks.pending;

  expect(
    'one asked for under automation is kept, once, for the next hand-over',
    count() - held,
    1
  );

  // Two requests for the same talks open them once.
  held = count();
  freshTurn();
  talks.openTalks(them);
  talks.openTalks(them);
  await talks.pending;

  expect('talks asked for twice open once', count() - held, 1);

  // An audience asked for, which civ2-diplomacy keeps in the treaty flags (#1850): the hand-over holds it, once, from
  //  what the game keeps (`audiencesWaiting`), whether or not the page heard it asked for (as after a load, it didn't).
  held = count();
  askAudience(dependencies, them, us, null);
  // And heard of by event as well, as in a game the page has followed: still held once.
  talks.audienceDue(them);

  const waitingBefore = currentWorkerRules()?.audiencesWaiting?.(us) ?? [];

  freshTurn();
  talks.handOver();
  await talks.pending;

  const heldAfterLoad = count() - held;

  freshTurn();
  talks.handOver();
  await talks.pending;

  expect(
    'an audience kept by the game is held at the next hand-over, once',
    [
      waitingBefore.map((player) => player === them),
      heldAfterLoad,
      count() - held,
      currentWorkerRules()?.audiencesWaiting?.(us) ?? [],
    ],
    [[true], 1, 1, []]
  );

  // A war the person declares, through the registered rules: the victim's ally joins it quietly, which is told as an
  //  ally joining (`civ2-diplomacy:ally-joins-war`), not as a war declared on the person as well.
  const victim = computerPlayer(Japanese),
    victimsAlly = computerPlayer(Mongol),
    warsOn: [Player, Player][] = [],
    joined: [Player, Player, Player][] = [],
    warOn = (by: Player, against: Player): void => {
      warsOn.push([by, against]);
    },
    joins = (ally: Player, by: Player, against: Player): void => {
      joined.push([ally, by, against]);
    };

  makeAlliance(dependencies, victim, victimsAlly);
  freshTurn(victim);
  engine.on('civ2:war-on', warOn);
  engine.on('civ2-diplomacy:ally-joins-war', joins);
  declareWar(dependencies, us, victim);
  engine.off('civ2:war-on', warOn);
  engine.off('civ2-diplomacy:ally-joins-war', joins);

  expect(
    'the person’s war is told, and the victim’s ally joining it once, as that',
    [
      warsOn.map(([by, against]) => [by === us, against === victim]),
      joined.map(([ally, by, against]) => [
        ally === victimsAlly,
        by === us,
        against === victim,
      ]),
    ],
    [[[true, true]], [[true, true, true]]]
  );

  // Every step of every meeting above is worded: none falls back to its class name.
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../ui/lib/strings');
  // The civilizations' and leaders' names: Civilization's, then Civilization II's own, as a Civ2 game loads them. The
  //  computer players are led, as in a game, so their leaders' names render.
  them.civilization().setLeader(new AlexanderTheGreat());
  third.civilization().setLeader(new Shaka());
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ2-civilization/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ2-diplomacy/en');

  // Each step as the page is sent it (`ChoicePrompt`'s `standalone`), so its players carry their civilization and
  //  leader and every interpolation renders (#1948).
  const plain = (step: any): any =>
      reconstituteData(step.toPlainObject(standalone)),
    // A label that fell back to its class name or to nothing, or with a placeholder left in it or one that rendered
    //  empty (a doubled space, or a space before a full stop).
    unworded = (label: string, value: any): boolean =>
      label === value._ ||
      label === '' ||
      label.includes('{{') ||
      label.includes('  ') ||
      label.includes(' .') ||
      /\$t\(/.test(label),
    words = [
      ...new Set(
        [
          ...negotiations.flatMap((negotiation) => negotiation.interactions()),
          // Each of the emissary's greetings and welcomes, said or not above (#1938).
          ...[
            ...['greeting', 'greeting-vendetta'].flatMap((kind) =>
              [0, 1, 2, 3].map((n) => `${kind}.${n}`)
            ),
            ...['welcome', 'howdy', 'attitude'].flatMap((kind) =>
              ['', '-peace', '-ally'].map((treaty) => `${kind}${treaty}`)
            ),
            'impatient',
            'impatient-ally',
          ].map(
            (key) =>
              new Dialogue(
                them,
                `civ2.${key}`,
                negotiations[0],
                defaultGame.rules
              )
          ),
          // Out of patience (#1943), and nuclear weapons after the greeting (#1945), by civ2-diplomacy's own keys.
          ...[
            DIALOGUE.patience,
            DIALOGUE.patienceAlly,
            DIALOGUE.nuclearWeapons,
            `${DIALOGUE.yourNukes}.1`,
            `${DIALOGUE.yourNukes}.2`,
          ].map(
            (key) => new Dialogue(them, key, negotiations[0], defaultGame.rules)
          ),
          // A betrayal held against us (#1944).
          ...[DIALOGUE.notoriousBig, DIALOGUE.notoriousSmall].map(
            (key) =>
              new Denunciation(
                them,
                key,
                third,
                negotiations[0],
                defaultGame.rules
              )
          ),
        ]
          .map((step: any) => {
            const value = plain(step),
              own = value.by?.id === us.id(),
              answer =
                !own &&
                value.__.includes('Resolution') &&
                value.proposal?.by?.id === us.id(),
              label = interactionLabel(value, own, answer);

            return unworded(label, value)
              ? `${stepName(step)}${value.key ? ` ${value.key}` : ''}: ${label}`
              : null;
          })
          .filter((name): name is string => name !== null)
      ),
    ];

  expect('every step of the talks is worded', words, []);

  // A computer player met on an earlier turn, with no talks then, as a ship can meet one under the enhanced rules (#2434).
  const acquaintance = computerPlayer(Babylonian);

  // We have no gold or advance for it to demand, and it thinks too badly of us to offer peace.
  const [research, ours] = [acquaintance, us].map((player) =>
    defaultGame.playerResearch.getByPlayer(player)
  );

  ours!
    .complete()
    .filter((advance) => !research!.completed(advance.sourceClass()))
    .forEach((advance) => research!.addAdvance(advance.sourceClass()));
  treasury.subtract(treasury.value());
  freshTurn(acquaintance, 80);
  held = count();
  receives = true;
  talks.audienceDue(acquaintance);
  await talks.holdAudiences();
  receives = false;

  const [visit] = negotiations.slice(held);

  expect(
    'a computer player met on an earlier turn, with nothing to propose, still comes, and greets us once received',
    [
      count() - held,
      visit?.initiator() === acquaintance,
      visit
        ?.interactions()
        .slice(0, 3)
        .map((step) =>
          step instanceof Dialogue
            ? step.key().replace(/\.\d+$/, '')
            : step.constructor.name
        ) ?? [],
    ],
    [1, true, ['Initiate', 'Accept', DIALOGUE.greeting]]
  );

  // A city state, by the add-on's own rules (#2427): last, as they stay.
  const peaceful = computerAt.peace!,
    askable = async (): Promise<boolean[]> => {
      const against: Player[] = [];

      freshTurn(peaceful, feeling);
      // Takes none of them, and leaves.
      target = (step: any): boolean => {
        if (step instanceof JoinWar) {
          against.push(step.against());
        }

        return false;
      };
      await openTalks(peaceful);

      return [against.length > 0, against.includes(third)];
    };

  expect(
    'a computer player can be asked to fight another player',
    await askable(),
    [true, true]
  );

  registerCityStates(defaultGame);
  registerRelations(defaultGame);
  makeCityState(defaultGame, third);

  expect('but not a city state, though others still', await askable(), [
    true,
    false,
  ]);

  finished = true;
};

run().then(
  () => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL civ2Talks (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS civ2Talks (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    process.stderr.write(`FAIL civ2Talks: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
