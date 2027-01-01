// A game's set of plugins (#668). How `buildPluginList.js` works a set out from the plugins it names and what they
//  depend on; that civ.one's three sets are Civ1's own plugins, those with civ1-enhanced, which is every plugin
//  installed but Civ2's (its own plugins and the traits only its units use), and Civ2's (hidden, and sharing no
//  Civ1 plugin: `civ2Isolation.ts` checks what it loads);
//  and, through the worker's own receivers as the page drives them, that a game played with civ1 runs none of
//  civ1-enhanced's code, saves which set it was, and loads with it again, while a save that names no set loads as
//  civ1-enhanced, as every save did before there were sets. Each game is a process of its own, as each is a worker:
//  the plugins can't be unloaded.
//
//   --scenario civ1 <file>             start a civ1 game, play two turns, save to <file>, then ask for civ1-enhanced
//   --scenario load <file>             load <file> where civ1-enhanced is the default, and save again
//   --scenario load-without <file>     the same, with the file's set taken out, as a save from before sets
//   --scenario load-unknown <file>     the same, with the file naming a set this build doesn't have
//   --scenario civ2 <file>             ask which sets there are (#668), with and without Civ2's art, choose civ2, start
//                                      a game on the isometric grid, play two turns and save to <file>
//   --scenario load-civ2 <file>        load <file> where civ1-enhanced is the default, and save again
//   --scenario unoffered <file>        with a test-only set New Game doesn't offer (#2352) beside civ.one's, ask which
//                                      sets there are, choose it by its id, play two turns and save to <file>
//   --scenario load-unoffered <file>   load <file> in a worker that has that set, and save again
//   --scenario load-uninstalled <file> load <file> in a worker that hasn't
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import { mathRandomCalls } from './lib/seed';
import './lib/spawnedClients';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import Game from '@civ-clone/ui-worker-client/Game';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { execFileSync } from 'child_process';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { join } from 'path';
import pluginSets from '../../src/js/pluginSets';
import {
  PluginSetData,
  drawnWith,
  isOffered,
  offeredSets,
  pluginsFrom,
} from '@civ-clone/ui-worker-client/Plugins';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { tmpdir } from 'os';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { scenarioOptions } from '@civ-clone/ui-protocol/lib/scenario';
import endGame from '@civ-clone/core-turn-based-game/lib/endGame';
import { instance as gameResultRegistryInstance } from '@civ-clone/core-turn-based-game/GameResultRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import {
  Alliance,
  Ceasefire,
  Vendetta,
} from '@civ-clone/library-diplomacy/Declarations';
import AdvanceTaken from '@civ-clone/base-diplomacy/Dialogues/AdvanceTaken';
import { Writing } from '@civ-clone/civ2-science/Advances';
import Advance from '@civ-clone/core-science/Advance';
import Dialogue from '@civ-clone/core-diplomacy/Negotiation/Dialogue';
import {
  AskAlly,
  CancelAlliance,
  DemandWithdrawal,
  Gift,
  JoinWar,
  OfferCeasefire,
  ProposeAlliance,
  SellAdvance,
  ShareMaps,
} from '@civ-clone/library-diplomacy/Proposals';
import BorderRecord from '@civ-clone/civ2-diplomacy/Records/BorderRecord';
import CallForHelpRecord from '@civ-clone/civ2-diplomacy/Records/CallForHelpRecord';
import NuclearDeviceRecord from '@civ-clone/civ2-diplomacy/Records/NuclearDeviceRecord';
import { Gold } from '@civ-clone/library-city/Yields';
import { IInteraction } from '@civ-clone/core-diplomacy/Interaction';
import LastContactRecord from '@civ-clone/base-diplomacy/Records/LastContactRecord';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import PatienceRecord from '@civ-clone/base-diplomacy/Records/PatienceRecord';
import SenateRecord from '@civ-clone/civ2-diplomacy/Records/SenateRecord';
import TreatyFlagsRecord from '@civ-clone/civ2-diplomacy/Records/TreatyFlagsRecord';
import WarnedUnitsRecord from '@civ-clone/civ2-diplomacy/Records/WarnedUnitsRecord';
import { instance as interactionRegistryInstance } from '@civ-clone/core-diplomacy/InteractionRegistry';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { CITY_GOODS } from '@civ-clone/civ2-city/lib/cityGoods';
import PendingEffect from '@civ-clone/core-pending-effect/PendingEffect';
import { ROUTE_GOODS } from '@civ-clone/civ2-city/lib/olderRouteGoods';
import TradeRoute from '@civ-clone/core-city/TradeRoute';
import { instance as tradeRouteRegistryInstance } from '@civ-clone/core-city/TradeRouteRegistry';
import {
  setUnitGoods,
  unitGoods,
} from '@civ-clone/base-city-trade-route/lib/unitGoods';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as pendingEffectRegistryInstance } from '@civ-clone/core-pending-effect/PendingEffectRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import {
  ACTIVITY_STATE,
  activityLevel,
} from '@civ-clone/civ2-barbarians/lib/activity';
import {
  globalWarmingState,
  setGlobalWarmingState,
} from '@civ-clone/base-global-warming/lib/state';
import {
  CIVILIZATION_USES,
  recordUse,
} from '@civ-clone/civ2-game-end/lib/comebacks';
import {
  Fuel,
  Habitation,
  LifeSupport,
  Power,
  Propulsion,
  Structural,
} from '@civ-clone/civ2-spaceship/Parts';
import City from '@civ-clone/core-city/City';
import Effect from '@civ-clone/core-rule/Effect';
import Part from '@civ-clone/core-spaceship/Part';
import Player from '@civ-clone/core-player/Player';
import RebelCities from '@civ-clone/base-civil-war/Rules/RebelCities';
import Tile from '@civ-clone/core-world/Tile';
import { civilWar } from '@civ-clone/base-civil-war/lib/civilWar';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import { launchRecord } from '@civ-clone/civ2-spaceship/lib/ship';
import {
  SHIP_AT_SEA,
  countStep,
  shipCount,
} from '@civ-clone/civ2-barbarians/lib/ship';
import { Trireme } from '@civ-clone/civ2-unit/Units';
import Unit from '@civ-clone/core-unit/Unit';
import isHuman from '@civ-clone/base-difficulty/lib/isHuman';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { shipFor } from '@civ-clone/civ2-spaceship/lib/newSpaceship';
import { instance as spaceshipRegistryInstance } from '@civ-clone/core-spaceship/SpaceshipRegistry';

const {
  defaultSetProblems,
  followedDependencies,
  resolvePluginSets,
} = require('../../tools/lib/pluginSets');

type Report = {
  loaded: boolean;
  failed: string | null;
  set: string | null;
  manifest: string[];
  civilizations: string[];
  // Those the players have, the barbarians' apart.
  civilizationsPlaying: string[];
  enhancedRules: number;
  ruleSets: string[];
  // What asking for another set, once one is loaded, was answered.
  refused: string | null;
  // And asking for a hidden one (civ2).
  refusedHidden: string | null;
  // Rule ids of Civ1's own packages registered (civ2 must have none).
  civ1Rules: number;
  // The saved world's grid.
  topologyId: string | null;
  // What the page's requests were answered (#668), where the scenario asks them.
  protocol: { [request: string]: unknown } | null;
  // Every type of entity in the save.
  types: string[];
};

// What a Civ2 game's diplomacy can hold that its save has to name (M2d, #1007): the ceasefire and alliance, base-
//  diplomacy's records, civ2-diplomacy's (with a nuclear device found out by a civilization not yet met, M2d part 2),
//  and every proposal of the talks a person opens, with each kind of gift.
const CIV2_DIPLOMACY_TYPES = [
  'AdvanceTaken',
  'Alliance',
  'AskAlly',
  'BorderRecord',
  'CallForHelpRecord',
  'CancelAlliance',
  'Ceasefire',
  'DemandWithdrawal',
  'Dialogue',
  'Gift',
  'Gold',
  'JoinWar',
  'LastContactRecord',
  'NuclearDeviceRecord',
  'OfferCeasefire',
  'PatienceRecord',
  'ProposeAlliance',
  'SellAdvance',
  'SenateRecord',
  'ShareMaps',
  'TreatyFlagsRecord',
  'Vendetta',
  'WarnedUnitsRecord',
];

const EXTRA_CIVILIZATIONS = [
    'Australian',
    'Brazilian',
    'Chukchi',
    'Ethiopian',
    'Inca',
    'Indonesian',
    'Japanese',
    'Khmer',
    'Kongo',
    'Malian',
    'Sioux',
    'Viking',
  ],
  // Shared unit traits only Civ2's units declare so far. Each package's `main` is its trait class, so they count as
  //  plugins, and only civ2 reaches them. `detects-submerged` isn't one: what asks whether a unit is seen
  //  (`base-unit-seen`) is shared by every game, and names it.
  CIV2_ONLY_TRAITS = [
    'amphibious',
    'covert',
    'defence-bonus-vs-air',
    'defence-bonus-vs-mounted',
    'paradrop',
    'single-use',
    'support-exempt-under',
    'terrain-as-road',
  ].map((trait) => `@civ-clone/base-unit-trait-${trait}`),
  // Kinds of term only Civ2's talks put in a deal, each a package of its own that any rule set could load.
  CIV2_ONLY_TERMS = [
    'alliance',
    'ceasefire',
    'maps',
    'unit',
    'war',
    'withdrawal',
  ].map((term) => `@civ-clone/base-deal-term-${term}`),
  // What civ2-city asks whether a player is a city state, whose taxes aren't its business. They only define things: no
  //  rule is added until the City states add-on asks for it, which brings both to the other sets too.
  CIV2_CITY_STATES = [
    '@civ-clone/base-city-limit',
    '@civ-clone/base-city-state',
  ],
  scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2];

// Registers one of each of `CIV2_DIPLOMACY_TYPES`, between the first two players unless a record names the third, in a
//  negotiation where it's a proposal.
const civ2DiplomacyRecords = (): void => {
  const [player, other, third] = playerRegistryInstance
      .entries()
      .filter((candidate) => !isBarbarian(candidate)),
    rules = ruleRegistryInstance,
    negotiation = new Negotiation(player, other, rules),
    unit = unitRegistryInstance.getByPlayer(player)[0],
    // Civ2's own, as the players may know none yet.
    advance = new Writing(),
    proposals = [
      new AskAlly(player, negotiation, rules),
      new CancelAlliance(player, negotiation, rules),
      new DemandWithdrawal(player, negotiation, rules),
      new Gift(new Gold(25), player, negotiation, rules),
      new Gift(unit, player, negotiation, rules),
      new Gift(advance, player, negotiation, rules),
      new JoinWar(third, player, negotiation, rules),
      new OfferCeasefire(other, negotiation, rules),
      new ProposeAlliance(player, negotiation, rules),
      new SellAdvance(advance, new Gold(30), other, negotiation, rules),
      new ShareMaps(player, negotiation, rules),
      new Dialogue(other, 'civ2.war', negotiation, rules),
      new AdvanceTaken(other, Writing as typeof Advance, negotiation, rules),
    ];

  // As the talks hold them, without running their rules.
  (negotiation as unknown as { _interactions: unknown[] })._interactions.push(
    ...proposals
  );

  interactionRegistryInstance.register(
    negotiation as IInteraction,
    new Ceasefire(player, other, rules) as IInteraction,
    new Alliance(player, other, rules) as IInteraction,
    new Vendetta(other, player, rules) as IInteraction,
    new PatienceRecord(player, other, 2, rules) as IInteraction,
    new LastContactRecord(player, other, 1, rules) as IInteraction,
    new TreatyFlagsRecord(player, other, 0x1, rules) as IInteraction,
    new SenateRecord(player, 42, true, rules) as IInteraction,
    new CallForHelpRecord(player, other, third, rules) as IInteraction,
    new BorderRecord(player, other, ['a'], rules) as IInteraction,
    new WarnedUnitsRecord(player, [unit.id()], rules) as IInteraction,
    // Planted by a computer player: the record goes when the two first meet, and a person's automated units, whose
    //  routes go only by what they've discovered (#396), may meet `third` in the turn that follows the load. If `other`
    //  and `third` come to meet in that turn, after a change to the computer players or the map, the record goes and
    //  this check fails for a reason it isn't about: plant it between another pair that hasn't met.
    new NuclearDeviceRecord(third, other, rules) as IInteraction
  );
};

// The New Game settings the civ2 game is set up with (M2e): the barbarians' activity drawn by the difficulty level, and
//  no returning civilizations.
const CIV2_RULE_SETS = [
  { id: 'civ2-barbarians:activity', value: 'civ2-barbarians:activity/random' },
  { id: 'civ2-game-end:comebacks', value: false },
];

