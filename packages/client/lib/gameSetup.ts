// What the game setup (#605) holds and sends, apart from how it is drawn: the world, the seats, and the request that
//  starts the game. Both interfaces draw it: the new interface's form (`GameSetupForm`, #750) and the classic
//  `GameSetupWindow`, which differs only in how it treats a civilization's lone leader (#868).

import { MOST_PEOPLE, MadeElsewhere } from './askedGame';
import prepareStart, { worldBuilding } from './startPreparation';
import multiplayerAsked from './multiplayer';
import {
  WorldSize,
  customSizeProblem,
  defaultCityStates,
  defaultWorldSize,
  earthWorldSizesFor,
  mostCityStates,
  nearestSize,
  ruleWorldSizes,
  withinPlayers,
  worldSizesFor,
} from './worldSizes';
import AIClients from '@civ-clone/ui-protocol/Requests/AIClients';
import CityStateTypes from '@civ-clone/ui-protocol/Requests/CityStateTypes';
import LeaderScales from '@civ-clone/ui-protocol/Requests/LeaderScales';
import CivilizationsRuledOut, {
  CivilizationsRuledOutQuery,
} from '@civ-clone/ui-protocol/Requests/CivilizationsRuledOut';
import Civilizations, {
  CivilizationOption,
} from '@civ-clone/ui-protocol/Requests/Civilizations';
import Difficulties, {
  DifficultyOption,
} from '@civ-clone/ui-protocol/Requests/Difficulties';
import Options from '@civ-clone/ui-protocol/Requests/Options';
import RuleSets, {
  RuleSetChoice,
  RuleSetNode,
  RuleSetProblem,
  RuleSetsAnswer,
} from '@civ-clone/ui-protocol/Requests/RuleSets';
import Request from '@civ-clone/core-data-client/Request';
import {
  CustomWorldSizeOption,
  WorldChoiceOption,
  WorldSizesAnswer,
} from '@civ-clone/ui-protocol/Requests/WorldSizes';
import {
  WorldChoicesPicked,
  offeredWorldChoices,
  usableWorldChoices,
  worldChoiceOptions,
} from './worldChoices';
import { TopologyId } from './topologyFor';
import Transport from '../Transport';
import {
  addOnsToKeep,
  lastNewGame,
  rememberAddOns,
  rememberNewGame,
} from './lastNewGame';
import { preselectedDifficulty, rememberDifficulty } from './difficulty';
import { leadersAsked, scalesOffered } from './leadersAsked';
import { t } from 'i18next';
import { unlessRequestFailed } from './unlessRequestFailed';

export type FinishedHandler = () => void | Promise<void>;

/**
 * What the setup opens with: Earth selected, or the Advanced section open, as Customize World, and the game chosen
 *  (#668), by its set's id.
 */
export type GameSetupPreset = {
  advanced?: boolean;
  earth?: boolean;
  pluginSet?: string;
  /** Where its game is made, when it isn't at this page (#165): a server's page has it. */
  elsewhere?: MadeElsewhere;
  /** How many of its seats are a person's (#2128), as it opens with no seats of a setup before it: one, unless said. */
  people?: number;
  /**
   * The add-ons ticked (#1817), by id, for each game a setup before this one had them ticked or cleared for (`gameOf`
   *  its set, as what a game was last started with is kept): used where this game's rules offer them and they can be
   *  ticked together. A game without an entry opens as it was last started.
   */
  addOns?: { [game: string]: string[] };
  /**
   * The default add-ons cleared (#2298), by id, for each game a setup before this one had them for: they stay cleared,
   *  where the rest of this game's rules' defaults are ticked. A game without an entry has what it was last started
   *  with.
   */
  clearedAddOns?: { [game: string]: string[] };
  /**
   * The seats a setup for another game, or the same game's other rules, had (#668, #1248): who plays each, a person's
   *  name, and each one's civilization, leader and AI, kept where this game has them, and otherwise left to chance and
   *  the default.
   */
  seats?: (Pick<SeatState, 'kind' | 'name'> &
    Partial<
      Pick<
        SeatState,
        | 'civilization'
        | 'leader'
        | 'ai'
        | 'cityState'
        | 'cityStateType'
        | 'personality'
      >
    >)[];
  /** Those set aside for want of room, which come back when there is some. */
  setAside?: GameSetupPreset['seats'];
  /**
   * How many city states it had (#2299), or the last setup before it that had any to offer: this game has as many, or
   *  its map's own number where none has said.
   */
  cityStates?: number;
  /**
   * The grid the player chose (#1248), kept where this game can be on it: by a game with no grid of its own, or by one
   *  with a grid of its own (Civ2's, #1249) only from a setup for the same game (`game`), its other rules.
   */
  topologyId?: TopologyId;
  /** The game the grid was chosen for (#1249), by its set's game (`gameOf`). */
  game?: string;
  /** The map it had (`map()`), kept where this game offers it, and a custom size's width and height. */
  map?: string;
  width?: number;
  height?: number;
  /** The level chosen (#1248), kept where this game has it. */
  difficulty?: string;
  /** The Advanced section's land. */
  land?: LandOptions;
  /** What was picked of the choices a game's rules offer about its world, with those of a game before that this isn't. */
  worldChoices?: WorldChoicesPicked;
  /**
   * The rule sets it had switched (#1248), sent with the first question about this game's: those it knows are made,
   *  and the rest are kept for a setup after this one, so a change switched off under Enhanced is still off after a
   *  look at Original.
   */
  ruleSetChoices?: RuleSetChoice[];
};

/** Which game the setup is for (#668), when there is more than one to choose from. */
export type GameChoice = {
  /** The set chosen, which the worker has loaded, or will load first. */
  id: string;
  /**
   * Every game the setup offers, the default first, each by the set its card plays: a game with original rules beside
   *  its own (`originals`) by its own, its enhanced rules (#1248).
   */
  games: string[];
  /** The original rules of each game in `games` that has them, by the game's set: Civ1's `civ1` for `civ1-enhanced`. */
  originals: { [set: string]: string };
  /** The grid its games start on, its own art's (Civ2's), or null for any. */
  grid: TopologyId | null;
  /**
   * The grids its games can be played on, those its art is for (#1249), its own first, or null for any. Left out, the
   *  game is played only on `grid`.
   */
  grids?: TopologyId[] | null;
  /**
   * The add-ons offered for the set chosen (#1817), each ticked or not, with those it can't be ticked with. Empty when
   *  the game offers none. A core add-on (`core`) is one the set's rules are played with: always ticked, and fixed. A
   *  default one (`default`, #2298) is ticked for a new game unless the player clears it.
   */
  addOns: {
    id: string;
    ticked: boolean;
    core?: boolean;
    default?: boolean;
    conflictsWith: string[];
  }[];
};

/** The game the set `id` is played as (#1248): itself, or the game whose original rules it is. */
export const gameOf = (
  { originals }: Pick<GameChoice, 'originals'>,
  id: string
): string => Object.keys(originals).find((set) => originals[set] === id) ?? id;

export type SeatKind = 'human' | 'computer';

/** A seat as the setup holds it; `random` and the default AI are sent as nothing (#604). */
export type SeatState = {
  kind: SeatKind;
  name: string;
  civilization: string;
  leader: string;
  ai: string;
  /** Played by the computer as a city state (#2299), with a single city. These come after every other seat. */
  cityState?: true;
  /** That city state's type, or `random` (as when it's left out). */
  cityStateType?: string;
  /**
   * Where a computer's seat stands of its own (civ-clone/web-renderer#2361), by scale, from -1 to 1. A scale left out is
   *  left alone, which isn't the same as standing where it would anyway: nothing is sent for it.
   */
  personality?: { [scale: string]: number };
};

