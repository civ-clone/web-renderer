// A person's orders about the Three Kingdoms' officers, allies and Emperor, sent as the page sends them, and what it is
//  then told: each answered from the game as the order left it, acted on only where the player may, and the units, the
//  cities and the tiles it changes sent again, each with only what that player may know of it.
//
// The rules themselves are tested in their own packages (base-officer, base-alliance, base-supply, base-held-token) and
//  the windows in plugin-three-kingdoms. Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run
//  every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { actionHandled, sendAction } from './lib/sendAction';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { scenarioOptions } from '@civ-clone/ui-protocol/lib/scenario';
import {
  foreignForViewer,
  wasSentTo,
} from '@civ-clone/ui-worker-client/Client/foreignForViewer';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { unknownCityOf } from '@civ-clone/ui-worker-client/Client/standIns';

const failures: string[] = [],
  receivers = new Map<string, (data: any, meta?: any) => void>(),
  replies: { data: any; id: number }[] = [],
  refused: { message: string; id: number }[] = [],
  errors: string[] = [],
  // Everything the page has, by its id, as it last had it; those sent since it was last cleared; and its notices.
  page = new Map<string, any>(),
  tiles = new Map<string, any>(),
  sent = new Set<string>(),
  notices: string[] = [];
let checks = 0,
  finished = false,
  turnsGiven = 0,
  asked = 0;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL threeKingdomsOrders: stopped before the checks\n'
    );
    process.exitCode = 1;
  }
});

// Each object in what the page is sent, whole or as a patch: one sent again has all its own data.
const keep = (data: unknown): void => {
  const looked = new Set<unknown>(),
    look = (value: any): void => {
      if (value === null || typeof value !== 'object' || looked.has(value)) {
        return;
      }

      looked.add(value);

      if (typeof value.id === 'string' && typeof value._ === 'string') {
        page.set(value.id, { ...value });
        sent.add(value.id);
      }

      if (typeof value.x === 'number' && 'terrain' in value) {
        tiles.set(`${value.x},${value.y}`, { ...value });
      }

      Object.values(value).forEach(look);
    };

  look(data);
};

const transport: any = {
    receive: (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (_: string, data: any, id: number) =>
      void replies.push({ data, id }),
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      if (channel === 'requestFailed') {
        refused.push(data);
      }

      if (channel === 'workerError') {
        errors.push(String(data?.message));
      }

      if (channel === 'actionHandled') {
        actionHandled(data);
      }

      if (channel === 'turnStarted') {
        turnsGiven++;
      }

      // Either whole or as an object and those it refers to, by id.
      if (channel === 'gameNotification') {
        const { key, data: said } =
            data?.hierarchy === undefined
              ? data
              : data.objects[data.hierarchy['#ref']] ?? data.hierarchy,
          context = said?.context;

        notices.push([key, context].filter(Boolean).join(' '));
      }

      if (channel === 'gameData' || channel === 'gameDataPatch') {
        keep(data);
      }
    },
  },
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 6000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`${what} never came`);
  },
  ask = async (channel: string, data: unknown): Promise<any> => {
    const id = 1000 + asked++;

    receivers.get(channel)!(data, { id });
    await until(
      `an answer to ${channel}`,
      () =>
        replies.some((reply) => reply.id === id) ||
        refused.some((failure) => failure.id === id)
    );

    const failure = refused.find((candidate) => candidate.id === id);

    if (failure) {
      throw new Error(failure.message);
    }

    return replies.find((reply) => reply.id === id)!.data;
  },
  // As the scenario's page part asks its worker part.
  told = (name: string, data: unknown = null): Promise<any> =>
    ask('pluginRequest', { name: `three-kingdoms:${name}`, data }),
  // As the page gives an order: what goes with it, and the notices that came of it, in order.
  order = async (
    name: string,
    data: { [key: string]: unknown }
  ): Promise<string[]> => {
    notices.length = 0;
    sent.clear();
    await sendAction(receivers.get('action')!, { name, ...data });

    return [...notices];
  };