// What a Civ2 endgame leaves in a save (M2e part 1), each as a game would come to have it: a computer player's ship
//  built and launched, the barbarians' activity drawn, global warming under way, a civilization's comeback counted, and
//  a civil war's rebels with a city of the loser's; and from part 2, a ship's count of steps at sea (civ2-barbarians,
//  which gives a barbarian ship up at 30). Returns the rebels' civilization, to find them again after a load.
const civ2Endgame = (): string | null => {
  const players = playerRegistryInstance
      .entries()
      .filter((candidate) => !isBarbarian(candidate)),
    [, launcher, loser] = players,
    [launcherCity] = cityRegistryInstance.getByPlayer(launcher!),
    spaceship = shipFor(launcher!),
    // Enough structurals that one module of each kind and two of each component count (civ2-spaceship's `partLimit`).
    parts: Part[] = [
      ...Array.from({ length: 16 }, () => new Structural(launcherCity!)),
      new Habitation(launcherCity!),
      new LifeSupport(launcherCity!),
      new Power(launcherCity!),
      new Propulsion(launcherCity!),
      new Propulsion(launcherCity!),
      new Fuel(launcherCity!),
      new Fuel(launcherCity!),
    ];

  parts.forEach((part) => spaceship.layout().getFreeSlot(part)?.fill(part));
  spaceship.launch();

  // Drawn as the barbarians' rules first ask for it, and kept.
  activityLevel(defaultGame);

  setGlobalWarmingState(
    { level: 9, warmings: 1, turn: defaultGame.turn.value() },
    pendingEffectRegistryInstance
  );

  recordUse(loser!.civilization().sourceClass() as never);

  // A ship's count of steps at sea, on a ship of the person's: a barbarian ship of its own would give up as the
  //  barbarians' next turn starts (no horde aboard). The loaded game's is read before it plays on, and the file is
  //  checked for the record too. Any unit added changes how the loaded game plays on: a Transport in its place changed
  //  the outcome of the diplomacy records' check.
  const person = players.find((player) =>
      isHuman(player, clientRegistryInstance)
    ),
    shore = unitRegistryInstance
      .getByPlayer(person!)[0]
      ?.tile()
      .getSurroundingArea(6)
      .entries()
      .find(
        (tile: Tile) =>
          tile.isWater() &&
          tile.getNeighbours().some((neighbour: Tile) => neighbour.isLand())
      );

  if (shore) {
    const ship = new Trireme(null, person!, shore, ruleRegistryInstance);

    [1, 2, 3].forEach(() => countStep(defaultGame, ship));
  }

  // Another city for the loser, a few tiles from its first, which the rebels take, with any of its others the rules
  //  give them.
  const [capital] = cityRegistryInstance.getByPlayer(loser!),
    site = capital!
      .tile()
      .getSurroundingArea(4)
      .entries()
      .find(
        (tile: Tile) =>
          tile.isLand() &&
          tile.distanceFrom(capital!.tile()) >= 3 &&
          cityRegistryInstance.getByTile(tile) === null
      );

  if (!site) {
    return null;
  }

  const breakaway = new City(loser!, site, 'Breakaway', ruleRegistryInstance),
    rebelCity = new RebelCities(
      new Effect((player: Player): City[] =>
        player === loser ? [breakaway] : []
      )
    );

  ruleRegistryInstance.register(rebelCity);

  const rebels = civilWar(defaultGame, loser!, capital!);

  ruleRegistryInstance.unregister(rebelCity);

  return rebels === null
    ? null
    : typeNameOf(rebels.civilization().sourceClass());
};

// What of it the game holds now, to compare before the save and after the load.
const civ2EndgameState = (rebelCivilization: string | null) => {
  const ship = spaceshipRegistryInstance
      .entries()
      .find((spaceship) => spaceship.launched() !== false),
    rebels = playerRegistryInstance
      .entries()
      .find(
        (player) =>
          rebelCivilization !== null &&
          player.civilization() !== null &&
          typeNameOf(player.civilization().sourceClass()) === rebelCivilization
      );

  return {
    ruleSets: defaultGame.ruleSets
      .choices()
      .filter(({ id }) => CIV2_RULE_SETS.some((set) => set.id === id)),
    activity:
      pendingEffectRegistryInstance.getByHandler(ACTIVITY_STATE)[0]?.data() ??
      null,
    warming: globalWarmingState(pendingEffectRegistryInstance),
    comebacks:
      pendingEffectRegistryInstance
        .getByHandler(CIVILIZATION_USES)[0]
        ?.data() ?? null,
    // Each count at sea: its ship's id, type and owner, and the count as the rules read it, through the game's own unit
    //  of that id (`linked`: the record holds that very unit, not a copy the load left unregistered), or through the
    //  record's target once the ship is lost (`linked` only if it's destroyed).
    shipsAtSea: pendingEffectRegistryInstance
      .getByHandler(SHIP_AT_SEA)
      .map((record) => {
        const ship = record.target() as Unit | null;

        if (ship === null) {
          return null;
        }

        const registered =
          unitRegistryInstance
            .entries()
            .find((unit) => unit.id() === ship.id()) ?? null;

        return {
          id: ship.id(),
          type: typeNameOf(ship.sourceClass()),
          human: isHuman(ship.player(), clientRegistryInstance),
          linked: registered === null ? ship.destroyed() : registered === ship,
          count: shipCount(defaultGame, registered ?? ship),
        };
      }),
    ship:
      ship === undefined
        ? null
        : {
            layout: typeNameOf(ship.layout().sourceClass()),
            parts: ship.activeParts().length,
            launched: ship.launched(),
            record: launchRecord(ship, pendingEffectRegistryInstance),
          },
    rebels:
      rebels === undefined
        ? null
        : cityRegistryInstance.getByPlayer(rebels).map((city) => city.name()),
  };
};

// The goods traded (#1087): what each trade route carries, what rules-civ2 kept of it before the route said so (M2d
//  part 2), what each city supplies and demands, and what the units given some carry, by city name.
const goodsRecords = () => ({
  routes: tradeRouteRegistryInstance
    .entries()
    .map((route) => [route.from().name(), route.to().name(), route.goods()]),
  before: pendingEffectRegistryInstance
    .getByHandler(ROUTE_GOODS)
    .map((effect) => [
      (effect.target() as any).name(),
      cityRegistryInstance
        .entries()
        .find((city) => city.id() === effect.data().partner)
        ?.name() ?? 'missing',
      effect.data().goods,
    ]),
  cities: pendingEffectRegistryInstance
    .getByHandler(CITY_GOODS)
    .map((effect) => [(effect.target() as any).name(), effect.data()]),
  units: unitRegistryInstance
    .entries()
    .map((unit) => unitGoods(unit))
    .filter((goods) => goods !== null),
});

// A set as it is declared, and the package that declares it: null for one of the root's (`civ-clone.sets`).
type Declaration = {
  set: { extends?: string; fromPlugins?: string[] };
  by: string | null;
};

// The packages from a plugin's own repository (#1825) each of `sets` loads and has no right to, as `set: package`. A
//  set's right to one is its name in the set's `fromPlugins`, or the set's being declared by a plugin from the same
//  repository (#2352): a plugin's set is made of its repository's packages, which it needn't list twice, and takes
//  another plugin's only by name, as the root's sets do. Either is the set's own or that of a set it extends.
const strayRepositoryPackages = (
  sets: { id: string; plugins: string[] }[],
  declarationOf: (id: string) => Declaration,
  repositoryOf: (name: string) => string | null
): string[] => {
  const rightsOf = (id: string): { named: string[]; own: string[] } => {
    const { set, by } = declarationOf(id),
      inherited =
        set.extends === undefined
          ? { named: [], own: [] }
          : rightsOf(set.extends),
      repository = by === null ? null : repositoryOf(by);

    return {
      named: [...inherited.named, ...(set.fromPlugins ?? [])],
      own: [...inherited.own, ...(repository === null ? [] : [repository])],
    };
  };

  return sets.flatMap(({ id, plugins }) => {
    const { named, own } = rightsOf(id);

    return plugins
      .filter((name) => {
        const repository = repositoryOf(name);

        return (
          repository !== null &&
          !named.includes(name) &&
          !own.includes(repository)
        );
      })
      .map((name) => `${id}: ${name}`);
  });
};

// The chapters of the campaign civ.one has (#2545), each a scenario of its own that no list offers, and its two
//  sides, in the order they take their turns.
const CHAPTERS: { [id: string]: [string, string][] } = {
  'norman-conquest-crossing': [
    ['WilliamsNormandy', 'WilliamOfNormandy'],
    ['HaroldsEngland', 'HaroldGodwinson'],
  ],
  'norman-conquest-crown': [
    ['WilliamsNormandy', 'WilliamOfNormandy'],
    ['HaroldsEngland', 'EdgarTheAetheling'],
  ],
  'norman-conquest-fulford': [
    ['HaroldsEngland', 'MorcarOfNorthumbria'],
    ['HardradasNorway', 'HaraldSigurdsson'],
  ],
  'norman-conquest-hastings': [
    ['HaroldsEngland', 'HaroldGodwinson'],
    ['WilliamsNormandy', 'WilliamOfNormandy'],
  ],
  'norman-conquest-senlac': [
    ['HaroldsEngland', 'HaroldGodwinson'],
    ['WilliamsNormandy', 'WilliamOfNormandy'],
  ],
  'norman-conquest-stamford-bridge': [
    ['HaroldsEngland', 'HaroldGodwinson'],
    ['HardradasNorway', 'HaraldSigurdsson'],
  ],
};

// The sets civ.one's installed plugins declare (#2352), after the root's: the campaign's chapters and the Three Kingdoms
//  scenario, none of which New Game offers.
const DECLARED_SETS = [...Object.keys(CHAPTERS), 'three-kingdoms'];
// Every set New Game doesn't offer: Civilization III's and Civilization IV's, the root's own (#2548, #2604), until they're
//  ready, and those.
const UNOFFERED_SETS = ['civ3', 'civ4', ...DECLARED_SETS];

// What Civilization IV's own rules register from the plugins' repositories (#2604).
const CIV4_FROM_PLUGINS = [
  '@civ-clone/base-city-improvement-monument',
  '@civ-clone/base-yield-culture',
];

// A test-only set (#2352), as a plugin would declare one: Civ1's own plugins and a plugin of its own, which New Game
//  doesn't offer. Beside civ.one's sets only here, never in the build.
const UNOFFERED_SET = 'test-unoffered',
  UNOFFERED_PLUGIN = '@civ-clone/test-unoffered-set';

// What it is as a scenario (#2353): two of Civ1's civilizations, one a person may play, their leaders left to the rules.
const UNOFFERED_SCENARIO = {
  seats: [
    { civilization: 'Roman', choosable: true },
    { civilization: 'Greek', choosable: false },
  ],
};

const withUnofferedSet = (): PluginSetData => {
  const civ1 = pluginSets.sets.find(({ id }) => id === 'civ1')!;

  return {
    ...pluginSets,
    loaders: {
      ...pluginSets.loaders,
      [UNOFFERED_PLUGIN]: () => import('./fixtures/set/plugin'),
    },
    sets: [
      ...pluginSets.sets,
      {
        ...civ1,
        id: UNOFFERED_SET,
        offered: false,
        // And a scenario (#2353): what the page is told of it, to start it.
        scenario: UNOFFERED_SCENARIO,
        plugins: [...civ1.plugins, UNOFFERED_PLUGIN],
        manifest: { ...civ1.manifest, [UNOFFERED_PLUGIN]: '0.0.1' },
      },
    ],
  };
};