/** What the worker answers before the setup is built. */
export type SetupData = {
  aiClients: string[];
  civilizations: CivilizationOption[];
  /** The civilizations a city state's seat can have beside those (#2299). None, for a game with no city states. */
  cityStates?: CivilizationOption[];
  /** The types a city state can be. None, for a game with no city states. */
  cityStateTypes?: string[];
  /** The scales a computer's seat can be given a place on (civ-clone/web-renderer#2361). None, where it isn't offered. */
  leaderScales?: string[];
  /** Whether a seat's personality is also shown as a code, to copy or put in (#2361): not offered yet. */
  personalityCodes?: boolean;
  /** The scales each of those follows while it's left alone (#2361), for those that follow any. */
  leaderFollows?: { [scale: string]: string[] };
  difficulties: DifficultyOption[];
  existing: { [key: string]: any };
  /** The rule sets a new game can switch (#158), as they start. None, from a worker that offers none. */
  ruleSets?: RuleSetsAnswer;
  /** The game it is (#668), and the others there are, when the page offers more than one. */
  game?: GameChoice;
  /**
   * The world sizes the game's rules offer (#1175), and what a size typed in may be. Rules that offer none, or a page
   *  that didn't ask, leave the setup offering its own.
   */
  worldSizes?: WorldSizesAnswer;
};

/** The world's land, as the Advanced section sets it for a game whose rules offer no choices of their own about it. */
export type LandOptions = {
  landCoverage: string;
  landSize: string;
  maxIterations: string;
};

/** A map the setup offers: one of the grid's sizes, one of Earth's, or the size typed in. */
export type MapChoice = {
  value: string;
  label: string;
  group: 'size' | 'earth' | 'custom';
};

export const RANDOM = 'random';

// A place a seat can be sent with: a remembered setup can hold anything.
const isPlace = (place: unknown): place is number =>
  typeof place === 'number' && place >= -1 && place <= 1;

/** Asks the worker what there is to choose from. */
export const requestSetupData = async (
  transport: Transport,
  // The rule sets switched in a setup before this one (#1248): those the rules know are made.
  ruleSetChoices: RuleSetChoice[] = [],
  // Whether a computer's seat is offered every scale of a personality, not only the three shown to change a game:
  //  not yet, unless the page's address asks.
  leaders: boolean = leadersAsked()
): Promise<SetupData> => {
  const [playable, aiClients, difficulties, ruleSets, existing, scales] =
    await Promise.all([
      transport.request(new Civilizations()),
      transport.request(new AIClients()),
      transport.request(new Difficulties()),
      transport.request(
        new RuleSets(
          ruleSetChoices.length === 0 ? null : { choices: ruleSetChoices }
        )
      ),
      transport.request(
        new Options([
          'width',
          'height',
          'landCoverage',
          'landSize',
          'maxIterations',
        ])
      ),
      // A personality is an extra: a worker that can't say what scales there are offers none, and the setup still
      //  opens.
      transport.request(new LeaderScales()).catch((): null => null),
    ]);

  const cityStates = playable.filter(({ cityStateOnly }) => cityStateOnly);

  return {
    aiClients,
    civilizations: playable.filter(({ cityStateOnly }) => !cityStateOnly),
    cityStates,
    // Asked only of a game that has some to play.
    cityStateTypes:
      cityStates.length === 0
        ? []
        : await transport.request(new CityStateTypes()),
    // A worker that answers nothing offers none.
    leaderScales: scalesOffered(scales?.scales ?? [], leaders),
    leaderFollows: scales?.follows ?? {},
    personalityCodes: leaders,
    difficulties,
    existing,
    ruleSets,
  };
};

export class GameSetup {
  readonly data: SetupData;
  // The add-ons the setup before this one had, by game (#1817): what a start remembers where these rules offer none.
  readonly #addOnsBefore: GameSetupPreset['addOns'];
  // And the default add-ons it had cleared (#2298).
  readonly #clearedBefore: GameSetupPreset['clearedAddOns'];

  readonly #drawable: TopologyId[] | null;

  topologyId: TopologyId = 'square';
  earth: boolean = false;
  size: WorldSize | null = defaultWorldSize;
  width: number = defaultWorldSize.width;
  height: number = defaultWorldSize.height;

  // In player order, the city states' after every other.
  seats: SeatState[];
  // The size whose own numbers of civilizations and city states the seats were last made up to.
  #seatedFor: WorldSize | null = null;
  // The seats something was chosen for that a smaller map had no room for, the last to go last: they come back when
  //  there's room.
  #setAside: SeatState[] = [];

  /** The level chosen, by its name. */
  difficulty: string;
  /** The Advanced section's land, as typed. */
  land: LandOptions;
  /** What is picked of the choices the rules offer about the world (`worldChoices`), those left out being random. */
  worldChoicesPicked: WorldChoicesPicked;

  // The rule sets (#158) as the worker last described them, and the choices that make them so, which `start` sends.
  //  What is drawn comes from the worker each time: what switching a set does to what is beneath it is the rules' to
  //  say.
  ruleSets: RuleSetNode[];
  ruleSetChoices: RuleSetChoice[];
  // What is wrong with them, as the worker found it (#954): a game doesn't start while one that blocks stands.
  ruleSetProblems: RuleSetProblem[];
  // One change at a time, each made to the choices the one before it left: two sent together would both start from
  //  the same choices, and the second answer would undo the first.
  //  Never rejected, so that one change that fails doesn't stop every one after it.
  #ruleSetChange: Promise<void> = Promise.resolve();
  // A change failed for a reason other than going unanswered (the player has been told of that, #470) since Start was
  //  pressed: the game doesn't start on choices that may not be the player's.
  #changeFailed: boolean = false;
  /**
   * A switch to another game, or this game's other rules, is under way (#1248): the setup is held, and nothing in it is
   *  changed, as the worker it would reach is on its way to another game.
   */
  switching: boolean = false;
  // The grid is the player's choice (#1249): picked here, or carried from a setup where it was, and so carried on.
  #gridChosen: boolean = false;
  // The number of city states is the player's choice, made in Customise since the map's size last changed (#2299): it's
  //  remembered for a map New Game doesn't offer again, even where it is that size's own number.
  #cityStatesChosen: boolean = false;
  /** The setup's window has closed (#1248): a switch on its way opens nothing. */
  closed: boolean = false;
  // For each seat, the civilizations it can't have beside the other seats' on the map (#2298), as the worker last
  //  answered for `#ruledOutAsked`; the answer on its way, one at a time.
  #ruledOut: string[][] = [];
  #ruledOutAsked: string = '';
  #ruledOutAsk: Promise<boolean> = Promise.resolve(false);
  // When each seat's civilization was chosen, in order, as `askRuledOut` has seen them: one there before it first asks
  //  counts as chosen first.
  #chosenAt = new WeakMap<SeatState, { civilization: string; at: number }>();
  #choices = 0;
  // From Start until the game goes ahead, or doesn't (#954): Start is held meanwhile.
  #starting: boolean = false;
  // The setup closed while a start waited on a change: nothing is sent.
  #cancelled: boolean = false;
  // Where its game is made, when it isn't here (#165), and what tells that the setup was closed as it was being made.
  readonly #elsewhere: MadeElsewhere | null;
  #calledOff: AbortController | null = null;