(async (): Promise<void> => {
  new Game(transport, pluginsFrom(pluginSets));

  const { sets } = await ask('pluginSets', []),
    { scenario } = sets.find(({ id }: any) => id === 'three-kingdoms');

  await ask('choosePluginSet', 'three-kingdoms');
  await ask(
    'setOptions',
    scenarioOptions(
      scenario,
      'Wei',
      (await ask('difficulties', null))[0]?.name ?? ''
    )
  );
  receivers.get('start')!(null);
  await until('the first turn', () => turnsGiven > 0);

  // Only once the set has loaded, as it brings its rules with it.
  const { mechanicsOf } =
      require('@civ-clone/three-kingdoms/register') as typeof import('@civ-clone/three-kingdoms/register'),
    { alliances, officers, supply, tokens } = mechanicsOf(defaultGame),
    powerOf = (civilization: string): Player =>
      defaultGame.players
        .entries()
        .find(
          (player: Player) =>
            typeNameOf(player.civilization().sourceClass()) === civilization
        )!,
    wei = powerOf('Wei'),
    hebei = powerOf('Hebei'),
    wu = powerOf('Wu'),
    cityOf = (name: string): City =>
      defaultGame.cities.entries().find((city: City) => city.name() === name)!,
    ownOfficer = async (id: string): Promise<any> =>
      (await told('officers')).own.find(({ officer }: any) => officer === id);

  // Officers.
  const opening = await told('officers');

  expect(
    'Wei is told of its own seven officers, each in a post, and of Hebei’s who would listen, and not where they are',
    [
      opening.canOrder,
      opening.own.length,
      opening.own.every(({ post }: any) => post !== null),
      [...new Set(opening.others.map(({ lord }: any) => lord))],
      opening.others.every(({ post }: any) => post === null),
    ],
    [true, 7, true, ['Hebei'], true]
  );

  const chenliu = cityOf('Chenliu'),
    [choice] = await told('posts', { officer: 'guo-jia' }),
    army = defaultGame.units
      .entries()
      .find((unit: Unit) => unit.id() === choice.id)!;

  expect(
    'a governor’s city has who governs it, as its own player is sent it',
    page.get(chenliu.id())?.governor,
    { officer: 'guo-jia', share: officers.governanceOver(chenliu) }
  );

  await order('PostOfficer', { officer: 'guo-jia', post: choice.id });
  expect(
    'sent to the army in their city, they are there in the next answer; it is sent again with its banner, its commander and what they add, and the city with no governor',
    [
      (await ownOfficer('guo-jia')).post.id,
      page.get(army.id())?.leads,
      page.get(army.id())?.commander,
      page.get(army.id())?.led === officers.commandOver(army) &&
        officers.commandOver(army) > 0,
      page.get(chenliu.id())?.governor,
    ],
    [army.id(), true, 'guo-jia', true, null]
  );

  const elsewhere = cityOf('Luoyang');

  await order('PostOfficer', { officer: 'guo-jia', post: elsewhere.id() });
  await order('PostOfficer', { officer: 'yan-liang', post: null });
  expect(
    'no order sends one across the country, or anybody else’s anywhere',
    [
      (await ownOfficer('guo-jia')).post.id,
      officers.stateOf(officers.registry().named('yan-liang')!),
      await told('posts', { officer: 'yan-liang' }),
    ],
    [army.id(), 'posted', []]
  );

  await order('PostOfficer', { officer: 'guo-jia', post: null });
  expect(
    'relieved, they have no post and nowhere to go until next turn, and the army is sent without them',
    [
      (await ownOfficer('guo-jia')).post,
      await told('posts', { officer: 'guo-jia' }),
      page.get(army.id())?.leads,
      page.get(army.id())?.commander,
    ],
    [null, [], false, null]
  );

  // Somebody else's, for gold.
  const gold = (): Promise<number> =>
    told('officers').then(({ gold }: any) => gold);

  const gift = 1000,
    { Gold } =
      require('@civ-clone/civ1-treasury/Yields') as typeof import('@civ-clone/civ1-treasury/Yields');

  defaultGame.playerTreasuries.getByPlayerAndType(wei, Gold).add(gift);

  const [prospect] = (await told('officers')).others.sort(
      (a: any, b: any) => b.chance - a.chance
    ),
    before = await gold();

  await order('PersuadeOfficer', {
    officer: prospect.officer,
    price: prospect.price - 1,
  });
  expect(
    'nobody is asked for less than it costs: an order with an old price does nothing',
    await gold(),
    before
  );

  const answered = await order('PersuadeOfficer', {
      officer: prospect.officer,
      price: prospect.price,
    }),
    joined = (await ownOfficer(prospect.officer)) !== undefined;

  expect(
    'asked for what was said, they cost it, and say yes or no in a notice of its own',
    [before - (await gold()), answered],
    [
      prospect.price,
      [
        joined
          ? 'ThreeKingdoms.Officers.turned'
          : 'ThreeKingdoms.Officers.refused',
      ],
    ]
  );

  // The Emperor.
  const held = tokens.registry().entries()[0]!,
    from = held.city()!,
    to = defaultGame.cities
      .getByPlayer(wei)
      .find((city: City) => city !== from)!;

  expect(
    'the Emperor’s city has him, and no other',
    [page.get(from.id())?.tokens, page.get(to.id())?.tokens],
    [[held.token()], []]
  );
  await order('MoveHeldToken', {
    token: held.token(),
    city: cityOf('Ye').id(),
  });
  expect('he goes to nobody else’s city', held.city() === from, true);
  await order('MoveHeldToken', { token: held.token(), city: to.id() });

  const emperor = await told('emperor');

  expect(
    'moved, he is there in the next answer, can’t be moved again yet, and both cities are sent again',
    [
      emperor.tokens[0].city.name,
      emperor.tokens[0].movesIn,
      page.get(from.id())?.tokens,
      page.get(to.id())?.tokens,
    ],
    [to.name(), emperor.moveEvery, [], [held.token()]]
  );

  // Alliances. Hebei is at war with Wei, which wants nothing of it; Wu has made an offer.
  const before0 = await told('alliances'),
    powerTold = async (name: string): Promise<any> =>
      (await told('alliances')).powers.find(
        ({ civilization }: any) => civilization === name
      );

  expect(
    'Wei is told of the powers it knows, and that it is at war with Hebei',
    [
      before0.powers.map(({ civilization }: any) => civilization).sort(),
      (await powerTold('Hebei')).relation,
      (await powerTold('Hebei')).canAsk,
    ],
    [['Hebei', 'Shu', 'Wu'], 'war', false]
  );
  await order('ProposeAlliance', { to: hebei.id() });
  expect(
    'nobody allies with whom they are at war with',
    alliances.allied(wei, hebei),
    false
  );

  // Whether a computer player wants one is its own package's business, and an offer stands only while it does.
  alliances.wouldAlly = (): boolean => true;
  expect('Wu asks for an alliance', alliances.propose(wu, wei), 'asked');

  // An order that changes nothing sends what is waiting.
  await order('LeaveAlliance', { to: wu.id() });

  const note = alliances.toAnswer(wei)[0]!,
    value = page.get(note.id());

  expect(
    'its offer is with the player’s actions, saying who it is from, and in the next answer',
    [
      value?.kind,
      value?.fromCivilization,
      [...page.values()].some(({ _ }) => _ === 'AnswerAlliance') ||
        JSON.stringify([...page.values()]).includes('"AnswerAlliance"'),
      (await powerTold('Wu')).notes.map(({ id, kind }: any) => [id, kind]),
    ],
    ['offer', 'Wu', true, [[note.id(), 'offer']]]
  );
  expect(
    'taken up, they are allies',
    [
      await order('AnswerAlliance', { id: note.id(), accept: true }),
      (await powerTold('Wu')).relation,
    ],
    [['ThreeKingdoms.Alliances.made'], 'ally']
  );
  expect(
    'and no longer once it is ended',
    [
      await order('LeaveAlliance', { to: wu.id() }),
      (await powerTold('Wu')).relation,
    ],
    [['ThreeKingdoms.Alliances.ended'], 'peace']
  );

  // A rival's own business: where they keep him, and whom they fight, told once.
  // Another's city is sent as a stand-in with an id of its own.
  const shown = (city: City): any =>
      page.get(city.id()) ??
      [...page.values()].find(
        ({ _, name }) => _ === 'City' && name === city.name()
      ),
    badges = (...cities: City[]): unknown[] =>
      cities.map((city) => shown(city)?.tokens);

  // One nobody has told Wei of.
  const unknown = defaultGame.cities
    .getByPlayer(hebei)
    .find((city: City) => shown(city) === undefined)!;

  tokens.rescue(to, hebei);
  tokens.canMove = (): boolean => true;
  tokens.move(held, unknown);
  await order('LeaveAlliance', { to: wu.id() });
  expect(
    'moved to a city of theirs we don’t know of, that isn’t sent',
    [held.city() === unknown, shown(unknown) === undefined],
    [true, true]
  );

  // Sent to Wei without its tile, as a notice that names it has it, and by a plugin that narrows nothing of it.
  const view = { tile: () => null, owns: () => false } as any;

  foreignForViewer(unknownCityOf(unknown), view);
  expect(
    'a stand-in is known to have been sent to whom it was, whether or not anything of it is narrowed',
    [
      wasSentTo(unknownCityOf(unknown), view),
      wasSentTo(unknownCityOf(unknown), { ...view }),
    ],
    [true, false]
  );
  held.keep(to, wei, 1);

  // Wei has been to all of Hebei's.
  defaultGame.cities
    .getByPlayer(hebei)
    .forEach((city: City) =>
      defaultGame.playerWorlds.getByPlayer(wei).register(city.tile())
    );
  await order('LeaveAlliance', { to: wu.id() });

  // As if it had been destroyed by Hebei, whose nearest city he goes to.
  tokens.rescue(to, hebei);

  const ye = held.city()!,
    another = defaultGame.cities
      .getByPlayer(hebei)
      .find((city: City) => city !== ye && shown(city) !== undefined)!;

  await order('LeaveAlliance', { to: wu.id() });
  expect(
    'taken by a rival, he is in the city they took him to, and no longer in ours',
    badges(to, ye, another),
    [[], [held.token()], []]
  );

  tokens.move(held, another);
  await order('LeaveAlliance', { to: wu.id() });
  expect('moved by the rival, he is in the other city', badges(ye, another), [
    [],
    [held.token()],
  ]);

  const { declareWar, makeAlliance, makePeace } =
      require('@civ-clone/base-diplomacy/lib/declareWar') as typeof import('@civ-clone/base-diplomacy/lib/declareWar'),
    { diplomacyDependencies } =
      require('@civ-clone/three-kingdoms/registerGlue') as typeof import('@civ-clone/three-kingdoms/registerGlue'),
    shu = powerOf('Shu'),
    dependencies = diplomacyDependencies(defaultGame),
    told0 = async (act: () => void): Promise<string[]> => {
      notices.length = 0;
      act();
      await new Promise((resolve) => setTimeout(resolve, 50));

      return notices.filter((notice) => !notice.includes('Emperor'));
    };

  makePeace(dependencies, wu, wei);
  expect(
    'a peace broken by somebody who was no ally is still told of as that',
    (await told0(() => declareWar(dependencies, wu, wei))).filter((notice) =>
      /declaration-|betrayed|joined/.test(notice)
    ),
    ['Player.declaration-expired']
  );

  makeAlliance(dependencies, wei, wu);
  makeAlliance(dependencies, wu, shu);
  expect(
    'an ally who turns on us is told of once, as a betrayal',
    (await told0(() => declareWar(dependencies, wu, wei))).filter((notice) =>
      /declaration-|betrayed|joined/.test(notice)
    ),
    ['ThreeKingdoms.Alliances.betrayed']
  );
  makePeace(dependencies, shu, wei);
  expect(
    'and somebody who comes to an ally’s help against us once, as that',
    (
      await told0(() => {
        makeAlliance(dependencies, hebei, shu);
        // By Wei's doing: nobody comes to the help of whoever started a war, as Hebei did theirs.
        makePeace(dependencies, wei, hebei);
        declareWar(dependencies, wei, hebei);
      })
    ).filter((notice) => /declaration-expired|betrayed|joined/.test(notice)),
    ['ThreeKingdoms.Alliances.joined against']
  );

  // Supply: where it comes as the turn started, and nothing of anyone else's.
  const world = from.tile().map(),
    reach = supply.lastReach(wei),
    inSupply = [...tiles.values()].filter(
      ({ supply }) => typeof supply === 'number'
    );

  expect(
    'the tiles are sent with how much further Wei’s supply could go, as the rules have it',
    [
      inSupply.length > 100,
      inSupply.filter(
        ({ x, y, supply }) => reach.get(world.get(x, y)) !== supply
      ).length,
    ],
    [true, 0]
  );

  // One sent further than supply goes, with nobody in its way but distance.
  const away = world
      .entries()
      .find(
        (tile: Tile) =>
          tile.isLand() &&
          !reach.has(tile) &&
          defaultGame.units.getByTile(tile).length === 0 &&
          defaultGame.cities.getByTile(tile) === null &&
          tile
            .getNeighbours()
            .some((neighbour: Tile) => (reach.get(neighbour) ?? 1) < 1)
      )!,
    lost = new (army.constructor as any)(
      null,
      wei,
      away,
      defaultGame.rules
    ) as Unit;

  notices.length = 0;
  supply.count(wei);
  await until('word of it', () =>
    notices.some((notice) => notice.startsWith('ThreeKingdoms.Supply.cut-off'))
  );

  const cutOff = notices.filter((notice) => notice.includes('cut-off'));

  await order('PostOfficer', { officer: 'yan-liang', post: null });

  const why = supply.why(lost)!,
    hint = page.get(lost.id())?.cutOff;

  expect(
    'who is cut off is told why, and where to go, and the notice says it too',
    [
      hint?.turns,
      hint?.why.reason,
      hint?.why.nearest?.tiles,
      typeof hint?.why.nearest?.way,
      hint?.why.depot === null,
      cutOff,
    ],
    [
      1,
      why.reason,
      1,
      'string',
      why.depot === null,
      [`ThreeKingdoms.Supply.cut-off ${why.reason}`],
    ]
  );

  const theirs = [...page.values()].filter(
    (one) =>
      Array.isArray(one.__) &&
      (one.__.includes('Unit') || one.__.includes('City')) &&
      one.player?.['#ref'] !== undefined &&
      one.player['#ref'] !== wei.id()
  );

  expect(
    'what is sent of anyone else’s units and cities doesn’t say who leads them, by how much, who is cut off or who governs',
    [
      theirs.length > 0,
      theirs.filter(
        (one) =>
          'led' in one ||
          'commander' in one ||
          'cutOff' in one ||
          'governor' in one
      ).length,
    ],
    [true, 0]
  );
  expect('nothing went wrong in the worker', errors, []);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL threeKingdomsOrders: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS threeKingdomsOrders (${checks} checks)\n`);
  process.exit(0);
})().catch((error: any): void => {
  process.stderr.write(`FAIL threeKingdomsOrders: ${error?.stack ?? error}\n`);
  process.exit(1);
});