const play = (name: string, path: string): void => {
  // A defeated player leaves the registry, but their civilization was still one of the game's: how the game plays out
  //  (a hut's barbarians taking a lone city, say) isn't the suite's to count.
  const defeated = new Set<string>();

  // What a civ2 save's load gave, read as it finishes: the loaded game plays on at once, and may lose the rebels their
  //  only city before the suite next looks.
  let loadedState: { [state: string]: unknown } | null = null;

  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    replies: { channel: string; data: any; id: number }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any, id: number) => {
        replies.push({ channel, data, id });
      },
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        sent.push({ channel, data });

        if (name === 'load-civ2' && loadedState === null && loadFinished()) {
          loadedState = {
            goods: goodsRecords(),
            endgame: civ2EndgameState(process.env.CIV2_REBELS || null),
          };
        }
      },
    },
    until = async (done: () => boolean, tries = 3000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    // The file the worker writes for the page's Save.
    saved = (): any => {
      receivers.get('save')!({ name: 'plugin sets' });

      const message = [...sent]
        .reverse()
        .find(({ channel }) => channel === 'saveGame');

      return message ? JSON.parse(message.data.data) : null;
    },
    loadFinished = (): boolean =>
      sent.some(
        ({ channel, data }) =>
          channel === 'loadFailed' ||
          (channel === 'notification' &&
            typeof data === 'string' &&
            data.startsWith('loaded'))
      ),
    loadFailure = (): string | null =>
      sent.find(({ channel }) => channel === 'loadFailed')?.data?.message ??
      null,
    loadFailures = (): string[] =>
      sent
        .filter(({ channel }) => channel === 'loadFailed')
        .map(({ data }) => data?.message ?? ''),
    // A request as the page makes one: answered with a reply carrying its id, or refused with a `requestFailed`.
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length + sent.length;

      receivers.get(channel)!(data, { id });

      for (let i = 0; i < 3000; i++) {
        const reply = replies.find((candidate) => candidate.id === id),
          failure = sent.find(
            (candidate) =>
              candidate.channel === 'requestFailed' && candidate.data?.id === id
          );

        if (reply) {
          return reply.data;
        }

        if (failure) {
          throw new Error(failure.data.message);
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      throw new Error(`${channel} was never answered`);
    },
    report = (
      written: any,
      refused: string | null = null,
      refusedHidden: string | null = null,
      protocol: { [request: string]: unknown } | null = null
    ): never => {
      process.stdout.write(
        JSON.stringify({
          loaded: written !== null,
          failed: loadFailure(),
          set: written?.pluginSet ?? null,
          manifest: Object.keys(written?.engine?.plugins ?? {}),
          // Those still to be claimed and those the players have, as each player takes one out of the registry. The
          //  barbarians' player is spawned by the rules, and isn't one to choose.
          civilizationsPlaying: playerRegistryInstance
            .entries()
            .filter((candidate) => !isBarbarian(candidate))
            .map((player) => typeNameOf(player.civilization().sourceClass()))
            .sort(),
          civilizations: [
            ...new Set([
              ...defaultGame.civilizations
                .entries()
                .map((Civilization) => typeNameOf(Civilization)),
              ...playerRegistryInstance
                .entries()
                .map((player) => player.civilization())
                .filter((civilization) => civilization !== null)
                .map((civilization) =>
                  typeNameOf(civilization!.constructor as any)
                ),
              ...defeated,
            ]),
          ]
            .filter((civilization) => civilization !== 'Barbarian')
            .sort(),
          enhancedRules: ruleRegistryInstance
            .entries()
            .filter((rule) => (rule.id() ?? '').startsWith('civ1-enhanced'))
            .length,
          ruleSets: defaultGame.ruleSets.describe().map(({ id }) => id),
          refused,
          refusedHidden,
          civ1Rules: ruleRegistryInstance
            .entries()
            .filter((rule) => (rule.id() ?? '').startsWith('civ1-')).length,
          topologyId:
            written?.entities?.find(({ type }: any) => type === 'World')?.state
              ?._topologyId ?? null,
          protocol,
          types: [
            ...new Set<string>(
              (written?.entities ?? []).map(({ type }: any) => type)
            ),
          ].sort(),
        } as Report) + '\n'
      );
      process.exit(0);
    },
    plugins = pluginsFrom(
      ['unoffered', 'load-unoffered'].includes(name)
        ? withUnofferedSet()
        : pluginSets
    );

  let turns = 0;

  engine.on('turn:start', (): void => {
    turns++;
  });

  engine.on('player:defeated', (player: any): void => {
    const civilization = player?.civilization?.() ?? null;

    if (civilization !== null) {
      defeated.add(typeNameOf(civilization.constructor as any));
    }
  });

  // Nothing the game throws is the suite's to hear.
  console.error = () => {};
  console.warn = () => {};

  if (name === 'civ1') {
    // Civ1's own plugins, as the page would choose them.
    new Game(transport, { ...plugins, default: 'civ1' });
  } else {
    new Game(transport, plugins);
  }

  (async (): Promise<void> => {
    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

    if (name === 'civ1') {
      Object.entries({
        width: 40,
        height: 25,
        difficulty: 'Chieftain',
        seats: [{ kind: 'human' }, { kind: 'computer' }, { kind: 'computer' }],
      }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      receivers.get('start')!(null);

      if (!(await until(() => turns >= 2))) {
        throw new Error(
          `the civ1 game never reached its second turn: ${JSON.stringify(
            sent.filter(({ channel }) => channel === 'workerError')
          )}`
        );
      }

      const written = saved();

      writeFileSync(path, JSON.stringify(written));
      // The players defeated before the save, which it no longer holds, for the scenarios that load it.
      writeFileSync(`${path}.defeated`, JSON.stringify([...defeated]));

      // Asking for the other set now: refused, as it can't be loaded on top.
      receivers.get('load')!({
        data: JSON.stringify({ ...written, pluginSet: 'civ1-enhanced' }),
      });

      await until(loadFinished);

      // And for a hidden one: refused too, without naming it.
      receivers.get('load')!({
        data: JSON.stringify({ ...written, pluginSet: 'civ2' }),
      });

      await until(() => loadFailures().length >= 2);

      report(written, loadFailure(), loadFailures()[1] ?? null);

      return;
    }

    if (name === 'civ2') {
      // What the page asks before New Game (#668): which sets, with no art beyond Civ1's, with Civ2's, and with only
      //  the pixel art that ships. None loads anything.
      const protocol: { [request: string]: unknown } = {
        withoutArt: await ask('pluginSets', ['civ1']),
        withArt: await ask('pluginSets', ['civ1', 'civ2']),
        withPixelArt: await ask('pluginSets', [
          'civ1-pixelart',
          'hex-pixelart',
          'iso-pixelart',
        ]),
        withBoth: await ask('pluginSets', ['iso-pixelart', 'civ2']),
      };

      protocol.loadedRules = ruleRegistryInstance.entries().length;
      // The game chosen: civ2, loaded, and so what the setup asks next comes from it.
      protocol.chosen = await ask('choosePluginSet', 'civ2');
      protocol.after = await ask('pluginSets', ['civ1', 'civ2']);
      protocol.difficulties = (await ask('difficulties', null)).map(
        ({ name }: { name: string }) => name
      );
      protocol.aiClients = await ask('aiClients', null);

      // Another game now is refused: the page starts another worker for it.
      try {
        await ask('choosePluginSet', 'civ1-enhanced');
        protocol.refusedOther = null;
      } catch (error) {
        protocol.refusedOther = (error as Error).message;
      }

      Object.entries({
        topologyId: 'staggered-iso',
        width: 40,
        height: 32,
        difficulty: 'Chieftain',
        seats: [{ kind: 'human' }, { kind: 'computer' }, { kind: 'computer' }],
        ruleSets: CIV2_RULE_SETS,
      }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      receivers.get('start')!(null);

      if (!(await until(() => turns >= 2))) {
        throw new Error(
          `the civ2 game never reached its second turn: ${JSON.stringify(
            sent.filter(({ channel }) => channel === 'workerError')
          )}`
        );
      }

      // One of each of the diplomacy's records and proposals, as a game with talks would have them.
      civ2DiplomacyRecords();

      // And trade routes between the first two cities, one with its goods and one from before routes had any, with the
      //  record there was of them then, and a unit's goods.
      const [holder, partner] = cityRegistryInstance.entries(),
        [carrier] = unitRegistryInstance.entries();

      if (holder && partner) {
        tradeRouteRegistryInstance.register(
          new TradeRoute(holder, partner, 'Wine'),
          new TradeRoute(partner, holder)
        );
        pendingEffectRegistryInstance.register(
          new PendingEffect(ROUTE_GOODS, partner, {
            partner: holder.id(),
            goods: 'Hides',
          })
        );
      }

      if (carrier) {
        setUnitGoods(carrier, 'Silk');
      }

      // And the endgame's state (M2e part 1).
      const rebelCivilization = civ2Endgame();

      protocol.rebelCivilization = rebelCivilization;
      protocol.endgame = civ2EndgameState(rebelCivilization);

      // With the city that has broken away.
      protocol.goods = goodsRecords();

      const written = saved();

      writeFileSync(path, JSON.stringify(written));

      report(written, null, null, protocol);

      return;
    }

    if (name === 'civ1-ai') {
      report(null, null, null, { aiClients: await ask('aiClients', null) });

      return;
    }

    if (name === 'unoffered') {
      // What the page asks before a new game: the set is told to it, saying New Game doesn't offer it.
      const protocol: { [request: string]: unknown } = {
        before: await ask('pluginSets', []),
      };

      // Chosen by its id, as what starts it asks, and played as any set is.
      // A set there isn't is refused naming the sets New Game offers, and not this one.
      try {
        await ask('choosePluginSet', 'civ9');
        protocol.refusedUnknown = null;
      } catch (error) {
        protocol.refusedUnknown = (error as Error).message;
      }

      protocol.chosen = await ask('choosePluginSet', UNOFFERED_SET);
      protocol.after = (await ask('pluginSets', [])).chosen;
      protocol.ownPlugin = defaultGame.advances
        .entries()
        .some((Advance) => typeNameOf(Advance) === 'SetFixtureAdvance');

      try {
        await ask('choosePluginSet', 'civ1-enhanced');
        protocol.refusedOther = null;
      } catch (error) {
        protocol.refusedOther = (error as Error).message;
      }

      // Started as the Scenarios menu starts one (#2353): the seats the worker told of, one of them a person's, with
      //  the level. The size is this suite's own, as the fixture has no map of its own to fix it.
      Object.entries({
        width: 40,
        height: 25,
      }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      await ask(
        'setOptions',
        scenarioOptions(
          (protocol.before as any).sets.find(
            ({ id }: { id: string }) => id === UNOFFERED_SET
          ).scenario,
          'Roman',
          'Chieftain'
        )
      );

      receivers.get('start')!(null);

      if (!(await until(() => turns >= 2))) {
        throw new Error(
          `the unoffered set's game never reached its second turn: ${JSON.stringify(
            sent.filter(({ channel }) => channel === 'workerError')
          )}`
        );
      }

      const written = saved();

      writeFileSync(path, JSON.stringify(written));

      // Then ended for a reason of the scenario's own (#2353), which nothing here knows: what the page is told.
      endGame(
        'fixture-ending',
        null,
        gameResultRegistryInstance,
        ruleRegistryInstance,
        turnInstance
      );
      // An ordinary rule set's game lacks nothing (#2353).
      protocol.lacks = [
        await ask('gameLacks', null),
        await ask('cityFounders', null),
        (await ask('civilizationScore', null)).terms.map(
          ({ term }: { term: string }) => term
        ),
      ];
      protocol.ending =
        sent.find(({ channel }) => channel === 'gameOver')?.data ?? null;

      report(written, null, null, protocol);

      return;
    }

    const read = JSON.parse(readFileSync(path, 'utf8'));

    if (existsSync(`${path}.defeated`)) {
      JSON.parse(readFileSync(`${path}.defeated`, 'utf8')).forEach(
        (civilization: string): void => {
          defeated.add(civilization);
        }
      );
    }

    if (name === 'load-without') {
      delete read.pluginSet;
      // As every plugin installed was loaded before there were sets, its twelve extra civilizations' package among them,
      //  which the Civilizations add-on has taken the place of (#2298).
      read.engine.plugins['@civ-clone/civ1-world-civilizations'] = '0.1.4';
    }

    if (name === 'load-unknown') {
      read.pluginSet = 'civ9';
    }

    // Before the load, what a page reloaded to load it asks: which sets there are, which fixes none.
    const before =
      name === 'load-civ2' ? await ask('pluginSets', ['civ1', 'civ2']) : null;

    // One from before sets is a save made by an older version, loaded fixed (`saveRepairs.ts`).
    receivers.get('load')!({
      data: JSON.stringify(read),
      ...(name === 'load-without'
        ? { repair: { name: 'without (fixed)' } }
        : {}),
    });

    if (!(await until(loadFinished))) {
      throw new Error('the load never finished');
    }

    report(
      loadFailure() === null ? saved() : null,
      null,
      null,
      before === null
        ? null
        : {
            before,
            ...(loadedState ?? {}),
          }
    );
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  if (
    ![
      'civ1',
      'civ1-ai',
      'load',
      'load-without',
      'load-unknown',
      'civ2',
      'load-civ2',
      'unoffered',
      'load-unoffered',
      'load-uninstalled',
    ].includes(scenario) ||
    !file
  ) {
    process.stderr.write(`FAIL pluginSets: bad scenario '${scenario}'\n`);
    process.exit(1);
  }

  // `lib/seed` sends every `Math.random` call to the game's own seeded stream, so a module that draws as it loads
  //  moves the game on by that many draws and it plays out another way, with nothing to say why. Said here, before the
  //  game starts, instead: everything this file loads has loaded by now.
  if (mathRandomCalls() !== 0) {
    process.stderr.write(
      `FAIL pluginSets: ${mathRandomCalls()} call(s) to Math.random before the '${scenario}' game started. Something this suite loads draws from it as it loads, which moves the seeded game on: load it where it is used, in the checks, not as the suite loads.\n`
    );
    process.exit(1);
  }

  play(scenario, file);
} else {
  const failures: string[] = [];
  let checks = 0,
    finished = false;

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
      process.stderr.write('FAIL pluginSets: stopped before the checks ran\n');
      process.exitCode = 1;
    }
  });

  // How a set is worked out, on plugins made up for it.
  const plugin = (
      name: string,
      dependencies: string[] = [],
      conflicts: string[] = []
    ) => ({ name, dependencies, conflicts }),
    made = [
      plugin('@x/c', ['@x/a', '@x/library', 'not-a-plugin']),
      plugin('@x/a'),
      plugin('@x/b', ['@x/a']),
      plugin('@x/d'),
      plugin('@x/e', [], ['@x/d']),
      plugin('@x/through-library'),
    ],
    libraries = (name: string) =>
      name === '@x/library' ? ['@x/through-library'] : null,
    resolved = resolvePluginSets(
      {
        one: { rules: '@x/rules-one', plugins: ['@x/c'] },
        two: { extends: 'one', plugins: ['@x/b', '@x/d'] },
        three: { extends: 'two', rules: '@x/rules-three', plugins: ['@x/e'] },
      },
      made,
      libraries
    );

  expect(
    'a set is the plugins it names and everything they depend on, through libraries too, in name order, with its own rules or those of the set it extends',
    resolved.sets.map(({ id, plugins, rules }: any) => [id, plugins, rules]),
    [
      ['one', ['@x/a', '@x/c', '@x/through-library'], '@x/rules-one'],
      [
        'two',
        ['@x/a', '@x/b', '@x/c', '@x/d', '@x/through-library'],
        '@x/rules-one',
      ],
      [
        'three',
        ['@x/a', '@x/b', '@x/c', '@x/d', '@x/e', '@x/through-library'],
        '@x/rules-three',
      ],
    ]
  );
  {
    const mapped = (map: unknown, more: object = {}) =>
      resolvePluginSets(
        {
          one: { rules: '@x/rules', plugins: ['@x/a'], map },
          two: { extends: 'one', plugins: [], ...more },
          three: { rules: '@x/rules', plugins: ['@x/a'] },
        },
        [plugin('@x/a')]
      );

    expect(
      "a set starts on the map it names, or that of the set it extends, and on the page's usual where neither says",
      [mapped('3d'), mapped('3d', { map: '2d' })].map(({ sets, problems }) => [
        sets.map(({ map }: { map: unknown }) => map),
        problems,
      ]),
      [
        [['3d', '3d', null], []],
        [['3d', '2d', null], []],
      ]
    );
    expect("a map there isn't is a problem", mapped('4d').problems, [
      'set one has `map` "4d", which isn\'t "2d" or "3d"',
    ]);
  }

  expect(
    'two plugins in one set where one conflicts with the other are a problem',
    resolved.problems,
    ['set three has @x/e, which conflicts with @x/d']
  );
  expect(
    'as are a plugin no set loads, a plugin a set names that is not installed, a set extending one there is not, and a set with no rules',
    resolvePluginSets(
      {
        one: { rules: '@x/rules', plugins: ['@x/a', '@x/missing'] },
        two: { extends: 'none', plugins: [] },
      },
      [plugin('@x/a'), plugin('@x/b')]
    ).problems,
    [
      "set one names @x/missing, which isn't an installed plugin",
      "set two extends none, which there isn't",
      'set two has no worker rules (`rules`)',
      '@x/b is installed, but no set loads it: add it to a set, or to `excludes`',
    ]
  );

  expect(
    'as are a set whose `hidden` is not true or false, and a conflict (`civ-clone.conflicts`) naming something that is not an installed plugin',
    resolvePluginSets(
      {
        one: { rules: '@x/rules', plugins: ['@x/a'], hidden: 'yes' },
        two: { rules: '@x/rules', plugins: ['@x/b'], hidden: false },
      },
      [plugin('@x/a'), plugin('@x/b')],
      () => null,
      { '@x/a': ['@x/b', '@x/typo'], '@x/missing': ['@x/a'] }
    ).problems,
    [
      'set one has `hidden` "yes", which isn\'t true or false',
      "`civ-clone.conflicts` names @x/typo, which isn't an installed plugin",
      "`civ-clone.conflicts` names @x/missing, which isn't an installed plugin",
    ]
  );

  // A set a plugin declares itself (#2352), `civ-clone.set` in its own `package.json`: taken with the root's.
  const declaring = (
      name: string,
      set: unknown,
      dependencies: string[] = []
    ) => ({ ...plugin(name, dependencies), set }),
    declared = resolvePluginSets(
      { one: { rules: '@x/rules', plugins: ['@x/a'] } },
      [
        plugin('@x/a'),
        plugin('@x/units'),
        { ...plugin('@x/extra'), addOn: { id: 'extra' } },
        // One New Game doesn't offer, with a default add-on of its own.
        declaring(
          '@x/scenario',
          {
            id: 'scenario',
            extends: 'one',
            plugins: ['@x/scenario'],
            offered: false,
            defaultAddOns: ['extra'],
          },
          ['@x/units']
        ),
        // Built on another plugin's set, and its own package reached through one it names.
        declaring('@x/sequel-core', {
          id: 'sequel',
          extends: 'scenario',
          plugins: ['@x/sequel'],
        }),
        plugin('@x/sequel', ['@x/sequel-core']),
      ]
    );

  expect(
    "a plugin may declare a set, which is taken after the root's and is a set like any other: built on one of theirs or another plugin's, with its own add-ons, and offered unless it says otherwise, whatever the set it extends says",
    [
      declared.problems,
      declared.sets.map(
        ({ id, plugins, rules, offered, defaultAddOns }: any) => [
          id,
          plugins,
          rules,
          offered,
          defaultAddOns,
        ]
      ),
      declared.addOns.map(({ id, sets }: any) => [id, sets]),
    ],
    [
      [],
      [
        ['one', ['@x/a'], '@x/rules', true, []],
        [
          'scenario',
          ['@x/a', '@x/scenario', '@x/units'],
          '@x/rules',
          false,
          ['extra'],
        ],
        [
          'sequel',
          ['@x/a', '@x/scenario', '@x/sequel', '@x/sequel-core', '@x/units'],
          '@x/rules',
          true,
          ['extra'],
        ],
      ],
      [['extra', ['one', 'scenario', 'sequel']]],
    ]
  );

  const declaredProblems = (...declarations: unknown[]): string[] =>
      resolvePluginSets({ one: { rules: '@x/rules', plugins: ['@x/a'] } }, [
        plugin('@x/a'),
        ...declarations,
      ]).problems,
    scenario = (name: string, more: { [key: string]: unknown } = {}) =>
      declaring(name, { id: 's', extends: 'one', plugins: [name], ...more }),
    stray = (name: string): string =>
      `${name} is installed, but no set loads it: add it to a set, or to \`excludes\``;

  expect(
    "a set declared twice, by a plugin and the root or by two plugins, one whose package isn't among its plugins, one that extends a set there isn't, a declaration without an id, and an `offered` that isn't true or false are problems",
    [
      declaredProblems(declaring('@x/s', { id: 'one', plugins: ['@x/s'] })),
      declaredProblems(scenario('@x/s'), scenario('@x/t')),
      declaredProblems(scenario('@x/s', { plugins: [] })),
      declaredProblems(scenario('@x/s', { extends: 'none' })),
      declaredProblems(declaring('@x/s', { plugins: ['@x/s'] })),
      declaredProblems(declaring('@x/s', 'scenario')),
      declaredProblems(scenario('@x/s', { offered: 'no' })),
    ],
    [
      [
        '@x/s declares the set one, which `civ-clone.sets` has already',
        stray('@x/s'),
      ],
      ['@x/t and @x/s both declare the set s', stray('@x/t')],
      [
        "@x/s declares the set s, and isn't one of its plugins: name it in the set's `plugins`",
        stray('@x/s'),
      ],
      [
        "set s extends none, which there isn't",
        'set s has no worker rules (`rules`)',
      ],
      [
        '@x/s has `civ-clone.set` {"plugins":["@x/s"]}, which isn\'t `{ "id": "…", … }`',
        stray('@x/s'),
      ],
      [
        '@x/s has `civ-clone.set` "scenario", which isn\'t `{ "id": "…", … }`',
        stray('@x/s'),
      ],
      ['set s has `offered` "no", which isn\'t true or false'],
    ]
  );
  // A scenario (#2353): what a set says of itself for the Scenarios menu.
  const seats = [
      { civilization: 'Wei', leader: 'CaoCao', choosable: true },
      { civilization: 'Shu', choosable: false },
    ],
    scenarioOf = (
      declarations: unknown[],
      scenarios?: { [id: string]: unknown },
      root: { [id: string]: unknown } = {}
    ) =>
      resolvePluginSets(
        { one: { rules: '@x/rules', plugins: ['@x/a'] }, ...root },
        [plugin('@x/a'), ...declarations],
        undefined,
        undefined,
        scenarios
      ),
    asScenario = (value: unknown, more: { [key: string]: unknown } = {}) =>
      scenarioOf([
        scenario('@x/s', { offered: false, scenario: value, ...more }),
      ]);

  expect(
    "a set says it is a scenario with its seats, in their order, each a civilization, its leader where it has one and whether a person may play it, and its grid where it isn't square: recorded as said, less anything else, as its own setting, which a set built on it hasn't",
    [
      asScenario({ seats, topologyId: 'hex-odd-r', map: 'ignored' }).problems,
      scenarioOf([
        scenario('@x/s', {
          offered: false,
          scenario: { seats: [{ ...seats[0], colour: 'ignored' }, seats[1]] },
        }),
        declaring('@x/t', { id: 't', extends: 's', plugins: ['@x/t'] }),
      ]).sets.map(({ id, scenario }: any) => [id, scenario]),
      asScenario({ seats, topologyId: 'hex-odd-r', map: 'ignored' }).sets[1]
        .scenario,
    ],
    [
      [],
      [
        ['one', null],
        ['s', { seats }],
        ['t', null],
      ],
      { seats, topologyId: 'hex-odd-r' },
    ]
  );
  expect(
    "a scenario New Game would offer, one that isn't seats, one with none, a seat without a civilization or that doesn't say whether a person may play it, a leader or grid that isn't a name, a civilization seated twice and no seat for a person are problems",
    [
      scenarioOf([scenario('@x/s', { scenario: { seats } })]).problems,
      asScenario('three-kingdoms').problems,
      asScenario({ seats: [] }).problems,
      asScenario({ seats: [{ leader: 'CaoCao', choosable: true }] }).problems,
      asScenario({ seats: [{ civilization: 'Wei' }] }).problems,
      asScenario({
        seats: [{ civilization: 'Wei', leader: 7, choosable: true }],
      }).problems,
      asScenario({ seats, topologyId: 7 }).problems,
      asScenario({ seats: [seats[0], seats[0]] }).problems,
      asScenario({ seats: [seats[1]] }).problems,
    ].map((problems) =>
      problems.map((problem: string) =>
        problem.replace(/ \{.*?\}, (?=wh)/, ' …, ')
      )
    ),
    [
      [
        'set s is a scenario (`scenario`), and New Game would offer it: a scenario has `offered: false`',
      ],
      [
        'set s has `scenario` "three-kingdoms", which isn\'t `{ "seats": [ … ] }`',
      ],
      ['set s has `scenario` …, which has no `seats`'],
      ...[0, 1, 2].map(() => [
        'set s has `scenario` …, whose seats aren\'t each `{ "civilization": "…", "leader": "…", "choosable": true or false }`, by class name',
      ]),
      ["set s has `scenario` …, whose `topologyId` isn't a grid's id"],
      ['set s has `scenario` …, which seats one civilization twice'],
      ['set s is a scenario with no seat a person may play (`choosable`)'],
    ]
  );
  expect(
    "the host may say it for a plugin's set whose plugin doesn't yet (`civ-clone.scenarios`), and it is the set's own; said for a set of the root's, for one there isn't, or beside the plugin's own, it is a problem, so it goes once the plugin says it",
    [
      scenarioOf([scenario('@x/s', { offered: false })], { s: { seats } })
        .problems,
      scenarioOf([scenario('@x/s', { offered: false })], {
        s: { seats },
      }).sets.map(({ id, scenario }: any) => [id, scenario]),
      // Held to what a scenario is, as the plugin's own is.
      scenarioOf([scenario('@x/s')], { s: { seats } }).problems,
      scenarioOf([], { one: { seats } }).problems,
      scenarioOf([], { none: { seats } }).problems,
      asScenario({ seats }, {}).problems.concat(
        scenarioOf(
          [scenario('@x/s', { offered: false, scenario: { seats } })],
          { s: { seats } }
        ).problems
      ),
    ],
    [
      [],
      [
        ['one', null],
        ['s', { seats }],
      ],
      [
        'set s is a scenario (`scenario`), and New Game would offer it: a scenario has `offered: false`',
      ],
      [
        '`civ-clone.scenarios` names "one", which isn\'t a set a plugin declares: the root\'s own sets say `scenario` themselves',
      ],
      [
        '`civ-clone.scenarios` names "none", which isn\'t a set a plugin declares: the root\'s own sets say `scenario` themselves',
      ],
      [
        '`civ-clone.scenarios` names s, and @x/s says `scenario` itself now: take it out of `civ-clone.scenarios`',
      ],
    ]
  );
  expect(
    'the one scenario civ.one lists is Three Kingdoms: its four powers in its own order, each with its leader and each a person’s to play, on the square grid',
    pluginSets.sets
      .filter(({ scenario }) => scenario !== null && scenario.listed !== false)
      .map(({ id, offered, scenario }) => [id, offered, scenario]),
    [
      [
        'three-kingdoms',
        false,
        {
          seats: [
            ['Wei', 'CaoCao'],
            ['Hebei', 'YuanShao'],
            ['Shu', 'LiuBei'],
            ['Wu', 'SunQuan'],
          ].map(([civilization, leader]) => ({
            civilization,
            leader,
            choosable: true,
          })),
          topologyId: 'square',
        },
      ],
    ]
  );
  expect(
    'and those it doesn’t are the chapters of its campaign: two sides each, one of them a person’s to play, on the square grid',
    pluginSets.sets
      .filter(({ scenario }) => scenario?.listed === false)
      .map(({ id, offered, scenario }) => [id, offered, scenario]),
    Object.entries(CHAPTERS).map(([id, seats]) => [
      id,
      false,
      {
        seats: seats.map(([civilization, leader], index) => ({
          civilization,
          leader,
          // Hastings alone is played from the second seat, as the English were there first.
          choosable: (index === 0) !== (id === 'norman-conquest-hastings'),
        })),
        topologyId: 'square',
        listed: false,
      },
    ])
  );
  expect(
    "a set's id, the root's or a plugin's, is lower-case letters, digits and hyphens, starting with a letter, as civ.one's four are: one that reads as a number would jump the order, and `__proto__` wouldn't be kept",
    [
      resolvePluginSets(
        {
          one: { rules: '@x/rules', plugins: ['@x/a'] },
          '1066': { extends: 'one', plugins: [] },
          Shouted: { extends: 'one', plugins: [] },
          // Nothing a plain object has of its own is a set to build on.
          built: { extends: 'constructor', plugins: [] },
        },
        [plugin('@x/a')]
      ),
      ...['__proto__', '1066', 'under_score'].map((id) =>
        resolvePluginSets({ one: { rules: '@x/rules', plugins: ['@x/a'] } }, [
          plugin('@x/a'),
          declaring('@x/s', { id, extends: 'one', plugins: ['@x/s'] }),
        ])
      ),
    ].map(({ problems, sets }: any) => [
      problems,
      sets.map(({ id }: any) => id),
    ]),
    [
      [
        [
          'set "1066" has an id which isn\'t lower-case letters, digits and hyphens, starting with a letter',
          'set "Shouted" has an id which isn\'t lower-case letters, digits and hyphens, starting with a letter',
          "set built extends constructor, which there isn't",
          'set built has no worker rules (`rules`)',
        ],
        ['one', 'built'],
      ],
      ...['__proto__', '1066', 'under_score'].map((id) => [
        [
          `@x/s declares the set ${JSON.stringify(
            id
          )}, which isn't lower-case letters, digits and hyphens, starting with a letter`,
          stray('@x/s'),
        ],
        ['one'],
      ]),
    ]
  );
  expect(
    "civ.one's own sets have such ids",
    Object.keys(require('../../package.json')['civ-clone'].sets).filter(
      (id) => !/^[a-z][a-z0-9-]*$/.test(id)
    ),
    []
  );

  // How the plugins are found (`tools/lib/pluginEntrypoints.js`), on packages made up for it: what a package says of
  //  itself in its own `package.json`, the set it declares (#2352) among it.
  const packages: { [directory: string]: [object, string[]] } = {
      // A plugin that declares a set, with a `main`.
      scenario: [
        {
          name: '@x/scenario',
          version: '1.2.3',
          main: 'dist/index.js',
          dependencies: { '@x/a': '*' },
          peerDependencies: { '@x/b': '*' },
          'civ-clone': {
            set: { id: 'scenario', extends: 'one', plugins: ['@x/scenario'] },
          },
        },
        ['dist/index.js'],
      ],
      a: [{ name: '@x/a', version: '0.0.1' }, ['index.js']],
      // Left out by the root, and its set with it.
      'left-out': [
        {
          name: '@x/left-out',
          version: '0.0.1',
          'civ-clone': { set: { id: 'left-out', plugins: ['@x/left-out'] } },
        },
        ['index.js'],
      ],
      // None of these three can be one of its set's plugins.
      library: [
        {
          name: '@x/library',
          'civ-clone': { set: { id: 'library', plugins: ['@x/library'] } },
        },
        [],
      ],
      'no-main': [
        {
          name: '@x/no-main',
          main: 'gone.js',
          'civ-clone': { set: { id: 'no-main', plugins: ['@x/no-main'] } },
        },
        ['index.js'],
      ],
      panel: [
        {
          name: '@x/panel',
          'civ-clone': { ui: {}, set: { id: 'panel', plugins: ['@x/panel'] } },
        },
        ['index.js'],
      ],
      'ui-own': [
        {
          name: '@x/ui-own',
          'civ-clone': { set: { id: 'own', plugins: ['@x/ui-own'] } },
        },
        ['index.js'],
      ],
      // A library and a UI package that declare none are left out quietly, as ever.
      quiet: [{ name: '@x/quiet' }, []],
      'ui-quiet': [{ name: '@x/ui-quiet' }, ['index.js']],
    },
    warned: string[] = [],
    // Asked for here, not as the suite loads: it loads `glob`, whose bundle calls `Math.random` five times as it loads
    //  (its copy of brace-expansion, making its escape tokens), and `lib/seed` sends each of those to the game's seeded
    //  stream. Loaded as the suite loads, a scenario's game would start five draws on and play out another way; the
    //  scenario's process says so now if anything does that (see `mathRandomCalls` above).
    { pluginEntrypoints } = require('../../tools/lib/pluginEntrypoints'),
    found = pluginEntrypoints({
      config: { excludes: ['left-out'], paths: ['made/*'] },
      root: '/root',
      glob: {
        sync: (pattern: string, { cwd }: { cwd: string }): string[] =>
          pattern === 'made/*'
            ? // In no order, as a filesystem lists them.
              Object.keys(packages)
                .reverse()
                .map((directory) => `${cwd}/made/${directory}`)
            : [],
      },
      fs: {
        readFileSync: (file: string): string => {
          const [, directory] = /^\/root\/made\/([^/]+)\/package\.json$/.exec(
            file
          )!;

          return JSON.stringify(packages[directory!]![0]);
        },
        existsSync: (file: string): boolean => {
          const [, directory, rest] = /^\/root\/made\/([^/]+)\/(.+)$/.exec(
            file
          )!;

          return packages[directory!]![1].includes(rest!);
        },
      },
      warn: (message: string) => void warned.push(message),
    });

  expect(
    'the plugins are the packages with an entry point, in directory order, each with what its `package.json` says of it: the set it declares among it, and none from a package the root leaves out',
    found.entrypoints,
    [
      {
        directory: 'a',
        entrypoint: '/root/made/a/index.js',
        name: '@x/a',
        version: '0.0.1',
        dependencies: [],
        conflicts: [],
        importsOnly: [],
      },
      {
        directory: 'scenario',
        entrypoint: '/root/made/scenario/dist/index.js',
        name: '@x/scenario',
        version: '1.2.3',
        dependencies: ['@x/a', '@x/b'],
        conflicts: [],
        importsOnly: [],
        set: { id: 'scenario', extends: 'one', plugins: ['@x/scenario'] },
      },
    ]
  );
  expect(
    "a package that declares a set and can't be one of its plugins is a problem: one with no entry point, or whose `main` isn't there, and a UI package, by its directory or its `civ-clone.ui`",
    [found.problems, warned],
    [
      [
        '@x/ui-own declares a set (`civ-clone.set`), and is a UI package, which is never a plugin: the package that declares a set is one of its plugins',
        '@x/panel declares a set (`civ-clone.set`), and is a UI package, which is never a plugin: the package that declares a set is one of its plugins',
        "@x/no-main declares a set (`civ-clone.set`), and has no entry point, so it isn't a plugin: the package that declares a set is one of its plugins",
        "@x/library declares a set (`civ-clone.set`), and has no entry point, so it isn't a plugin: the package that declares a set is one of its plugins",
      ],
      ['skipped @x/no-main: its main, gone.js, does not exist'],
    ]
  );
  expect(
    "and the set a plugin found that way declares is taken with the root's",
    (({ problems, sets }: any) => [problems, sets.map(({ id }: any) => id)])(
      resolvePluginSets(
        { one: { rules: '@x/rules', plugins: ['@x/a'] } },
        found.entrypoints
      )
    ),
    [[], ['one', 'scenario']]
  );

  // A set New Game doesn't offer (`offered: false`, #2352), the root's or a plugin's: never the original rules of one
  //  it does, which the setup would offer beneath that game.
  expect(
    "a set New Game offers can't have one it doesn't as its original rules; one it doesn't offer either can",
    [true, false].map(
      (offered) =>
        resolvePluginSets(
          {
            plain: { rules: '@x/rules', plugins: ['@x/a'], offered: false },
            fixed: {
              extends: 'plain',
              original: 'plain',
              plugins: ['@x/b'],
              offered,
            },
          },
          [plugin('@x/a'), plugin('@x/b')]
        ).problems
    ),
    [
      [
        'set fixed has `original` "plain", which New Game doesn\'t offer (`offered: false`)',
      ],
      [],
    ]
  );
  expect(
    "one New Game doesn't offer may have a game it does as its original rules, and can't be hidden too",
    [{}, { hidden: true }].map(
      (more) =>
        resolvePluginSets(
          {
            plain: { rules: '@x/rules', plugins: ['@x/a'] },
            scenario: {
              extends: 'plain',
              original: 'plain',
              plugins: ['@x/b'],
              offered: false,
              ...more,
            },
          },
          [plugin('@x/a'), plugin('@x/b')]
        ).problems
    ),
    [
      [],
      [
        "set scenario is `hidden` and has `offered: false`: it's one or the other, as a hidden set is offered once its art is imported",
      ],
    ]
  );

  const madeSets = [
    { id: 'shown', plugins: [], rules: '@x/rules', hidden: false },
    { id: 'hidden', plugins: [], rules: '@x/rules', hidden: true },
    {
      id: 'unoffered',
      plugins: [],
      rules: '@x/rules',
      hidden: false,
      offered: false,
    },
  ];

  expect(
    'the sets a game gets without asking must be sets, and not hidden ones',
    [
      defaultSetProblems(
        { defaultSet: 'shown', setForSavesWithoutOne: 'shown' },
        madeSets
      ),
      defaultSetProblems(
        { defaultSet: 'hidden', setForSavesWithoutOne: 'none' },
        madeSets
      ),
    ],
    [
      [],
      [
        '`civ-clone.defaultSet`, the set a new game is played with, is "hidden", which is hidden',
        '`civ-clone.setForSavesWithoutOne`, the set a save made before there were sets is fixed to, is "none", which isn\'t a set',
      ],
    ]
  );
  expect(
    "nor ones New Game doesn't offer (#2352)",
    defaultSetProblems(
      { defaultSet: 'unoffered', setForSavesWithoutOne: 'unoffered' },
      madeSets
    ),
    [
      '`civ-clone.defaultSet`, the set a new game is played with, is "unoffered", which New Game doesn\'t offer',
      '`civ-clone.setForSavesWithoutOne`, the set a save made before there were sets is fixed to, is "unoffered", which New Game doesn\'t offer',
    ]
  );

  // A set that is a game's enhanced rules names that game's original rules (`original`, #1248): another set, there.
  expect(
    "a set's original is another set's id, or it has none; anything else is a problem",
    [
      resolvePluginSets(
        {
          plain: { rules: '@x/rules', plugins: ['@x/a'] },
          fixed: { extends: 'plain', original: 'plain', plugins: ['@x/b'] },
        },
        [plugin('@x/a'), plugin('@x/b')]
      ).sets.map(({ id, original }: any) => [id, original]),
      [2, '', 'fixed', 'none'].flatMap(
        (original) =>
          resolvePluginSets(
            {
              plain: { rules: '@x/rules', plugins: ['@x/a'] },
              fixed: { extends: 'plain', original, plugins: ['@x/b'] },
            },
            [plugin('@x/a'), plugin('@x/b')]
          ).problems
      ),
    ],
    [
      [
        ['plain', null],
        ['fixed', 'plain'],
      ],
      [
        "set fixed has `original` 2, which isn't another set's id",
        'set fixed has `original` "", which isn\'t another set\'s id',
        'set fixed has `original` "fixed", which isn\'t another set\'s id',
        'set fixed has `original` "none", which isn\'t another set\'s id',
      ],
    ]
  );
  // A set drawn with art packs of its own (`tileset`, #668): offered only to a page with some of that art, and never a
  //  set a game gets without asking.
  expect(
    'a set names its art pack by tileset id, or a list of them in the order it prefers them, or none; anything else is a problem',
    [
      resolvePluginSets(
        {
          one: { rules: '@x/rules', plugins: ['@x/a'], tileset: 'pack' },
          two: { rules: '@x/rules', plugins: ['@x/b'] },
          three: {
            rules: '@x/rules',
            plugins: ['@x/a'],
            tileset: ['pack', 'hosted'],
          },
        },
        [plugin('@x/a'), plugin('@x/b')]
      ).sets.map(({ id, tilesets }: any) => [id, tilesets]),
      [2, '', [], ['pack', ''], ['pack', 3]].flatMap(
        (tileset) =>
          resolvePluginSets(
            { one: { rules: '@x/rules', plugins: ['@x/a'], tileset } },
            [plugin('@x/a')]
          ).problems
      ),
    ],
    [
      [
        ['one', ['pack']],
        ['two', []],
        ['three', ['pack', 'hosted']],
      ],
      [
        "set one has `tileset` 2, which isn't a tileset's id or a list of them",
        'set one has `tileset` "", which isn\'t a tileset\'s id or a list of them',
        "set one has `tileset` [], which isn't a tileset's id or a list of them",
        'set one has `tileset` ["pack",""], which isn\'t a tileset\'s id or a list of them',
        'set one has `tileset` ["pack",3], which isn\'t a tileset\'s id or a list of them',
      ],
    ]
  );
  expect(
    'a set built on one with art of its own must name its art too, however far down, or it is a problem',
    [
      resolvePluginSets(
        {
          art: { rules: '@x/rules', plugins: ['@x/a'], tileset: 'pack' },
          child: { extends: 'art', plugins: ['@x/b'] },
          grandchild: { extends: 'child', plugins: [] },
          named: { extends: 'art', plugins: [], tileset: 'pack' },
          listed: {
            rules: '@x/rules',
            plugins: [],
            tileset: ['pack', 'hosted'],
          },
          'listed-child': { extends: 'listed', plugins: [] },
        },
        [plugin('@x/a'), plugin('@x/b')]
      ).problems,
    ],
    [
      [
        'set child extends art, which is drawn with the pack art, but names no `tileset` of its own',
        'set grandchild extends art, which is drawn with the pack art, but names no `tileset` of its own',
        'set listed-child extends listed, which is drawn with the pack or hosted art, but names no `tileset` of its own',
      ],
    ]
  );
  expect(
    'the sets a game gets without asking need no art of their own',
    defaultSetProblems({ defaultSet: 'art', setForSavesWithoutOne: 'art' }, [
      {
        id: 'art',
        plugins: [],
        rules: '@x/rules',
        hidden: false,
        tilesets: ['pack', 'hosted'],
      },
    ]),
    [
      '`civ-clone.defaultSet`, the set a new game is played with, is "art", which needs the pack or hosted art',
      '`civ-clone.setForSavesWithoutOne`, the set a save made before there were sets is fixed to, is "art", which needs the pack or hosted art',
    ]
  );
  expect(
    'a set with art of its own is offered once some of that art is there, hidden or not; any other unless it is hidden',
    [
      [true, false].flatMap((hidden) =>
        [[], ['pack'], ['hosted'], ['other']].map((tilesets) =>
          isOffered({ hidden, tilesets: ['pack', 'hosted'] }, tilesets)
        )
      ),
      [true, false].map((hidden) =>
        isOffered({ hidden, tilesets: [] }, ['pack'])
      ),
    ],
    [
      [false, true, true, false, false, true, true, false],
      [false, true],
    ]
  );
  expect(
    'and is drawn with the first of its art the page has, in its order, whatever order the page names them in',
    [[], ['hosted'], ['pack'], ['hosted', 'pack'], ['other']].map((tilesets) =>
      drawnWith({ tilesets: ['pack', 'hosted'] }, tilesets)
    ),
    [null, 'hosted', 'pack', 'pack', null]
  );

  // What a package only imports (`civ-clone.importsOnly`) isn't followed from it, but is still loaded when named or
  //  reached another way.
  const importer = (
      name: string,
      dependencies: string[],
      importsOnly: string[]
    ) => ({ ...plugin(name, dependencies), importsOnly }),
    importing = [
      importer('@x/ai', ['@x/shared', '@x/rules-a-unit'], ['@x/rules-a-unit']),
      plugin('@x/shared'),
      plugin('@x/rules-a-unit', ['@x/rules-a-world']),
      plugin('@x/rules-a-world'),
      plugin('@x/through-library'),
      plugin('@x/only-imported-by-library'),
    ],
    importingLibraries = (name: string) =>
      name === '@x/library'
        ? followedDependencies({
            dependencies: ['@x/through-library', '@x/only-imported-by-library'],
            importsOnly: ['@x/only-imported-by-library'],
          })
        : null,
    setsOf = (sets: { [id: string]: { plugins: string[] } }) =>
      resolvePluginSets(
        Object.fromEntries(
          Object.entries(sets).map(([id, set]) => [
            id,
            { rules: '@x/rules', ...set },
          ])
        ),
        [
          ...importing,
          importer('@x/importing-library-user', ['@x/library'], []),
          importer('@x/plain', ['@x/rules-a-unit'], []),
        ],
        importingLibraries
      ).sets.map(({ id, plugins }: any) => [id, plugins]);

  expect(
    'a dependency a plugin only imports is not loaded with it, nor what that dependency depends on',
    setsOf({ b: { plugins: ['@x/ai'] } }),
    [['b', ['@x/ai', '@x/shared']]]
  );
  expect(
    'but it is when the set names it, or another plugin in the set depends on it',
    setsOf({
      a: { plugins: ['@x/ai', '@x/rules-a-unit'] },
      plain: { plugins: ['@x/ai', '@x/plain'] },
    }),
    [
      ['a', ['@x/ai', '@x/rules-a-unit', '@x/rules-a-world', '@x/shared']],
      [
        'plain',
        [
          '@x/ai',
          '@x/plain',
          '@x/rules-a-unit',
          '@x/rules-a-world',
          '@x/shared',
        ],
      ],
    ]
  );
  expect(
    'and a library that only imports a package does not bring it in either',
    setsOf({ library: { plugins: ['@x/importing-library-user'] } }),
    [['library', ['@x/importing-library-user', '@x/through-library']]]
  );
  expect(
    'and a package only some other package imports is still a plugin no set loads',
    resolvePluginSets(
      { b: { rules: '@x/rules', plugins: ['@x/ai'] } },
      importing.slice(0, 3)
    ).problems,
    [
      '@x/rules-a-unit is installed, but no set loads it: add it to a set, or to `excludes`',
    ]
  );

  // civ.one's sets, as `buildPluginList.js` wrote them.
  const civ1 = pluginSets.sets.find(({ id }) => id === 'civ1')!,
    enhanced = pluginSets.sets.find(({ id }) => id === 'civ1-enhanced')!,
    civ2 = pluginSets.sets.find(({ id }) => id === 'civ2')!,
    civ2Enhanced = pluginSets.sets.find(({ id }) => id === 'civ2-enhanced')!,
    installed = Object.keys(pluginSets.loaders).filter(
      (name) => !pluginSets.sets.some(({ rules }) => rules === name)
    ),
    byPackageName = (a: string, b: string): number =>
      a.replace('@civ-clone/', '') < b.replace('@civ-clone/', '') ? -1 : 1,
    extras = EXTRA_CIVILIZATIONS.map(
      (civilization) =>
        `@civ-clone/base-civilization-${civilization.toLowerCase()}`
    ),
    civ2Packages = installed.filter((name) =>
      name.startsWith('@civ-clone/civ2-')
    ),
    config = require('../../package.json')['civ-clone'],
    // A set as it is declared, and the package that declares it (#2352): the root's entry, or the `civ-clone.set` of
    //  the plugin among its own plugins that declares it.
    declarationOf = (id: string): Declaration => {
      if (config.sets[id] !== undefined) {
        return { set: config.sets[id], by: null };
      }

      for (const name of pluginSets.sets.find((set) => set.id === id)
        ?.plugins ?? []) {
        const own = JSON.parse(
          readFileSync(
            // From the repository's root, where the suites run: the suite itself is a bundle somewhere else.
            join(process.cwd(), 'node_modules', name, 'package.json'),
            'utf8'
          )
        )['civ-clone']?.set;

        if (own?.id === id) {
          return { set: own, by: name };
        }
      }

      throw new Error(`nothing declares the set ${id}`);
    },
    // The packages from a plugin's own repository a set loads as part of its rules (#1825), each named in its
    //  `fromPlugins`, with those of the set it extends: Civ2's Leonardo's Workshop, from Upgrades.
    fromPluginsOf = (id: string): string[] => {
      const { set } = declarationOf(id);

      return [
        ...(set.extends === undefined ? [] : fromPluginsOf(set.extends)),
        ...(set.fromPlugins ?? []),
      ];
    },
    civ2Only = [
      ...civ2Packages,
      ...CIV2_ONLY_TRAITS,
      ...CIV2_ONLY_TERMS,
      ...CIV2_CITY_STATES,
      // What makes its worlds, and Civilization III's. It registers nothing by itself.
      '@civ-clone/base-random-world',
      ...fromPluginsOf('civ2'),
    ].sort(byPackageName),
    // What only the installed add-ons bring (#1817): their own packages, the glue their `when` names, and their UI
    //  packages' worker parts, less what civ1 loads anyway. One leaking into civ1-enhanced alone fails below; one
    //  leaking into every set fails the check on the plugins' repositories.
    addOnOnly = [
      ...pluginSets.addOns.flatMap(({ plugins }) => plugins),
      ...pluginSets.also.map(({ name }) => name),
      ...pluginSets.ui.flatMap(({ worker }) => (worker ? [worker] : [])),
    ].filter((name) => !civ1.plugins.includes(name)),
    // What only a set a plugin declares has (#2352): its own package and what that brings, such as core-scenario.
    declaredSetOnly = [
      ...new Set(
        pluginSets.sets
          .filter(({ id }) => DECLARED_SETS.includes(id))
          .flatMap(({ plugins }) => plugins)
          .filter((name) => !civ1.plugins.includes(name))
      ),
    ],
    // What only Civilization III's set has (#2548): its rules, and the packages no other set uses.
    civ3Only = pluginSets.sets
      .find(({ id }) => id === 'civ3')!
      .plugins.filter((name) => !civ1.plugins.includes(name)),
    // And what only Civilization IV's has (#2604), but for what it shares with that one.
    civ4Only = pluginSets.sets
      .find(({ id }) => id === 'civ4')!
      .plugins.filter(
        (name) => !civ1.plugins.includes(name) && !civ3Only.includes(name)
      ),
    // What a set has of its own and an add-on brings to the others: Leonardo's Workshop, Civ2's and Upgrades', and
    //  what knows a city state.
    sharedWithAddOns = [
      ...CIV2_CITY_STATES,
      '@civ-clone/base-yield-culture',
      '@civ-clone/leonardos-workshop',
      // Civilization IV's Monument (#2604), which is Culture's.
      ...CIV4_FROM_PLUGINS,
    ],
    // civ2-enhanced is the civ2-enhanced set's own, as civ1-enhanced is civ1-enhanced's.
    civ2SetOnly = [
      ...civ2Only.filter((name) => name !== '@civ-clone/civ2-enhanced'),
      // Civ2's own civilizations that Civ1's rules have only from the Civilizations add-on (#2298).
      ...['Japanese', 'Sioux', 'Viking'].map(
        (civilization) =>
          `@civ-clone/base-civilization-${civilization.toLowerCase()}`
      ),
    ].sort(byPackageName);

  expect(
    'civ.one has civ1, civ1-enhanced, civ2 and civ2-enhanced, then the sets its plugins declare (#2352), and plays civ1-enhanced, as are saves from before sets',
    [
      pluginSets.sets.map(({ id }) => id),
      pluginSets.default,
      pluginSets.withoutOne,
    ],
    [
      ['civ1', 'civ1-enhanced', 'civ2', 'civ2-enhanced', ...UNOFFERED_SETS],
      'civ1-enhanced',
      'civ1-enhanced',
    ]
  );
  expect(
    "New Game offers what it did before a plugin declared a set, each the root's: none of the plugins' sets is offered, nor are Civilization III (#2548) and Civilization IV (#2604)",
    [
      pluginSets.sets
        .filter(({ offered }) => offered !== false)
        .map(({ id }) => id),
      pluginSets.sets
        .filter(({ offered }) => offered === false)
        .map(({ id }) => id),
      DECLARED_SETS.filter((id) => config.sets[id] !== undefined),
    ],
    [['civ1', 'civ1-enhanced', 'civ2', 'civ2-enhanced'], UNOFFERED_SETS, []]
  );
  expect(
    'civ2 and civ2-enhanced are hidden, so a page with none of their art is offered only the two Civ1 sets',
    [
      pluginSets.sets.map(({ id, hidden }) => [id, hidden]),
      offeredSets(pluginsFrom(pluginSets)).map(({ id }) => id),
    ],
    [
      [
        ['civ1', false],
        ['civ1-enhanced', false],
        ['civ2', true],
        ['civ2-enhanced', true],
        ...UNOFFERED_SETS.map((id) => [id, false]),
      ],
      // With the plugins' sets, which New Game never lists (#2352): they need no art and are told to every page, saying so.
      ['civ1', 'civ1-enhanced', ...DECLARED_SETS],
    ]
  );
  expect(
    'they are drawn with Civ2’s art, or else the isometric pixel art, then the square and hex pixel art for those grids (#1249), so a page with either is offered both Civ2 sets too',
    [
      pluginSets.sets.map(({ id, tilesets }) => [id, tilesets]),
      [
        ['civ1', 'civ2'],
        ['civ1-pixelart', 'iso-pixelart'],
        ['civ2', 'iso-pixelart'],
      ].map((tilesets) =>
        offeredSets(pluginsFrom(pluginSets), tilesets).map((set) => [
          set.id,
          drawnWith(set, tilesets),
        ])
      ),
    ],
    [
      [
        ['civ1', []],
        ['civ1-enhanced', []],
        ['civ2', ['civ2', 'iso-pixelart', 'civ1-pixelart', 'hex-pixelart']],
        [
          'civ2-enhanced',
          ['civ2', 'iso-pixelart', 'civ1-pixelart', 'hex-pixelart'],
        ],
        ['civ3', ['civ3', 'iso-pixelart', 'civ1-pixelart', 'hex-pixelart']],
        // Its world is laid out on squares alone, so other grids' art would start a game it refuses.
        ['civ4', ['civ1-pixelart']],
        ...DECLARED_SETS.map((id) => [id, []]),
      ],
      [
        ['civ2', null, null],
        ['iso-pixelart', 'iso-pixelart', 'civ1-pixelart'],
        ['civ2', 'iso-pixelart', null],
      ].map(([civ2, civ3, civ4]) => [
        ['civ1', null],
        ['civ1-enhanced', null],
        ['civ2', civ2],
        ['civ2-enhanced', civ2],
        // Told to a page with some of its art, as Civ2's are, and listed by none unasked.
        ...(civ3 === null ? [] : [['civ3', civ3]]),
        ...(civ4 === null ? [] : [['civ4', civ4]]),
        ...DECLARED_SETS.map((id) => [id, null]),
      ]),
    ]
  );
  // Every package installed from a plugin's own repository (#1825), read from the root's specs rather than from the
  //  sets, so one that leaks into every set at once still fails.
  const pluginRepositories = new Map(
      Object.entries(
        require('../../package.json').dependencies as { [name: string]: string }
      ).flatMap(([name, spec]): [string, string][] => {
        const [, repository] =
          /^github:(civ-clone\/plugin-[^#]+)/.exec(spec) ?? [];

        return repository === undefined ? [] : [[name, repository]];
      })
    ),
    fromPluginRepositories = [...pluginRepositories.keys()];

  expect(
    'civ.one installs the 79 packages of Religion, Natural Wonders, Promotions, Culture, Upgrades, Strategic resources, Deals, Civilizations, City states, Great people, Three Kingdoms and the Norman Conquest from their own repositories',
    fromPluginRepositories.length,
    79
  );
  expect(
    "a set loads a package from a plugin's repository only where it says so, by name: Civ2's Leonardo's Workshop, which is the Upgrades plugin's, Civilization III's culture yield, which is the Culture plugin's, and Civilization IV's, with its Monument",
    pluginSets.sets.map(({ id }) => [id, fromPluginsOf(id)]),
    [
      ['civ1', []],
      ['civ1-enhanced', []],
      ['civ2', ['@civ-clone/leonardos-workshop']],
      ['civ2-enhanced', ['@civ-clone/leonardos-workshop']],
      ['civ3', ['@civ-clone/base-yield-culture']],
      ['civ4', CIV4_FROM_PLUGINS],
      // A plugin's set is made of its own repository's packages, which it doesn't name twice (#2352).
      ...DECLARED_SETS.map((id) => [id, []]),
    ]
  );
  expect(
    "and each it names is from a plugin's repository, one of its plugins, and, but for Leonardo's Workshop, the culture yield and the Monument, nothing only an add-on brings: its own package, a package it depends on, its glue or its UI worker",
    pluginSets.sets.flatMap(({ id, plugins }) =>
      fromPluginsOf(id)
        .filter(
          (name) =>
            !fromPluginRepositories.includes(name) ||
            !plugins.includes(name) ||
            (addOnOnly.includes(name) && !sharedWithAddOns.includes(name)) ||
            pluginSets.addOns.some(({ package: own }) => own === name) ||
            pluginSets.also.some(({ name: glue }) => glue === name) ||
            pluginSets.ui.some(({ worker }) => worker === name)
        )
        .map((name) => `${id}: ${name}`)
    ),
    []
  );
  expect(
    "no set loads any other package from a plugin's repository, nor an add-on's glue or its UI worker",
    pluginSets.sets.flatMap(({ id, plugins }) =>
      plugins
        .filter(
          (name) =>
            strayRepositoryPackages(
              [{ id, plugins }],
              declarationOf,
              (other) => pluginRepositories.get(other) ?? null
            ).includes(`${id}: ${name}`) ||
            pluginSets.addOns.some(({ package: own }) => own === name) ||
            pluginSets.also.some(({ name: glue }) => glue === name) ||
            pluginSets.ui.some(({ worker }) => worker === name)
        )
        .map((name) => `${id}: ${name}`)
    ),
    []
  );
  expect(
    "a set a plugin declares (#2352) loads its own repository's packages without naming them, and another plugin's only by name, as does a set built on it; a set of the root's names each",
    strayRepositoryPackages(
      [
        { id: 'base', plugins: ['@x/a'] },
        {
          id: 'scenario',
          plugins: ['@x/a', '@s/scenario', '@s/units', '@o/named', '@o/stray'],
        },
        {
          id: 'sequel',
          plugins: [
            '@x/a',
            '@s/scenario',
            '@s/units',
            '@o/named',
            '@o/stray',
            '@q/sequel',
          ],
        },
        { id: 'rooted', plugins: ['@x/a', '@s/units', '@o/named'] },
      ],
      (id) =>
        ((
          {
            base: { set: {}, by: null },
            scenario: {
              set: { extends: 'base', fromPlugins: ['@o/named'] },
              by: '@s/scenario',
            },
            sequel: { set: { extends: 'scenario' }, by: '@q/sequel' },
            rooted: {
              set: { extends: 'base', fromPlugins: ['@o/named'] },
              by: null,
            },
          } as { [id: string]: Declaration }
        )[id]!),
      (name) =>
        ({ '@s': 'plugin-s', '@o': 'plugin-o', '@q': 'plugin-q' }[
          name.split('/')[0]!
        ] ?? null)
    ),
    ['scenario: @o/stray', 'sequel: @o/stray', 'rooted: @s/units']
  );
  expect(
    'civ1-enhanced is every plugin installed but the civ2 packages, the traits only Civ2 uses, what only Civilization III and Civilization IV have and what only add-ons bring, as every game was played with before there were sets',
    enhanced.plugins,
    installed
      .filter(
        (name) =>
          !civ2Only.includes(name) &&
          !addOnOnly.includes(name) &&
          !declaredSetOnly.includes(name) &&
          !civ3Only.includes(name) &&
          !civ4Only.includes(name)
      )
      .sort(byPackageName)
  );
  expect(
    "a set a plugin declares has, beyond the set it is built on, only its own repository's packages and what they depend on: Three Kingdoms and the Norman Conquest's chapters, core-scenario, core-objective for their storylines, core-landmark for their maps' names, base-battle for how they fight, and the Three Kingdoms' officers, supply, alliances and Emperor",
    declaredSetOnly.sort(byPackageName),
    [
      '@civ-clone/base-alliance',
      '@civ-clone/base-battle',
      '@civ-clone/base-deal-term-city',
      '@civ-clone/base-held-token',
      '@civ-clone/base-officer',
      '@civ-clone/base-supply',
      '@civ-clone/core-landmark',
      '@civ-clone/core-objective',
      '@civ-clone/core-scenario',
      '@civ-clone/norman-conquest',
      ...Object.keys(CHAPTERS).map((id) => `@civ-clone/${id}`),
      '@civ-clone/three-kingdoms',
    ]
  );
  expect(
    "civ1 is the same but civ1-enhanced: the twelve civilizations Civilization hasn't are the Civilizations add-on's (#2298)",
    enhanced.plugins.filter((name) => !civ1.plugins.includes(name)).sort(),
    ['@civ-clone/civ1-enhanced']
  );
  expect(
    'civ2 has the civ2 plugins and the traits only it uses, and shares the rest with civ1-enhanced: no civ1 plugin and no library aggregate',
    [
      civ2.plugins
        .filter((name) => !enhanced.plugins.includes(name))
        .sort(byPackageName),
      civ2.plugins.filter((name) => /^@civ-clone\/(civ1|library)-/.test(name)),
    ],
    [civ2SetOnly, []]
  );
  expect(
    'civ2-enhanced is civ2 and civ2-enhanced',
    civ2Enhanced.plugins
      .filter((name) => !civ2.plugins.includes(name))
      .concat(
        civ2.plugins.filter((name) => !civ2Enhanced.plugins.includes(name))
      ),
    ['@civ-clone/civ2-enhanced']
  );
  expect(
    "each enhanced set names the set that is its game's original rules (#1248), which the setup offers beneath it as Original rules; the others are games of their own",
    pluginSets.sets.map(({ id, original }) => [id, original]),
    [
      ['civ1', null],
      ['civ1-enhanced', 'civ1'],
      ['civ2', null],
      ['civ2-enhanced', 'civ2'],
      ...UNOFFERED_SETS.map((id) => [id, null]),
    ]
  );
  expect(
    'civ1-default-spaceship-layout, the layout simple-ai-client’s Civ1 space race plays for, is in both Civ1 sets and in neither civ2 set (M2e)',
    [civ1, enhanced, civ2, civ2Enhanced].map(({ plugins }) =>
      plugins.includes('@civ-clone/civ1-default-spaceship-layout')
    ),
    [true, true, false, false]
  );
  expect(
    'and neither Civ1 set has a civ2 plugin',
    [civ1, enhanced].map(({ plugins }) =>
      plugins.filter((name) => name.startsWith('@civ-clone/civ2-'))
    ),
    [[], []]
  );
  expect(
    'and no other game has what only Civilization III and Civilization IV do',
    pluginSets.sets.flatMap(({ id, plugins }) =>
      plugins
        .filter((name) =>
          [
            '@civ-clone/civ3',
            '@civ-clone/civ4',
            '@civ-clone/base-golden-age',
          ].includes(name)
        )
        .map((name) => `${id}: ${name}`)
    ),
    [
      'civ3: @civ-clone/base-golden-age',
      'civ3: @civ-clone/civ3',
      'civ4: @civ-clone/base-golden-age',
      'civ4: @civ-clone/civ4',
    ]
  );
  expect(
    'each civ2 plugin conflicts with its Civ1 twin (`civ-clone.conflicts`), so a set with both is refused',
    resolvePluginSets(
      {
        both: {
          rules: '@x/rules',
          plugins: civ2Packages.flatMap((name) => [
            name,
            name.replace('/civ2-', '/civ1-'),
          ]),
        },
      },
      civ2Packages
        .flatMap((name) => [name, name.replace('/civ2-', '/civ1-')])
        .map((name) => plugin(name)),
      () => null,
      // Theirs alone: Civilization III's and IV's name add-ons, which aren't among these plugins.
      Object.fromEntries(
        Object.entries(config.conflicts).filter(
          ([name]) => !['@civ-clone/civ3', '@civ-clone/civ4'].includes(name)
        )
      ) as { [name: string]: string[] }
    ).problems,
    civ2Packages.map(
      (name) =>
        `set both has ${name}, which conflicts with ${name.replace(
          '/civ2-',
          '/civ1-'
        )}`
    )
  );
  expect(
    'and each set saves the versions of its own plugins, and no others',
    [civ1, enhanced, civ2, civ2Enhanced].map(({ plugins, manifest }) => [
      Object.keys(manifest).sort(),
      Object.values(manifest).every((version) => typeof version === 'string'),
    ]),
    [civ1, enhanced, civ2, civ2Enhanced].map(({ plugins }) => [
      [...plugins].sort(),
      true,
    ])
  );

  const directory = mkdtempSync(join(tmpdir(), 'plugin-sets-')),
    path = join(directory, 'civ1.json'),
    run = (
      name: string,
      file: string = path,
      env: { [name: string]: string } = {}
    ): Report => {
      try {
        const output = execFileSync(
          process.execPath,
          [process.argv[1], '--scenario', name, file],
          {
            encoding: 'utf8',
            env: { ...process.env, ...env },
            maxBuffer: 256 * 1024 * 1024,
            timeout: 2 * 60 * 1000,
          }
        );

        return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
      } catch (error) {
        process.stderr.write(
          `FAIL pluginSets: ${name} did not report\n${
            (error as any)?.stderr || (error as any)?.message || error
          }\n`
        );
        process.exit(1);
      }
    },
    civ1Game = run('civ1');

  expect(
    'a civ1 game runs none of civ1-enhanced: none of its rules or rule sets, and only the original fourteen civilizations',
    [
      civ1Game.enhancedRules,
      civ1Game.ruleSets,
      civ1Game.civilizations.length,
      civ1Game.civilizations.filter((name) =>
        EXTRA_CIVILIZATIONS.includes(name)
      ),
    ],
    [0, ['civ1-unit:obsolescence'], 14, []]
  );
  expect(
    'its save says it is civ1, and records only civ1’s plugins',
    [civ1Game.set, civ1Game.manifest.sort()],
    ['civ1', [...civ1.plugins].sort()]
  );
  expect(
    'and once it is loaded, civ1-enhanced is refused rather than loaded on top',
    /civ1 rules are loaded here already, and the civ1-enhanced rules can't be loaded on top/.test(
      civ1Game.refused ?? ''
    ),
    true
  );
  expect(
    'as is civ2, which is hidden, so the refusal names it only as other rules',
    [
      /civ1 rules are loaded here already, and the other rules can't be loaded on top/.test(
        civ1Game.refusedHidden ?? ''
      ),
      /civ2/.test(civ1Game.refusedHidden ?? ''),
    ],
    [true, false]
  );

  const loaded = run('load');

  expect(
    'loaded where civ1-enhanced is the default, the save loads with civ1, and saves as civ1 again',
    [
      loaded.failed,
      loaded.set,
      loaded.enhancedRules,
      loaded.ruleSets,
      loaded.civilizations.length,
    ],
    [null, 'civ1', 0, ['civ1-unit:obsolescence'], 14]
  );

  const without = run('load-without');

  expect(
    'a save that names no set is fixed to load as civ1-enhanced, as one made before sets did',
    [
      without.failed,
      without.set,
      without.enhancedRules > 0,
      without.ruleSets.includes('civ1-enhanced'),
      without.civilizations.length,
    ],
    [null, 'civ1-enhanced', true, true, 73]
  );

  const unknown = run('load-unknown');

  expect(
    'a save naming a set this build does not have is refused, saying which, and naming only the sets offered (not civ2)',
    [
      unknown.loaded,
      /civ9/.test(unknown.failed ?? ''),
      /civ1, civ1-enhanced\./.test(unknown.failed ?? ''),
      /civ2/.test(unknown.failed ?? ''),
    ],
    [false, true, true, false]
  );

  // A set New Game doesn't offer (#2352), beside civ.one's: told to the page, saying so, chosen by its id, and played,
  //  saved and loaded as any set is.
  const unofferedPath = join(directory, 'unoffered.json'),
    unofferedGame = run('unoffered', unofferedPath),
    unofferedProtocol = unofferedGame.protocol as any;

  expect(
    "the worker tells the page of a set New Game doesn't offer, saying so, and of the rest as it always has",
    [
      unofferedProtocol.before.sets.map(({ id, offered }: any) => [
        id,
        offered ?? null,
      ]),
      unofferedProtocol.before.chosen,
    ],
    [
      [
        ['civ1', null],
        ['civ1-enhanced', null],
        ...DECLARED_SETS.map((id) => [id, false]),
        [UNOFFERED_SET, false],
      ],
      null,
    ]
  );
  expect(
    'a set that is a scenario (#2353) is told to the page with its seats, as the build recorded them, and no other set is told with any',
    unofferedProtocol.before.sets
      .filter(({ scenario }: any) => scenario !== undefined)
      .map(({ id, scenario }: any) => [id, scenario]),
    [
      ...pluginSets.sets
        .filter(({ scenario }) => scenario !== null)
        .map(({ id, scenario }) => [id, scenario]),
      [UNOFFERED_SET, UNOFFERED_SCENARIO],
    ]
  );
  expect(
    'started with the seats the page builds from that, one a person’s, its players are those and no others',
    unofferedGame.civilizationsPlaying,
    ['Greek', 'Roman']
  );
  expect(
    'a game with all of Civilization in it lacks nothing the page would leave out, its cities are founded by Settlers, and its score has every row',
    unofferedProtocol.lacks,
    [
      [],
      ['Settlers'],
      [
        'citizens',
        'wonders',
        'spaceship',
        'pollution',
        'peace',
        'future-technology',
      ],
    ]
  );
  expect(
    "a scenario's game that ends for a reason of its own is told to the page as that, with its score, to be played on, and with no rating: so it isn't one for the Hall of Fame",
    [
      unofferedProtocol.ending?.reason,
      typeof unofferedProtocol.ending?.score?.total,
      unofferedProtocol.ending?.rating,
      unofferedProtocol.ending?.famousLeader,
      unofferedProtocol.ending?.keepPlaying,
    ],
    ['fixture-ending', 'number', null, null, true]
  );
  expect(
    "a set there isn't is refused naming the sets New Game offers, and not the one it doesn't",
    unofferedProtocol.refusedUnknown,
    'There are no "civ9" rules here: the rules here are civ1, civ1-enhanced.'
  );
  expect(
    'chosen by its id, it is loaded with its own plugin, and another game is then refused as after any set',
    [
      unofferedProtocol.chosen,
      unofferedProtocol.after,
      unofferedProtocol.ownPlugin,
      new RegExp(
        `${UNOFFERED_SET} rules are loaded here already, and the civ1-enhanced rules can't be loaded on top`
      ).test(unofferedProtocol.refusedOther ?? ''),
    ],
    [UNOFFERED_SET, UNOFFERED_SET, true, true]
  );
  expect(
    'its game saves as that set, with its plugins',
    [unofferedGame.failed, unofferedGame.set, unofferedGame.manifest.sort()],
    [null, UNOFFERED_SET, [...civ1.plugins, UNOFFERED_PLUGIN].sort()]
  );

  const unofferedLoaded = run('load-unoffered', unofferedPath),
    uninstalled = run('load-uninstalled', unofferedPath);

  expect(
    'its save loads as that set where civ1-enhanced is the default, and saves as it again',
    [
      unofferedLoaded.failed,
      unofferedLoaded.set,
      unofferedLoaded.manifest.includes(UNOFFERED_PLUGIN),
      unofferedLoaded.enhancedRules,
    ],
    [null, UNOFFERED_SET, true, 0]
  );
  expect(
    "and is refused where the set isn't installed, saying which",
    [
      uninstalled.loaded,
      new RegExp(`There are no "${UNOFFERED_SET}" rules here`).test(
        uninstalled.failed ?? ''
      ),
    ],
    [false, true]
  );

  // Civ2, chosen in New Game (#668): offered only to a page with Civ2's art or the isometric pixel art, played on the
  //  isometric grid, saved as civ2 and loaded as civ2 by a worker whose default is civ1-enhanced.
  const civ2Path = join(directory, 'civ2.json'),
    civ2Game = run('civ2', civ2Path),
    protocol = civ2Game.protocol as any,
    // Those New Game offers: the sets it doesn't (#2352) are told to every page, and checked above.
    sets = (answer: any): unknown =>
      answer?.sets
        ?.filter(({ offered }: any) => offered !== false)
        .map(({ id, tileset }: any) => [id, tileset]);

  expect(
    'asked which sets there are, the worker offers civ2 only to a page with Civ2’s art or the isometric pixel art, and has loaded none',
    [
      sets(protocol.withoutArt),
      protocol.withoutArt.default,
      protocol.withoutArt.chosen,
      sets(protocol.withArt),
      protocol.withArt.chosen,
      sets(protocol.withPixelArt),
      sets(protocol.withBoth),
    ],
    [
      [
        ['civ1', null],
        ['civ1-enhanced', null],
      ],
      'civ1-enhanced',
      null,
      [
        ['civ1', null],
        ['civ1-enhanced', null],
        ['civ2', 'civ2'],
        ['civ2-enhanced', 'civ2'],
      ],
      null,
      [
        ['civ1', null],
        ['civ1-enhanced', null],
        ['civ2', 'iso-pixelart'],
        ['civ2-enhanced', 'iso-pixelart'],
      ],
      [
        ['civ1', null],
        ['civ1-enhanced', null],
        ['civ2', 'civ2'],
        ['civ2-enhanced', 'civ2'],
      ],
    ]
  );
  expect(
    'and asking loads nothing: no rule was registered before civ2 was chosen',
    protocol.loadedRules,
    0
  );
  expect(
    'choosing civ2 loads it, and the setup then gets its six levels',
    [protocol.chosen, protocol.after.chosen, protocol.difficulties],
    [
      'civ2',
      'civ2',
      ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor', 'Deity'],
    ]
  );
  expect(
    'once civ2 is loaded, another game is refused, for the page to start another worker, without naming civ2',
    [
      /other rules are loaded here already, and the civ1-enhanced rules can't be loaded on top/.test(
        protocol.refusedOther ?? ''
      ),
      /civ2/.test(protocol.refusedOther ?? ''),
    ],
    [true, false]
  );
  expect(
    'a civ2 game on the isometric grid runs no Civ1 rule, and saves as civ2 with only civ2’s plugins',
    [
      civ2Game.failed,
      civ2Game.civ1Rules,
      civ2Game.topologyId,
      civ2Game.set,
      civ2Game.manifest.sort(),
    ],
    [null, 0, 'staggered-iso', 'civ2', [...civ2.plugins].sort()]
  );
  expect(
    'its computer seats are offered the same AI clients as civ1-enhanced’s, which the resume window asks the page’s worker for',
    protocol.aiClients,
    run('civ1-ai').protocol?.aiClients
  );

  const civ2Loaded = run('load-civ2', civ2Path, {
    // Which player is the rebels, to find again after the load.
    CIV2_REBELS: protocol.rebelCivilization ?? '',
  });

  expect(
    'loaded where civ1-enhanced is the default, the civ2 save loads as civ2, with no Civ1 rule, and saves as civ2 again',
    [
      (civ2Loaded.protocol as any)?.before?.chosen,
      civ2Loaded.failed,
      civ2Loaded.set,
      civ2Loaded.civ1Rules,
      civ2Loaded.topologyId,
      civ2Loaded.manifest.sort(),
    ],
    [null, null, 'civ2', 0, 'staggered-iso', [...civ2.plugins].sort()]
  );
  expect(
    'a civ2 game’s ceasefire, alliance, diplomacy records and every proposal of the talks, with a gift of each kind, are saved, loaded and saved again (M2d, and M2d part 2’s nuclear device record)',
    [civ2Game.types, civ2Loaded.types].map((types) =>
      CIV2_DIPLOMACY_TYPES.filter((type) => !types.includes(type))
    ),
    [[], []]
  );

  const goodsSaved = (civ2Game.protocol as any)?.goods;

  expect(
    'a civ2 game’s goods are saved and loaded: each route’s, one with none and the record kept of it, each city’s and a unit’s (#1087)',
    [
      goodsSaved?.routes.map(([, , goods]: string[]) => goods),
      goodsSaved?.before.length,
      goodsSaved?.cities.length > 1,
      goodsSaved?.units.includes('Silk'),
      (civ2Loaded.protocol as any)?.goods,
    ],
    [['Wine', null], 1, true, true, goodsSaved]
  );

  const endgame = protocol.endgame,
    loadedEndgame = (civ2Loaded.protocol as any)?.endgame;

  expect(
    'a civ2 game’s endgame is staged: a launched ship with every part counted, the barbarians’ level drawn, global warming, a comeback counted and a civil war’s rebels with a city (M2e part 1), and a ship’s count at sea (part 2)',
    [
      endgame?.ship?.layout,
      endgame?.ship?.parts,
      endgame?.ship?.launched !== false && endgame?.ship?.record !== null,
      endgame?.activity !== null,
      endgame?.warming,
      endgame?.comebacks !== null,
      endgame?.rebels?.includes('Breakaway'),
      endgame?.shipsAtSea?.map(
        (record: any) => record && { ...record, id: typeof record.id }
      ),
    ],
    [
      'SpaceshipLayout',
      23,
      true,
      true,
      { level: 9, warmings: 1, turn: endgame?.warming?.turn },
      true,
      true,
      [
        {
          id: 'string',
          type: 'Trireme',
          human: true,
          linked: true,
          count: 3,
        },
      ],
    ]
  );
  expect(
    'and saved and loaded as it was: the New Game settings, the ship, the level drawn, the warmings, the comebacks, the rebels and the count at sea',
    loadedEndgame,
    endgame
  );
  expect(
    'and its save names the ship’s layout',
    [civ2Game.types, civ2Loaded.types].map((types) =>
      types.includes('SpaceshipLayout')
    ),
    [true, true]
  );

  // The file itself holds the count, its target the ship, whatever becomes of the ship once the loaded game plays on.
  const atSeaId = endgame?.shipsAtSea?.[0]?.id,
    savedAtSea = (
      JSON.parse(readFileSync(civ2Path, 'utf8')).entities as {
        state: { _handler?: string; _target?: { $ref?: string }; _data?: any };
      }[]
    )
      .filter(({ state }) => state._handler === 'civ2-barbarians:ship-at-sea')
      .map(({ state }) => [state._target?.$ref === atSeaId, state._data]);

  expect(
    'and its save holds the count at sea, its target the ship',
    savedAtSea,
    [[true, { count: '3', acted: '1' }]]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL pluginSets\n${failures.join('\n')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS pluginSets (${checks} checks)\n`);
  process.exit(0);
}