  /**
   * `drawable` are the grids a map can be drawn on here (#1161), which the setup keeps to: without the square one's art,
   *  it starts on the first of the others, and has no Earth on a grid it can't draw. Null, or none, for every grid.
   */
  constructor(
    data: SetupData,
    preset: GameSetupPreset = {},
    drawable: TopologyId[] | null = null
  ) {
    this.data = data;
    this.#elsewhere = preset.elsewhere ?? null;
    this.#drawable = drawable?.length ? drawable : null;
    this.#addOnsBefore = preset.addOns;
    this.#clearedBefore = preset.clearedAddOns;

    this.difficulty =
      preset.difficulty !== undefined &&
      data.difficulties.some(({ name }) => name === preset.difficulty)
        ? preset.difficulty
        : data.difficulties.length > 0
        ? preselectedDifficulty(data.difficulties)
        : '';
    this.land = {
      landCoverage: String(
        preset.land?.landCoverage ?? data.existing.landCoverage ?? 0.4
      ),
      landSize: String(preset.land?.landSize ?? data.existing.landSize ?? 0.2),
      maxIterations: String(
        preset.land?.maxIterations ?? data.existing.maxIterations ?? 20
      ),
    };

    this.worldChoicesPicked = usableWorldChoices(
      this.worldChoices(),
      preset.worldChoices
    );

    this.ruleSets = data.ruleSets?.sets ?? [];
    this.ruleSetChoices = data.ruleSets?.choices ?? [];
    this.ruleSetProblems = data.ruleSets?.problems ?? [];

    // A game with a grid of its own (Civ2's) starts on it, with that grid's size of the same name, or the rules' own
    //  size of that name (#1175), and on Earth only when its rules have an Earth of their own (#1176): the page's Earth
    //  maps are square and hex. It may be played on the other grids its art is for (#1249).
    const fixedGrid = this.fixedGrid(),
      ownGrid = this.defaultGrid(),
      // Or, where the grid it would start on can't be drawn here, the first it can be on that can be.
      startGrid =
        this.#drawable === null ||
        this.#drawable.includes(ownGrid ?? this.topologyId)
          ? ownGrid
          : this.gridChoices(this.#drawable)[0] ?? ownGrid;

    if (startGrid !== null) {
      const sizes = this.sizesOn(startGrid),
        size =
          sizes.find(({ key }) => key === this.size?.key) ??
          sizes.find(({ key }) => key === defaultWorldSize.key) ??
          sizes[0] ??
          null;

      this.topologyId = startGrid;
      this.size = size;
      this.width = size?.width ?? this.width;
      this.height = size?.height ?? this.height;
    }

    // Civilization's Earth on the grid it had (#1555), where there's an Earth on it.
    if (
      preset.earth &&
      preset.topologyId !== undefined &&
      this.defaultGrid() === null &&
      this.allowsGrid(preset.topologyId) &&
      earthWorldSizesFor(preset.topologyId).length > 0
    ) {
      this.topologyId = preset.topologyId;
    }

    if (preset.earth && this.earthSizes().length > 0) {
      const sizes = this.earthSizes(),
        // The Earth a setup for another game had (#1248), by its width and height: the size of this game's Earth
        //  nearest it in area, as the two games' Earths are sized differently.
        area = (preset.width ?? 0) * (preset.height ?? 0),
        nearest =
          area > 0
            ? [...sizes].sort(
                (a, b) =>
                  Math.abs(a.width * a.height - area) -
                  Math.abs(b.width * b.height - area)
              )[0]
            : undefined;

      this.earth = true;
      this.size =
        nearest ??
        sizes.find(({ key }) => key === this.size?.key) ??
        sizes[0] ??
        null;
      this.width = this.size?.width ?? this.width;
      this.height = this.size?.height ?? this.height;
      this.topologyId = this.earthGrid();
    }

    // Customize World opens on the world last set: one of the sizes, or a custom one. On a grid of the game's own, only
    //  one of that grid's sizes: a size set before is another grid's.
    const width = Number(data.existing.width),
      height = Number(data.existing.height),
      existingSize =
        this.sizesOn(this.topologyId).find(
          (size) => size.width === width && size.height === height
        ) ?? null;

    if (
      preset.advanced &&
      width > 0 &&
      height > 0 &&
      (!this.hasRuleSizesOn(this.topologyId) || existingSize !== null)
    ) {
      this.size = existingSize;
      this.width = width;
      this.height = height;
    }

    // A setup for another game, or the same game's other rules (#1248), keeps the grid the player chose (none is
    //  carried from a game with a grid of its own), unless this game has a grid of its own or is on Earth, whose grid
    //  is Earth's; the same size by name on it.
    if (
      preset.topologyId !== undefined &&
      fixedGrid === null &&
      this.allowsGrid(preset.topologyId) &&
      (this.defaultGrid() === null || preset.game === this.gameKey()) &&
      !this.earth
    ) {
      this.#gridChosen = true;
      this.topologyId = preset.topologyId;
      this.size =
        this.sizesOn(this.topologyId).find(
          (size) => size.key === this.size?.key
        ) ?? this.size;
      this.width = this.size?.width ?? this.width;
      this.height = this.size?.height ?? this.height;
    }

    // And the map it had, where this game offers it: a size typed in only where this game has no grid of its own, as
    //  Customize World's is; a size, or Earth's, by name. An Earth size this game hasn't is the size of its own Earth
    //  nearest it in area (above), or a map of the sizes it has when it has no Earth.
    if (preset.map === 'custom') {
      if (
        !this.hasRuleSizesOn(this.topologyId) &&
        preset.width &&
        preset.height
      ) {
        this.size = null;
        this.earth = false;
        this.width = preset.width;
        this.height = preset.height;
      }
    } else if (
      preset.map !== undefined &&
      this.maps().some(({ value }) => value === preset.map)
    ) {
      const [kind, key] = preset.map.split(':');

      this.earth = kind === 'earth';
      this.size = this.sizes().find((size) => size.key === key) ?? this.size;
      this.width = this.size?.width ?? this.width;
      this.height = this.size?.height ?? this.height;

      if (this.earth) {
        this.topologyId = this.earthGrid();
      }
    }

    this.seats = new Array(this.defaultSeatCount())
      .fill(0)
      .map((value: 0, index: number) =>
        this.#newSeat(index < (preset.people ?? 1) ? 'human' : 'computer')
      );

    // Another game's seats, kept as far as this one has room: who plays each, and the names typed. Where there's no
    //  room for them all, the last computers' go first, so that people keep theirs.
    //  A city state's seat goes where this game has no city states.
    const carried = (preset.seats ?? []).filter(({ cityState }) => !cityState),
      carriedStates = this.offersCityStates()
        ? (preset.seats ?? []).filter(({ cityState }) => cityState)
        : [],
      room = this.maxSeats(),
      over = Math.max(0, carried.length - room),
      going = new Set(
        [
          ...carried.filter(({ kind }) => kind === 'human'),
          ...carried.filter(({ kind }) => kind !== 'human'),
        ].slice(carried.length - over)
      ),
      kept = carried.filter((seat) => !going.has(seat)),
      keep = (from: (typeof carried)[number]): SeatState => {
        const { kind, name, civilization, leader, ai, cityState } = from,
          cityStateType = from.cityStateType ?? RANDOM,
          // The places it had on scales this game has, for a seat that can have them.
          personality = Object.fromEntries(
            Object.entries(from.personality ?? {}).filter(
              ([scale, place]) =>
                kind === 'computer' &&
                !cityState &&
                this.leaderScales().includes(scale) &&
                isPlace(place)
            )
          ),
          seat = this.#newSeat(kind),
          found = this.civilizationsFor(from).find(
            (option) => option.name === civilization
          );

        return {
          ...seat,
          name,
          // A civilization this game has, and its leader where it has that one too.
          civilization: found?.name ?? RANDOM,
          leader:
            found !== undefined && found.leaders.includes(leader ?? '')
              ? leader!
              : RANDOM,
          ai: ai !== undefined && data.aiClients.includes(ai) ? ai : seat.ai,
          ...(cityState ? { cityState } : {}),
          ...(cityState && this.cityStateTypes().includes(cityStateType)
            ? { cityStateType }
            : {}),
          ...(Object.keys(personality).length > 0 ? { personality } : {}),
        };
      };

    if (kept.length > 0) {
      this.seats = kept.map(keep);
    }

    this.#setAside = (preset.setAside ?? [])
      .filter(({ cityState }) => !cityState || this.offersCityStates())
      .map(keep);

    this.#fillSeats();

    // As many city states as it had, or, from a setup with none to offer, the map's own number.
    this.seats.push(...carriedStates.map(keep));
    this.#seatCount(
      true,
      Math.min(
        preset.cityStates ??
          (carriedStates.length > 0
            ? carriedStates.length
            : this.defaultCityStates()),
        this.maxCityStates()
      )
    );

    this.#giveBack();
    this.#seatedFor = this.#sizeOrNearest();
  }

  /**
   * Once every rule set switched so far has been answered (#1248): what `carried` keeps is then what the player has
   *  switched, and not the answer before the last change. Never rejects.
   */
  async settled(): Promise<void> {
    let pending: Promise<void>;

    do {
      pending = this.#ruleSetChange;

      await pending;
    } while (pending !== this.#ruleSetChange);
  }

  /**
   * What a setup for another game, or the same game's other rules, keeps of this one (#1248), beside `preset`, the
   *  preset this one was opened with: the level, the land, what's picked about the world, Earth, the grid, the map, the seats as they are, and the
   *  rule sets switched, with those switched in a setup before this one that this game doesn't know.
   */
  carried(
    preset: GameSetupPreset = {}
  ): Pick<
    GameSetupPreset,
    | 'difficulty'
    | 'land'
    | 'worldChoices'
    | 'earth'
    | 'seats'
    | 'setAside'
    | 'cityStates'
    | 'topologyId'
    | 'game'
    | 'map'
    | 'width'
    | 'height'
    | 'ruleSetChoices'
    | 'addOns'
    | 'clearedAddOns'
  > {
    const known = new Set<string>(),
      collect = (nodes: RuleSetNode[]): void =>
        nodes.forEach(({ id, members }) => {
          known.add(id);
          collect(members);
        });

    collect(this.ruleSets);

    return {
      difficulty: this.difficulty,
      land: { ...this.land },
      // With what a setup before this one had of choices these rules don't offer.
      worldChoices: {
        ...Object.fromEntries(
          Object.entries(preset.worldChoices ?? {}).filter(
            ([choice]) => !this.worldChoices().some(({ key }) => key === choice)
          )
        ),
        ...this.worldChoicesPicked,
      },
      earth: this.earth,
      setAside: this.#setAside.map((seat) => ({ ...seat })),
      seats: this.seats.map(
        ({
          kind,
          name,
          civilization,
          leader,
          ai,
          cityState,
          cityStateType,
          personality,
        }) => ({
          kind,
          name,
          civilization,
          leader,
          ai,
          ...(cityState ? { cityState } : {}),
          ...(cityStateType === undefined ? {} : { cityStateType }),
          ...(personality === undefined
            ? {}
            : { personality: { ...personality } }),
        })
      ),
      ...(this.offersCityStates()
        ? { cityStates: this.cityStates().length }
        : preset.cityStates === undefined
        ? {}
        : { cityStates: preset.cityStates }),
      // Only a grid the player chose: one of the game's own (Civ2's) isn't the player's to carry to another game, nor is
      //  the one it starts on, unless the player picked it (#1249).
      ...(this.fixedGrid() === null &&
      (this.defaultGrid() === null || this.#gridChosen)
        ? { topologyId: this.topologyId, game: this.gameKey() }
        : {}),
      // Nor a size typed in on the rules' own grid: its shape is that grid's (#1248).
      ...(this.hasRuleSizesOn(this.topologyId) && this.size === null
        ? {}
        : { map: this.map(), width: this.width, height: this.height }),
      ruleSetChoices: [
        ...(preset.ruleSetChoices ?? []).filter(({ id }) => !known.has(id)),
        ...this.ruleSetChoices,
      ],
      // The add-ons ticked (#1817), for a game that offers them where they are; one that offers none keeps what the
      //  setup before it had, as it does the rule sets it doesn't know.
      ...(this.offersAddOns() || preset.addOns !== undefined
        ? { addOns: this.keptAddOns(preset) }
        : {}),
      ...(this.offersAddOns() || preset.clearedAddOns !== undefined
        ? { clearedAddOns: this.keptClearedAddOns(preset) }
        : {}),
    };
  }

  /**
   * The add-ons to take to another setup (#1817), by game: this game's are those `ticked` here (the ones ticked now,
   *  unless a tick is changing them) after those the setup before had for it that these rules don't offer, and every
   *  other game's are left as they were, so a look at another game neither unticks this one's nor ticks its own. A game
   *  no setup has ticked or cleared anything for has no entry, and opens as it was last started. These rules' core
   *  add-ons aren't kept, as they come with the rules.
   */
  keptAddOns(
    preset: Pick<GameSetupPreset, 'addOns'>,
    ticked: string[] = this.addOns()
  ): { [game: string]: string[] } {
    const game = this.gameKey(),
      before = preset.addOns?.[game],
      // With nothing from a setup before, what the game was last started with: the add-ons of its other rules, which
      //  these don't offer, aren't forgotten by a setup opened on these.
      had = before ?? lastNewGame(game).addOns ?? [],
      offered = new Set((this.data.game?.addOns ?? []).map(({ id }) => id)),
      // A core add-on comes with these rules, not from a tick, so it isn't taken to the game's other rules, unless it
      //  was ticked there already. A default one (#2298) is kept by `keptClearedAddOns` when it's cleared, and the same.
      core = new Set(
        (this.data.game?.addOns ?? [])
          .filter(({ core }) => core === true)
          .map(({ id }) => id)
      );

    return {
      ...preset.addOns,
      ...(offered.size > 0 || before !== undefined
        ? {
            [game]: [
              ...had.filter((id) => !offered.has(id)),
              ...addOnsToKeep(
                ticked.filter((id) => !core.has(id) || had.includes(id)),
                this.defaultAddOns(),
                { addOns: had }
              ).addOns,
            ],
          }
        : {}),
    };
  }

  /**
   * The default add-ons cleared (#2298) for each game a setup has had: this game's from what is ticked here, with
   *  those of its other rules a setup before had cleared, or it was last started with; the other games' as they were.
   */
  keptClearedAddOns(
    preset: Pick<GameSetupPreset, 'clearedAddOns'>,
    ticked: string[] = this.addOns()
  ): { [game: string]: string[] } {
    const game = this.gameKey();

    return {
      ...preset.clearedAddOns,
      [game]: addOnsToKeep(ticked, this.defaultAddOns(), {
        clearedAddOns:
          preset.clearedAddOns?.[game] ?? lastNewGame(game).clearedAddOns,
      }).clearedAddOns,
    };
  }

  /** The add-ons these rules tick for a new game unless the player clears them (#2298), by id. */
  defaultAddOns(): string[] {
    return (this.data.game?.addOns ?? [])
      .filter((addOn) => addOn.default === true)
      .map(({ id }) => id);
  }

  #newSeat(kind: SeatKind): SeatState {
    return {
      kind,
      name: '',
      civilization: RANDOM,
      leader: RANDOM,
      ai: this.data.aiClients[0] ?? '',
    };
  }

  // The size chosen, or, for one typed in, the size nearest it: for one that isn't a size (yet), the last there was.
  #sizeOrNearest(): WorldSize {
    return (
      this.size ??
      nearestSize(this.sizesOn(this.topologyId), this.width, this.height) ??
      this.#seatedFor ??
      defaultWorldSize
    );
  }

  /** How many civilizations the map has unless it's given more or fewer: a size typed in, as the nearest size has. */
  defaultSeatCount(): number {
    return Math.min(this.#sizeOrNearest().players, this.maxSeats());
  }

  /** How many city states the map has unless it's given more or fewer (#2299): none, for rules without them. */
  defaultCityStates(): number {
    return Math.min(
      defaultCityStates(this.#sizeOrNearest()),
      this.maxCityStates()
    );
  }

  /**
   * As many as the map has room for, or as there are nations to play them once every other seat has one: a city state
   *  can be one of the civilizations.
   */
  maxCityStates(): number {
    return this.offersCityStates()
      ? Math.max(
          0,
          Math.min(
            mostCityStates(this.#sizeOrNearest()),
            (this.data.cityStates ?? []).length +
              this.data.civilizations.length -
              this.#playerSeats()
          )
        )
      : 0;
  }

  /**
   * As many seats, leaving out the city states', as the map has room for, or as there are civilizations to play. A size
   *  typed in has room for as many as the rules say (#1175), when they say.
   */
  maxSeats(): number {
    return Math.min(
      this.size?.maxPlayers ??
        this.data.worldSizes?.custom?.maxPlayers ??
        this.data.civilizations.length,
      this.data.civilizations.length
    );
  }

  /** Whether the game offers any add-ons (#1817): a setup made without the answer has none. */
  offersAddOns(): boolean {
    return (this.data.game?.addOns ?? []).length > 0;
  }

  /** The add-ons ticked for this game (#1817), by id. */
  addOns(): string[] {
    return (this.data.game?.addOns ?? [])
      .filter(({ ticked }) => ticked)
      .map(({ id }) => id);
  }

  /** The game the setup is for, by its set's game (`gameOf`): its enhanced rules' set, or `''` for the only one. */
  gameKey(): string {
    const game = this.data.game;

    return game === undefined ? '' : gameOf(game, game.id);
  }

  /** The grid the rules' own sizes are on (#1175, Civ2's isometric grid), or null for rules with none (Civ1's). */
  rulesGrid(): TopologyId | null {
    return ruleWorldSizes(this.data.worldSizes) === null
      ? null
      : (this.data.worldSizes!.sizes[0]!.topologyId as TopologyId);
  }

  /** Whether `topologyId` is the grid the rules' own sizes are on, which a world on it is one of. */
  hasRuleSizesOn(topologyId: TopologyId): boolean {
    return this.rulesGrid() === topologyId;
  }

  /**
   * The grids the game can be played on (#1249): those its art is for (Civ2's: its own isometric, then the pixel art's
   *  square and hex), or, for a game drawn with whatever the player picks, null for any. An older answer, with only the
   *  grid it starts on, is played there alone.
   */
  grids(): TopologyId[] | null {
    const game = this.data.game;

    if (game === undefined) {
      return null;
    }

    return game.grids !== undefined
      ? game.grids
      : game.grid === null
      ? null
      : [game.grid];
  }

  /** Whether the game can be played on `topologyId`'s grid, and a map on it drawn here. */
  allowsGrid(topologyId: TopologyId): boolean {
    const grids = this.grids();

    return (
      (grids === null || grids.includes(topologyId)) &&
      (this.#drawable === null || this.#drawable.includes(topologyId))
    );
  }

  /** Of `drawable` (the grids a map can be drawn on), those the game can be played on. */
  gridChoices(drawable: TopologyId[]): TopologyId[] {
    return drawable.filter((grid) => this.allowsGrid(grid));
  }

  /** The grid the game starts on: its art's own (Civ2's), or its rules' sizes' (#1175), or null for the player's pick. */
  defaultGrid(): TopologyId | null {
    return this.data.game?.grid ?? this.rulesGrid();
  }

  /** The only grid the game can be on, when its art is for one alone, or null when the player picks among them. */
  fixedGrid(): TopologyId | null {
    const grids = this.grids();

    if (grids !== null) {
      return grids.length === 1 ? grids[0]! : null;
    }

    // Rules with sizes of their own, and no art of their own to say which grids: on their sizes' grid.
    return this.data.game === undefined ? this.rulesGrid() : null;
  }

  /**
   * The grid Earth is on: the rules' own Earth's (Civ2's), or else the grid chosen where Civilization's Earth is on it
   *  (square or hex, #1555), or else square, or hex where the square map can't be drawn here (#1161).
   */
  earthGrid(): TopologyId {
    return (
      this.rulesGrid() ??
      (earthWorldSizesFor(this.topologyId).length > 0
        ? this.topologyId
        : (['square', 'hex-odd-r'] as const).find((grid) =>
            this.allowsGrid(grid)
          ) ?? 'square')
    );
  }

  /** Whether Earth holds the grid: the rules' own Earth (Civ2's) is on its grid alone, Civilization's on square or hex. */
  earthHoldsGrid(): boolean {
    return this.earth && this.rulesGrid() !== null;
  }

  /**
   * The sizes on `topologyId`'s grid: the rules' own (#1175), on their own grid; on any other, the setup's own for that
   *  grid (Civilization's, #1249), with as many civilizations as the rules have room for, where they say.
   */
  sizesOn(topologyId: TopologyId): WorldSize[] {
    const rules = ruleWorldSizes(this.data.worldSizes);

    if (rules === null) {
      return worldSizesFor(topologyId);
    }

    if (this.hasRuleSizesOn(topologyId)) {
      return rules;
    }

    return withinPlayers(
      worldSizesFor(topologyId),
      Math.min(...rules.map(({ minPlayers }) => minPlayers)),
      Math.max(...rules.map(({ maxPlayers }) => maxPlayers))
    );
  }

  /** What a size typed in may be on the grid chosen: the rules' own limits on their own grid, or none to say. */
  customLimits(): CustomWorldSizeOption | null {
    return this.hasRuleSizesOn(this.topologyId) || this.rulesGrid() === null
      ? this.data.worldSizes?.custom ?? null
      : null;
  }

  /**
   * The sizes there is an Earth map for: the rules' own that say so (Civ2's, #1176), or, from rules with no sizes of
   *  their own, Civilization's Earth on its grid (square or hex, #1555), unless the game has a grid of its own.
   */
  earthSizes(): WorldSize[] {
    const sizes = ruleWorldSizes(this.data.worldSizes);

    if (sizes !== null) {
      // None where its Earth's grid has no art here (#1249): Civ2's isometric Earth without isometric art.
      return this.allowsGrid(this.earthGrid())
        ? sizes.filter(({ earth }) => earth)
        : [];
    }

    return this.defaultGrid() === null && this.allowsGrid(this.earthGrid())
      ? earthWorldSizesFor(this.earthGrid())
      : [];
  }

  sizes(): WorldSize[] {
    return this.earth ? this.earthSizes() : this.sizesOn(this.topologyId);
  }

  /** The chosen map's value, as `maps()` lists it. */
  map(): string {
    return this.size
      ? `${this.earth ? 'earth' : 'size'}:${this.size.key}`
      : 'custom';
  }

  /** This grid's sizes, Earth's sizes, and the custom size when one is typed. */
  maps(): MapChoice[] {
    const label = (size: WorldSize): string =>
      t(`NewGameWindow.WorldSize.${size.key}`, {
        width: size.width,
        height: size.height,
      });

    return [
      ...this.sizesOn(this.topologyId).map(
        (size): MapChoice => ({
          value: `size:${size.key}`,
          label: label(size),
          group: 'size',
        })
      ),
      ...this.earthSizes().map(
        (size): MapChoice => ({
          value: `earth:${size.key}`,
          label: t('GameSetup.earth', { size: label(size) }),
          group: 'earth',
        })
      ),
      ...(this.size
        ? []
        : [
            {
              value: 'custom',
              label: t('GameSetup.custom', {
                width: this.width,
                height: this.height,
              }),
              group: 'custom' as const,
            },
          ]),
    ];
  }

  chooseMap(value: string): void {
    const [kind, key] = value.split(':');

    this.earth = kind === 'earth' && this.earthSizes().length > 0;
    this.size = this.sizes().find((size) => size.key === key) ?? null;

    if (this.size) {
      this.width = this.size.width;
      this.height = this.size.height;
    }

    this.#settle();
  }

  /** The same size on the new grid has its own width and height. */
  chooseGrid(topologyId: TopologyId): void {
    this.#gridChosen = true;

    this.topologyId =
      this.fixedGrid() ??
      (this.allowsGrid(topologyId) ? topologyId : this.topologyId);

    // Civilization's Earth stays on a grid it's on (#1555), at the same size, and is left for a world of the same size on
    //  one it isn't. The rules' own Earth (Civ2's) holds its grid.
    const civilizationsEarth = this.earth && !this.earthHoldsGrid();

    if (civilizationsEarth) {
      this.earth =
        this.earthGrid() === this.topologyId && this.earthSizes().length > 0;
    }

    if (this.size) {
      const sizes =
          civilizationsEarth && this.earth
            ? this.earthSizes()
            : this.sizesOn(this.topologyId),
        area = this.size.width * this.size.height;

      // The same size by name, or, where the new grid hasn't it (Civ2's own have no Tiny or Huge, #1249), its size
      //  nearest in area, rather than a world the player never typed.
      this.size =
        sizes.find((size) => size.key === this.size!.key) ??
        [...sizes].sort(
          (a, b) =>
            Math.abs(a.width * a.height - area) -
            Math.abs(b.width * b.height - area)
        )[0] ??
        null;
      this.width = this.size?.width ?? this.width;
      this.height = this.size?.height ?? this.height;
    }

    this.#settle();
  }

  /**
   * A size typed in is a custom world, and never Earth. The seats are left as they are until `settleCustomSize`: half of
   *  a number (the 8 of 84) is another size altogether.
   */
  setCustomSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.size = null;
    this.earth = false;
  }

  /** The size typed in is as it's meant to be: the seats are made up to the numbers of the size nearest it. */
  settleCustomSize(): void {
    if (this.size === null) {
      this.#settle();
    }
  }

  // Earth is on the game's own grid (Civ2's), or else the grid chosen, square or hex. Another size has its own numbers of
  //  civilizations and city states; the same one keeps those there are, as far as it has room.
  #settle(): void {
    if (this.earth) {
      this.topologyId = this.earthGrid();
    }

    const size = this.#sizeOrNearest(),
      resized = size.key !== this.#seatedFor?.key;

    this.#seatedFor = size;

    if (resized) {
      this.#cityStatesChosen = false;
    }

    this.#seatCount(
      false,
      resized
        ? this.defaultSeatCount()
        : Math.min(this.#playerSeats(), this.maxSeats())
    );
    this.#fillSeats();
    this.#seatCount(
      true,
      resized
        ? this.defaultCityStates()
        : Math.min(this.cityStates().length, this.maxCityStates())
    );
    this.#giveBack();
  }

  // The city states playing a civilization the other seats could.
  #borrowing(): SeatState[] {
    return this.cityStates().filter(({ civilization }) =>
      this.data.civilizations.some(({ name }) => name === civilization)
    );
  }

  // Leaves the other seats a civilization each: the last city states playing one of theirs are left to chance.
  #giveBack(): void {
    this.#borrowing()
      .slice(Math.max(0, this.data.civilizations.length - this.#playerSeats()))
      .forEach((seat) => this.setCivilization(seat, RANDOM));
  }

  // Nothing has been chosen for it: a computer's, all left to chance.
  #untouched(seat: SeatState): boolean {
    return (
      seat.kind === 'computer' &&
      seat.civilization === RANDOM &&
      seat.ai === (this.data.aiClients[0] ?? '') &&
      (seat.cityStateType ?? RANDOM) === RANDOM &&
      Object.keys(seat.personality ?? {}).length === 0
    );
  }

  // Makes the city states' seats, or the others', up to `count`. Too many, and those nothing has been chosen for go
  //  first, from the end, then other computers', so the human's stays; too few, and those set aside come back first, one
  //  whose civilization has been taken since left to chance.
  #seatCount(cityState: boolean, count: number): void {
    const own = (seat: SeatState): boolean =>
      Boolean(seat.cityState) === cityState;

    for (;;) {
      const seats = this.seats.filter(own).reverse();

      if (seats.length <= count) {
        break;
      }

      const going =
        seats.find((seat) => this.#untouched(seat)) ??
        seats.find(({ kind }) => kind === 'computer') ??
        seats[0]!;

      this.seats.splice(this.seats.indexOf(going), 1);

      if (!this.#untouched(going)) {
        this.#setAside.push(going);
      }
    }

    while (this.seats.filter(own).length < count) {
      const back = [...this.#setAside].reverse().find(own);

      if (back !== undefined) {
        this.#setAside.splice(this.#setAside.indexOf(back), 1);
        // Chosen after what has been chosen since, which it gives way to.
        this.#chosenAt.delete(back);

        if (this.taken(back).has(back.civilization)) {
          this.setCivilization(back, RANDOM);
        }

        if (!this.canBeHuman(back)) {
          back.kind = 'computer';
        }
      }

      if (cityState) {
        this.seats.push(
          back ?? { ...this.#newSeat('computer'), cityState: true }
        );
      } else {
        this.#insertSeat(back);
      }
    }
  }

  canAddSeat(): boolean {
    return this.#playerSeats() < this.maxSeats();
  }

  addSeat(): void {
    if (this.canAddSeat()) {
      this.#insertSeat();
      // It may take the last nation there was for a city state.
      this.setCityStates(this.cityStates().length);
    }
  }

  // A computer's seat after the last that isn't a city state's: those come after the rest.
  #insertSeat(seat: SeatState = this.#newSeat('computer')): void {
    this.seats.splice(this.#playerSeats(), 0, seat);
  }

  // How many seats aren't a city state's.
  #playerSeats(): number {
    return this.seats.filter(({ cityState }) => !cityState).length;
  }

  /** Whether the game can have city states (#2299): its rules have some to play. */
  offersCityStates(): boolean {
    return (this.data.cityStates ?? []).length > 0;
  }

  /** The types a city state's seat chooses from, beside leaving it to chance. */
  cityStateTypes(): string[] {
    return this.data.cityStateTypes ?? [];
  }

  /** The city states' seats (#2299), which take none of the room the map has for civilizations. */
  cityStates(): SeatState[] {
    return this.seats.filter(({ cityState }) => cityState);
  }

  /** Has `count` city states, or as near as the game can: those nothing has been chosen for go first, from the end. */
  setCityStates(count: number): void {
    this.#seatCount(true, Math.max(0, Math.min(count, this.maxCityStates())));
    this.#giveBack();
  }

  /**
   * How many city states to remember for a map New Game doesn't offer again (#2299): another map has its own number,
   *  unless the player chose one, even that number.
   */
  rememberedCityStates(): number | undefined {
    return this.offersCityStates() &&
      (this.#cityStatesChosen ||
        this.cityStates().length !== this.defaultCityStates())
      ? this.cityStates().length
      : undefined;
  }

  /** The player chooses how many city states to have (#2299). */
  chooseCityStates(count: number): void {
    this.#cityStatesChosen = true;
    this.setCityStates(count);
  }

  /** The civilizations `seat` can have: a city state's, those only ever one, and then any other. */
  civilizationsFor(seat: Pick<SeatState, 'cityState'>): CivilizationOption[] {
    return seat.cityState
      ? [...(this.data.cityStates ?? []), ...this.data.civilizations]
      : this.data.civilizations;
  }

  /**
   * The fewest seats a game has: as many civilizations as the rules' sizes need at least (Civ2's three, #1175), where
   *  they say, and there are that many to play, or else one.
   */
  minSeats(): number {
    const ruleMinimum =
      ruleWorldSizes(this.data.worldSizes) === null
        ? null
        : this.size?.minPlayers ??
          this.data.worldSizes?.custom?.minPlayers ??
          null;

    return Math.max(
      1,
      Math.min(ruleMinimum ?? 1, this.data.civilizations.length)
    );
  }

  // Computer seats added after the rest, up to the fewest the game has, as far as there's room. A city state isn't one of
  //  those.
  #fillSeats(): void {
    while (this.#playerSeats() < this.minSeats() && this.canAddSeat()) {
      this.#insertSeat();
    }
  }

  /** The fewest seats stay: a game needs one, and the rules may need more. A city state's isn't one of them. */
  canRemoveSeat(seat: Pick<SeatState, 'cityState'> = {}): boolean {
    return Boolean(seat.cityState) || this.#playerSeats() > this.minSeats();
  }

  removeSeat(index: number): void {
    if (this.canRemoveSeat(this.seats[index])) {
      this.seats.splice(index, 1);
    }
  }

  /**
   * One person plays at a page (#161): a seat can be made human only while no other one is, unless the game may have
   *  more than one person in it (#2128), each at a page of their own, which isn't offered yet. Never a city state's.
   */
  canBeHuman(seat: SeatState): boolean {
    if (
      this.madeElsewhere() &&
      seat.kind !== 'human' &&
      this.seats.filter(({ kind }) => kind === 'human').length >= MOST_PEOPLE
    ) {
      return false;
    }

    return (
      seat.kind === 'human' ||
      (!seat.cityState &&
        (multiplayerAsked() ||
          !this.seats.some(
            (other) => other !== seat && other.kind === 'human'
          )))
    );
  }

  setKind(seat: SeatState, kind: SeatKind): void {
    if (kind === 'human' && !this.canBeHuman(seat)) {
      return;
    }

    seat.kind = kind;

    // Only a computer's seat stands anywhere of its own.
    if (kind === 'human') {
      delete seat.personality;
    }
  }

  /** The scales a computer's seat can be given a place on. None, where it isn't offered. */
  leaderScales(): string[] {
    return this.madeElsewhere() ? [] : this.data.leaderScales ?? [];
  }

  /**
   * The scales offered, in groups (#2361): each scale that follows no other offered here, with after it those that
   *  follow it first, in the order they're offered. A scale whose leaders aren't offered leads a group of its own.
   */
  leaderScaleGroups(): string[][] {
    const offered = this.leaderScales(),
      leaderOf = (scale: string): string | null =>
        (this.data.leaderFollows?.[scale] ?? []).find(
          (followed) => followed !== scale && offered.includes(followed)
        ) ?? null;

    const groups = offered
        .filter((scale) => leaderOf(scale) === null)
        .map((scale) => [
          scale,
          ...offered.filter((other) => leaderOf(other) === scale),
        ]),
      grouped = new Set(groups.flat());

    // One that follows a scale which itself follows another is under neither: it's listed alone, not lost.
    return [
      ...groups,
      ...offered.filter((scale) => !grouped.has(scale)).map((scale) => [scale]),
    ];
  }

  /** Whether `seat` can be given places of its own: a computer's, and not a city state's, where there are scales. */
  hasPersonality(seat: SeatState): boolean {
    return (
      seat.kind === 'computer' &&
      !seat.cityState &&
      this.leaderScales().length > 0
    );
  }

  /** The places `seat` has of its own, for a seat that can have any. */
  personality(seat: SeatState): { [scale: string]: number } {
    return this.hasPersonality(seat)
      ? Object.fromEntries(
          Object.entries(seat.personality ?? {}).filter(
            ([scale, place]) =>
              this.leaderScales().includes(scale) && isPlace(place)
          )
        )
      : {};
  }

  /** Whether a seat's personality is also shown as a code (#2361). */
  personalityCodes(): boolean {
    return this.data.personalityCodes === true;
  }

  /** Gives `seat` these places and no others: those on a scale offered here, where a place can be. */
  setPersonality(seat: SeatState, places: { [scale: string]: number }): void {
    const personality = Object.fromEntries(
      Object.entries(places).filter(
        ([scale, place]) =>
          this.leaderScales().includes(scale) && isPlace(place)
      )
    );

    if (Object.keys(personality).length === 0) {
      delete seat.personality;

      return;
    }

    seat.personality = personality;
  }

  /** Puts `seat` at `place` on `scale`, or leaves that scale alone again (null). */
  setPlace(seat: SeatState, scale: string, place: number | null): void {
    const { [scale]: was, ...others } = seat.personality ?? {},
      personality = {
        ...others,
        ...(place !== null && isPlace(place) ? { [scale]: place } : {}),
      };

    if (Object.keys(personality).length === 0) {
      delete seat.personality;

      return;
    }

    seat.personality = personality;
  }

  /** The leader `seat` is known to have, by class name: one chosen, or its civilization's only one. Null while it's left to chance. */
  knownLeader(seat: SeatState): string | null {
    const leaders = this.civilization(seat)?.leaders ?? [];

    return leaders.length === 1
      ? leaders[0]!
      : leaders.includes(seat.leader)
      ? seat.leader
      : null;
  }

  /**
   * Where `seat` would stand on each scale were that one left alone, as the rules say, its leader's part left out
   *  while that's left to chance: what follows a place the seat has still follows it. Null from a worker that doesn't
   *  answer.
   */
  async standing(
    transport: Transport,
    seat: SeatState
  ): Promise<{ [scale: string]: number } | null> {
    return (
      (
        await transport.request(
          new LeaderScales({
            leader: this.knownLeader(seat),
            personality: this.personality(seat),
          })
        )
      )?.unset ?? null
    );
  }

  /** Nobody plays: the game is watched (#607). */
  watched(): boolean {
    return !this.seats.some((seat) => seat.kind === 'human');
  }

  /** The civilizations the rules keep off the map beside the other seats' choices (#2298), which this one can't have. */
  ruledOut(seat: SeatState): Set<string> {
    // Answered for as many seats as there are, or not yet for these.
    if (this.#ruledOut.length !== this.seats.length) {
      return new Set();
    }

    return new Set(this.#ruledOut[this.seats.indexOf(seat)] ?? []);
  }

  // What the worker is asked about: the map, and each seat's civilization, `null` where it's left to chance.
  #ruledOutQuery(): CivilizationsRuledOutQuery {
    return {
      map: {
        topologyId: this.topologyId,
        earth: this.earth,
        width: this.width,
        height: this.height,
      },
      seats: this.seats.map(({ civilization }) =>
        civilization === RANDOM ? null : civilization
      ),
    };
  }

  /**
   * Asks the worker which civilizations each seat can't have beside the others' on the map (#2298), once the map or a
   *  seat's civilization has changed since it last asked, and resolves whether `ruledOut` changed, for the seats to be
   *  drawn again. A seat whose own choice is ruled out goes back to chance: the later of two that can't play together,
   *  so the one chosen first stays. With no civilization chosen, nothing is ruled out, and nothing is asked. Never
   *  rejects: an answer that doesn't come leaves nothing ruled out.
   */
  askRuledOut(transport: Transport): Promise<boolean> {
    const made = this.#ruledOutAsk.then(async (): Promise<boolean> => {
      let changed = false;

      for (;;) {
        this.seats.forEach((seat) => {
          if (this.#chosenAt.get(seat)?.civilization !== seat.civilization) {
            this.#chosenAt.set(seat, {
              civilization: seat.civilization,
              at: this.#choices++,
            });
          }
        });

        const query = this.#ruledOutQuery(),
          asked = JSON.stringify(query);

        if (asked === this.#ruledOutAsked) {
          return changed;
        }

        this.#ruledOutAsked = asked;

        let answer: string[][] = [];

        if (query.seats.some((civilization) => civilization !== null)) {
          try {
            answer =
              (await transport.request(new CivilizationsRuledOut(query))) ?? [];
          } catch (error) {
            // Asked again next time, rather than taken as nothing ruled out.
            this.#ruledOutAsked = '';

            unlessRequestFailed(error);

            return changed;
          }
        }

        // The map or a seat changed while it was asked: the answer is for seats that aren't there now, so it's asked
        //  again for those that are.
        if (JSON.stringify(this.#ruledOutQuery()) !== asked) {
          continue;
        }

        if (JSON.stringify(answer) !== JSON.stringify(this.#ruledOut)) {
          this.#ruledOut = answer;
          changed = true;
        }

        // Of the seats whose choice can't play beside the others', the one chosen last.
        const latest = this.seats
          .filter(
            (seat, index) =>
              seat.civilization !== RANDOM &&
              (answer[index] ?? []).includes(seat.civilization)
          )
          .reduce<SeatState | null>(
            (latest, seat) =>
              latest === null ||
              (this.#chosenAt.get(seat)?.at ?? 0) >=
                (this.#chosenAt.get(latest)?.at ?? 0)
                ? seat
                : latest,
            null
          );

        if (latest === null) {
          return changed;
        }

        this.setCivilization(latest, RANDOM);
        changed = true;
      }
    });

    this.#ruledOutAsk = made.catch((): boolean => false);

    return this.#ruledOutAsk;
  }

  /**
   * The civilizations the other seats have chosen, which this one can't; and for a city state, all of theirs, where they
   *  need every one that's left.
   */
  taken(except: SeatState): Set<string> {
    const borrowed = this.#borrowing().filter((seat) => seat !== except).length,
      spare =
        !except.cityState ||
        this.#playerSeats() + borrowed < this.data.civilizations.length;

    return new Set([
      ...this.seats
        .filter((seat) => seat !== except && seat.civilization !== RANDOM)
        .map((seat) => seat.civilization),
      ...(spare
        ? []
        : this.data.civilizations
            .map(({ name }) => name)
            .filter((name) => name !== except.civilization)),
    ]);
  }

  civilization(seat: SeatState): CivilizationOption | null {
    return (
      this.civilizationsFor(seat).find(
        ({ name }) => name === seat.civilization
      ) ?? null
    );
  }

  /** A civilization with one leader is played by that leader; with more, any of them, or one left to chance. */
  setCivilization(seat: SeatState, civilization: string): void {
    seat.civilization = civilization;

    const leaders = this.civilization(seat)?.leaders ?? [];

    seat.leader = leaders.length === 1 ? leaders[0]! : RANDOM;
  }

  /** What's wrong with the size typed in, if anything, for the field it's in. */
  problem(width: string, height: string): ReturnType<typeof customSizeProblem> {
    return this.earth
      ? null
      : customSizeProblem(this.topologyId, width, height, this.customLimits());
  }

  /** A chosen leader is sent, but not a civilization's lone one, which the worker would choose anyway. */
  sendsLeader(seat: SeatState): boolean {
    return (
      seat.civilization !== RANDOM &&
      seat.leader !== RANDOM &&
      (this.civilization(seat)?.leaders.length ?? 0) > 1
    );
  }

  /**
   * The seats as the worker takes them: random and the default AI left out, and a leader only as `sendsLeader()`
   *  says.
   */
  seatsPayload(): object[] {
    return this.seats.map((seat) => ({
      kind: seat.kind,
      ...(seat.kind === 'human' && seat.name.trim() !== ''
        ? { name: seat.name.trim() }
        : {}),
      ...(seat.civilization !== RANDOM
        ? { civilization: seat.civilization }
        : {}),
      ...(this.sendsLeader(seat) ? { leader: seat.leader } : {}),
      ...(seat.kind === 'computer' &&
      seat.ai !== '' &&
      seat.ai !== this.data.aiClients[0]
        ? { ai: seat.ai }
        : {}),
      ...(seat.cityState ? { cityState: true } : {}),
      ...(seat.cityState && (seat.cityStateType ?? RANDOM) !== RANDOM
        ? { cityStateType: seat.cityStateType }
        : {}),
      ...(Object.keys(this.personality(seat)).length > 0
        ? { personality: this.personality(seat) }
        : {}),
    }));
  }

  /**
   * Switches a rule set or a rule on or off (`value` a boolean), or picks the member of a choice (its id), and takes
   *  the sets as the worker says they then are. Not answered, the player has been told, and the sets are as they were.
   */
  changeRuleSet(transport: Transport, change: RuleSetChoice): Promise<void> {
    const made = this.#ruleSetChange.then(async (): Promise<void> => {
      try {
        const { sets, choices, problems } = await transport.request(
          new RuleSets({ choices: this.ruleSetChoices, change })
        );

        this.ruleSets = sets;
        this.ruleSetChoices = choices;
        this.ruleSetProblems = problems ?? [];
      } catch (error) {
        unlessRequestFailed(error);
      }
    });

    // The caller hears of anything other than a request not answered, as the surprise it is (#580).
    this.#ruleSetChange = made.catch((): void => {
      this.#changeFailed = true;
    });

    return made;
  }

  /**
   * The setup was closed: a start waiting on a rule set switched a moment ago sends nothing. One that has gone ahead
   *  is not stopped.
   */
  cancelStart(): void {
    this.#cancelled = true;
    this.#calledOff?.abort();
  }

  /**
   * Whether its game is made somewhere other than this page (#165), which takes less than one here: who plays each seat,
   *  and the rules one by one, aren't asked.
   */
  madeElsewhere(): boolean {
    return this.#elsewhere !== null;
  }

  /** Whether Start has been pressed, and the game is going ahead or waiting on a rule set switched a moment ago. */
  starting(): boolean {
    return this.#starting;
  }

  /**
   * What the rules' own generator lets the game choose about a random world, in their order: shown in place of the land
   *  (`land`), which such a generator doesn't read. None from rules that leave the land to the page (Civ1's).
   */
  worldChoices(): WorldChoiceOption[] {
    return offeredWorldChoices(this.data.worldSizes);
  }

  /** Picks `value` for the choice `key`, or leaves it to chance (`RANDOM`). */
  pickWorldChoice(key: string, value: string): void {
    this.worldChoicesPicked = usableWorldChoices(this.worldChoices(), {
      ...this.worldChoicesPicked,
      [key]: value,
    });
  }

  /**
   * Whether Start can be pressed: not while the rule sets have a problem that blocks, which the Rules section says
   *  (#954), nor while a start, or a switch to another game, is on its way already.
   */
  canStart(): boolean {
    return !this.switching && !this.ruleSetsBlockStart() && !this.starting();
  }

  /** Whether the rule sets, as the worker last described them, have a problem that keeps a game from starting (#954). */
  ruleSetsBlockStart(): boolean {
    return this.ruleSetProblems.some(({ blocking }) => blocking);
  }

  /**
   * Sends the world options and the seats as one `setOptions`, then `start`. Not answered, the player has been told,
   *  and the main menu is still there, with no game started (#580).
   *
   * Every rule set switched a moment ago is waited for, as it is part of what is sent (#954), and nothing is sent, and
   *  this resolves `false`, if one of them failed for a reason other than going unanswered, if they left the rule sets
   *  with a problem that blocks, or if the setup was closed meanwhile (`cancelStart`): for the setup to stay open and
   *  show why, or to go. Otherwise `goingAhead` is called before anything is sent, and this resolves `true`.
   */
  async start(
    transport: Transport,
    onFinished?: FinishedHandler,
    goingAhead: () => void = () => {}
  ): Promise<boolean> {
    this.#starting = true;
    this.#cancelled = false;
    this.#changeFailed = false;
    this.settleCustomSize();

    // Until the changes are still: one made while waiting is waited for too.
    let pending: Promise<void>;

    do {
      pending = this.#ruleSetChange;

      await pending;
    } while (pending !== this.#ruleSetChange);

    // A seat that can't play beside the others has gone back to chance before anything is sent (#2298).
    await this.#ruledOutAsk;

    if (this.#changeFailed || this.#cancelled || this.ruleSetsBlockStart()) {
      this.#starting = false;

      return false;
    }

    if (this.#elsewhere !== null) {
      this.#calledOff = new AbortController();

      try {
        const made = await this.#elsewhere.make(this, this.#calledOff.signal);

        if (made && !this.#cancelled) {
          goingAhead();
        }

        return made;
      } finally {
        this.#calledOff = null;
        this.#starting = false;
      }
    }

    // The art its map is drawn with, which may have to be fetched (#1063): without it, the setup stays open; closed
    //  while it was fetched, nothing starts.
    if (!(await prepareStart(this.topologyId)) || this.#cancelled) {
      this.#starting = false;

      return false;
    }

    goingAhead();

    if (this.difficulty !== '') {
      rememberDifficulty(this.difficulty);
    }

    try {
      await transport.request(
        new Request('setOptions', {
          topologyId: this.topologyId,
          earth: this.earth,
          width: this.width,
          height: this.height,
          // Earth's land is its map's, so nothing is chosen about it.
          ...(this.worldChoices().length > 0
            ? worldChoiceOptions(
                this.worldChoices(),
                this.earth ? {} : this.worldChoicesPicked
              )
            : this.land),
          difficulty: this.difficulty,
          ruleSets: this.ruleSetChoices,
          seats: this.seatsPayload(),
          // Nor is it a campaign's chapter, whatever the worker was sent for a game that then didn't start.
          campaign: undefined,
        })
      );
    } catch (error) {
      unlessRequestFailed(error);

      return true;
    }

    // What New Game starts this game with next time (#1247): a size it offers, on its grid, not Earth or a size typed.
    const game = this.gameKey(),
      // The add-ons the game is played with next time (#1817): those ticked, with those kept for the game's other
      //  rules; where these rules offer none, what the setup before had for the game (cleared there, they stay
      //  cleared), or else what it was last started with, so its original rules don't forget its enhanced rules'.
      addOns =
        this.keptAddOns({ addOns: this.#addOnsBefore })[game] ??
        lastNewGame(game).addOns,
      // And the default add-ons cleared (#2298), where these rules have any or a setup before had cleared some.
      clearedAddOns =
        this.defaultAddOns().length > 0 ||
        this.#clearedBefore?.[game] !== undefined
          ? this.keptClearedAddOns({ clearedAddOns: this.#clearedBefore })[game]
          : lastNewGame(game).clearedAddOns;

    if (!this.earth && this.size !== null) {
      rememberNewGame(game, {
        topologyId: this.topologyId,
        size: this.size.key,
        players: this.#playerSeats(),
        // Rules without any keep what the game's others had.
        ...(this.offersCityStates()
          ? { cityStates: this.cityStates().length }
          : lastNewGame(game).cityStates === undefined
          ? {}
          : { cityStates: lastNewGame(game).cityStates }),
        // Only for a game that has had any (#1817): one without keeps what it always kept.
        ...(addOns === undefined ? {} : { addOns }),
        ...(clearedAddOns === undefined ? {} : { clearedAddOns }),
      });
    } else if (
      this.offersAddOns() ||
      this.#addOnsBefore?.[game] !== undefined
    ) {
      // On Earth or a size typed in, the add-ons are still what the game is played with next time (#1817), and so are the
      //  city states, which come with one (#2299): the rest stays as the last game that set it left it.
      rememberAddOns(
        game,
        addOns ?? [],
        undefined,
        clearedAddOns,
        this.rememberedCityStates()
      );
    }

    if (onFinished) {
      await onFinished();
    }

    // Before it's told to, so that however soon its game comes, the wait began first.
    worldBuilding();
    transport.send('start', null);

    return true;
  }
}

export default GameSetup;
