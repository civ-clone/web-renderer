import { SeatChanges } from './lib/savedSeats';
import type { SaveRepairRequest } from './lib/saveRepairs';
import { RemoteInbound, RemoteOutbound } from './lib/remote';
import { CheatPlayersResult } from './Requests/CheatPlayers';
import { CivilizationOption } from './Requests/Civilizations';
import { CivilizationsRuledOutQuery } from './Requests/CivilizationsRuledOut';
import { ObserverState, ObserverChoice } from './observer';
import { DifficultyOption } from './Requests/Difficulties';
import { RuleSetsAnswer, RuleSetsQuery } from './Requests/RuleSets';
import { PluginSetsAnswer } from './Requests/PluginSets';
import { WorldSizesAnswer } from './Requests/WorldSizes';
import { GoToTurnsAnswer, GoToTurnsAsked } from './Requests/GoToTurns';
import {
  IntelligenceRow,
  MilitaryReport,
  CivilizationScore,
  CivilizationPowerRow,
  GameOverDetails,
  TopCitiesRow,
  WondersRow,
} from './reports';
import type { CouncilReport } from './council';
import { RequirementData } from './requirements';
import {
  CivilopediaEntryInForce,
  CivilopediaEntry,
  UnavailableBuildItem,
} from './civilopedia';
import type { BattleSound } from './battles';
import type { MapEvent } from './mapEvents';
import type { QueueEdit } from './cityBuild';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import {
  TransportData,
  TransportFailure,
  TransportMessage as CoreTransportMessage,
} from '@civ-clone/core-data-client/Transport';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import { DataPatch } from '@civ-clone/core-data-client/DataQueue';
import Notification from './Notification';
import { Agreement, RememberedHandovers } from './lib/passedOn';
import type { GameCopySent } from './lib/gameCopy';

// civ.one's channels between the page and the worker (#825): what is sent on each and what comes back. The transport
//  itself, and how requests are matched to their replies, is `@civ-clone/core-data-client`'s.

/** One message as it crosses, on one of civ.one's channels. */
export type TransportMessage<
  Channel extends keyof TransportDataMap = keyof TransportDataMap
> = CoreTransportMessage<TransportDataMap, Channel>;

/** What a save is of, for the main menu's Continue to show (#749). */
export type SaveDetails = {
  // The player's civilization, by name, as a translation's `_` key takes it.
  civilization: string;
  turn: number;
  // Negative for BCE.
  year: number;
  // How many years a turn is, where it is part of a year (a scenario's two turns to the year, 0.5), for Continue to
  //  say which part of the year it is: left out in a game of whole years, and in older saves.
  yearsPerTurn?: number;
  // Which game it's of, the same in every save of it (#1180), which the worker says: missing from older saves.
  game?: string;
};

// Something went wrong in the worker (#470). `notAnswering` is the page's own: the worker has said nothing for a while
//  when a request is waiting on it, and the page says so in its own words, as `message` names no more than a channel.
export type TransportWorkerError = {
  message: string;
  notAnswering?: boolean;
};

// A `notification` the page translates (#588): the key, in the default namespace, and what its text reads. The others
//  on that channel are text as it is shown.
export type TransportTranslatedNotice = {
  key: string;
  data: { [key: string]: unknown };
};

// An action the worker has handled, as the UI sent it: enough to tell which one it was (#326).
export type TransportHandledAction = {
  name: string;
  id?: string;
  unitAction?: string;
  target?: string;
  // An `EndTurn` that ended the turn: `turnEnded` follows at once. Unset when it was refused (#491) and the turn goes on,
  //  so the page can tell which as the answer comes (#1169).
  turnEnded?: boolean;
};

type TransportPlayerAction = {
  [Name in keyof TransportPlayerActionMap]: {
    name: Name;
  } & TransportPlayerActionMap[Name];
}[keyof TransportPlayerActionMap];

type TransportCheatData = {
  [Name in keyof CheatDataMap]: {
    name: Name;
    value: CheatDataMap[Name];
  };
}[keyof CheatDataMap];

declare global {
  interface TransportDataMap {
    [key: string]: TransportData;
    action: TransportData<never, TransportPlayerAction>;
    // An action has been handled and the patch with its result has gone, so the UI can settle a move it drew ahead of
    //  the answer (#326).
    actionHandled: TransportData<TransportHandledAction, never>;
    // The AI clients a computer seat can be given, for the game setup (#604).
    aiClients: TransportData<string[], null>;
    cheat: TransportData<never, TransportCheatData>;
    cheatAdvances: TransportData<string[], string | null>;
    cheatPlayers: TransportData<CheatPlayersResult[], null>;
    cheatUnitTypes: TransportData<string[], null>;
    // What a city can build (#324): the reply is standalone, so it resolves without the game data.
    cityBuildAvailable: TransportData<ObjectMap, string>;
    // What a city can't build, and the ids of the rules that refuse each item (#183).
    cityBuildUnavailable: TransportData<UnavailableBuildItem[], string>;
    // A unit's order that one of the player's actions carries (#2088): the reply is standalone, or `null` where no
    //  plugin's player action carries an order of that name.
    carriedOrders: TransportData<
      ObjectMap | null,
      { unit: string; order: string }
    >;
    chooseFromList: TransportData<ChoiceMeta<keyof ChoiceMetaDataMap>, string>;
    // The player's Civilization Score (#149).
    civilizationScore: TransportData<CivilizationScore, null>;
    // Every civilization's score, ranked, the unmet unnamed (#701).
    civilizationPower: TransportData<CivilizationPowerRow[], null>;
    // Watching a game nobody here plays (#607): the players to see it as, the one seen as, and whether the turns are
    //  held. Sent whenever any of that changes, before the viewed player's `gameData`.
    observer: TransportData<ObserverState, never>;
    // The page's choice of what to see the game as: some civilisations' game together, or the whole map (#613).
    observe: TransportData<never, { view: ObserverChoice }>;
    // A city a watcher opens, by its square (#613): answered in full, as `investigateCity` is sent, or `null` when
    //  there is none there to open.
    observeCity: TransportData<ObjectMap | null, { x: number; y: number }>;
    // Hold the turns between turns, and let them go again.
    pause: TransportData<never, null>;
    resume: TransportData<never, null>;
    // The civilizations still to be chosen, with their leaders, for the game setup (#604).
    civilizations: TransportData<CivilizationOption[], null>;
    // The types a city state can be, by class name, for the game setup to choose from.
    cityStateTypes: TransportData<string[], null>;
    // For each seat of a game being set up, the civilizations it can't have beside the other seats' on its map (#2298).
    civilizationsRuledOut: TransportData<
      string[][],
      CivilizationsRuledOutQuery
    >;
    // A battle the player sees or fights (#126): what it sounds like, for the page to play.
    battle: TransportData<BattleSound, never>;
    // A move or a battle the player sees, as it happens, before the tile patches that show where things are after it
    //  (docs/3d-renderer.md §8): for a map that shows it happening.
    mapEvent: TransportData<MapEvent, never>;
    // The difficulty levels the rules offer, for the new game menu (#173).
    difficulties: TransportData<DifficultyOption[], null>;
    // What the game has none of, by name (#2353): `wonders`.
    gameLacks: TransportData<string[], null>;
    // The units that found cities in this game, by class name (#2353).
    cityFounders: TransportData<string[], null>;
    // The world sizes the rules offer a new game, and what a size typed in may be (#1175).
    worldSizes: TransportData<WorldSizesAnswer, null>;
    // The rule sets a new game can switch (#158): as they start, or as they are with some choices and a change made.
    ruleSets: TransportData<RuleSetsAnswer, RuleSetsQuery | null>;
    // The sets of plugins a new game can be played with (#668), for the art packs the page has imported, and the one
    //  loaded; and loading one, which fixes the worker's set.
    pluginSets: TransportData<PluginSetsAnswer, string[]>;
    choosePluginSet: TransportData<
      string,
      string | { id: string; addOns: string[] }
    >;
    // A Diplomat has established an embassy (#58): the civilization it's with, to open the intelligence report on.
    embassyEstablished: TransportData<string, never>;
    // A Diplomat has asked to meet a leader whom a person plays (#1835): the civilization, to open the report on, which
    //  has what may be offered them.
    meetWithPerson: TransportData<string, never>;
    // Keep playing after the game has ended (#176).
    gameContinue: TransportData<never, null>;
    // The map as it is sent, not rebuilt: the UI builds its game data from it once, itself (#333).
    gameData: TransportData<ObjectMap, ObjectMap>;
    gameDataPatch: TransportData<DataPatch[], DataPatch[]>;
    gameNotification: TransportData<Notification, Notification>;
    // How the game ended, for the ending window (#176).
    gameOver: TransportData<GameOverDetails, never>;
    // About how many turns a GoTo to a tile would take, for the unit menu's Go to row (#2290).
    goToTurns: TransportData<GoToTurnsAnswer, GoToTurnsAsked>;
    // The intelligence report (F3, #58).
    intelligence: TransportData<IntelligenceRow[], null>;
    // The Military report (F2, #405).
    military: TransportData<MilitaryReport, null>;
    // What the High Council has to say (#2122).
    council: TransportData<CouncilReport, null>;
    // A city a Diplomat has investigated (#58), to show read-only.
    investigateCity: TransportData<ObjectMap, never>;
    // Every requirement entry (#37), for the civilopedia (#183).
    getRequirements: TransportData<RequirementData[], null>;
    // What a plugin's page part asks its worker part (#2133): plain data, as the plugin has it.
    pluginRequest: TransportData<unknown, { name: string; data: unknown }>;
    // Every entry the civilopedia shows (#183).
    getCivilopedia: TransportData<CivilopediaEntry[], null>;
    // An entry's effects as they stand for the local player, by its save key, or `null` with no player to ask about (#1310).
    getCivilopediaInForce: TransportData<
      CivilopediaEntryInForce | null,
      string
    >;
    getOptions: TransportData<
      {
        [key: string]: any;
      },
      string[]
    >;
    // The UI asks for a save and gets the file back to hand to the player;
    // `load` goes the other way, into a worker that has not started a game.
    // A save to load, and the seats reassigned on the page before it loads (#608), by player id. With `repair`, a save
    //  made by an older version that the player asked to be fixed (`lib/saveRepairs.ts`): fixed as it's loaded, and kept
    //  as a new save under the name given.
    load: TransportData<
      null,
      { data: string; seats?: SeatChanges; repair?: SaveRepairRequest }
    >;
    // The line along the top of the page (`NotificationBar`): text, or a key for the page to translate (#588).
    notification: TransportData<string | TransportTranslatedNotice, never>;
    // A unit's GoTo stopped next to its destination, which offers more than a move (#357): the unit and the tile, to
    //  choose what to do there as the arrow keys would.
    unitHalted: TransportData<{ target: string; unit: string }, never>;
    // `autosave` (#653), a new game's first turn or a later one: the file comes back compressed, on `autosaveGame`.
    // `details` (#749), what the save is of for the main menu to show, comes back with the file as it was sent.
    // `handOver` (#1118), the game carried over a reload: the file comes back on `handOverGame`, and is kept nowhere.
    // `passOn` (#2128), the game to be sent to the person whose turn it is: the file comes back on `saveGame`, saying so.
    // `endedFor` (#2347), with `passOn`, a game that has ended, to be sent to a person who is away so that they see
    //  its ending: the file opens as them, and comes back saying whose it is.
    save: TransportData<
      null,
      {
        name: string;
        autosave?: 'start' | 'autosave';
        handOver?: boolean;
        passOn?: boolean;
        endedFor?: string;
        details?: SaveDetails;
      }
    >;
    saveGame: TransportData<
      {
        name: string;
        data: string;
        details?: SaveDetails;
        passOn?: boolean;
        endedFor?: string;
      },
      never
    >;
    // The game has ended with people in it who are away (#2347), who see its ending only from a file: who they
    //  are, for the page to offer each of them theirs (`save`'s `endedFor`). Their civilization is said only where
    //  the player here has met them. Sent before the ending itself (`gameOver`).
    endedAway: TransportData<
      { player: string; name: string | null; civilization: string | null }[],
      never
    >;
    // The turn has come of a person who isn't at this page (#2128), and the game waits for them: it is theirs to be
    //  sent, as a save. Their name as the game was set up with it, and their civilization, by class name, where the
    //  player here has met them.
    //  `seats` is who plays from a page of their own, for the game to be opened at this page with them still in it
    //  (#161).
    // `gone`, where they were playing from a page of their own and its connection has gone: the game goes on by
    //  itself if they are back (`passOnOver`). `votes`, how the others stand on the computer's playing for them
    //  until then (`playFor`): whom it is asked of, how many have agreed and how many it takes, and whether the player
    //  here has. `between`, the game and the two players of it, by id, where somebody plays it at this page: for the
    //  page to know who has taken their turn there before.
    passOn: TransportData<
      {
        between?: { game: string; from: string; to: string };
        name: string | null;
        civilization: string | null;
        seats?: SeatChanges;
        gone?: boolean;
        votes?: Agreement & { for: string; mine: boolean };
      },
      never
    >;
    // How the others stand has changed while the game waits, one of them going or coming back, with nothing new said:
    //  the file that passes the game on is the same, and only what the offer says of it changes.
    passOnCounted: TransportData<Agreement & { for: string }, never>;
    // The player the game was waiting for is back, and it goes on: there is nothing to pass on after all.
    passOnOver: TransportData<null, never>;
    // This player would have the computer play for the player the game is waiting for, until they are back: it does
    //  once more than half of the others have said so, which with two people in the game is this one alone.
    //  `for`, the player their page asked it of (`passOn`'s or `playForAsked`'s), so that an answer to a question no
    //  longer asked isn't taken as one about somebody else; with none, whoever the game waits on.
    playFor: TransportData<never, { for: string } | null>;
    // This player, at a page of their own, hasn't said: who it is of, as `passOn` says it, and how the others stand.
    //  With `agreed` of none, nobody has asked yet and it is theirs to. Null once there is nothing to say any more.
    playForAsked: TransportData<
      | ({
          for: string;
          name: string | null;
          civilization: string | null;
        } & Agreement)
      | null,
      never
    >;
    // The game's history of being passed on (#2128), as it now is, for the browser to remember: which game, how many
    //  times, and the last of them.
    handovers: TransportData<{ game: string } & RememberedHandovers, never>;
    // To a player somewhere else (#2128): the whole game for them to keep a copy of, packed, or what changed in it since
    //  the copy they have (`lib/gameCopy.ts`). `opensAs` is their own player, whose file their copy is. From them,
    //  with nothing: their copy has gone wrong, and they ask for the whole game again.
    copy: TransportData<GameCopySent, null>;
    // The game as it is, to be loaded again by the page that replaces this one (#1118): a new theme's interface art.
    handOverGame: TransportData<{ data: string }, never>;
    // A save taken as a turn started (#653), gzipped in the worker where it can be, as the page would a download.
    autosaveGame: TransportData<
      {
        name: string;
        kind: 'start' | 'autosave';
        data: Blob;
        details?: SaveDetails;
      },
      never
    >;
    // Game → Retire (#176, #362).
    retire: TransportData<never, null>;
    setOption: TransportData<
      null,
      {
        name: string;
        value: any;
      }
    >;
    setOptions: TransportData<
      null,
      {
        [key: string]: any;
      }
    >;
    start: TransportData<null, null>;
    // Everything between a player whose page is somewhere else and their seat in the worker (#162), which goes
    //  through the host's page (`lib/remote.ts`).
    remote: TransportData<RemoteOutbound, RemoteInbound>;
    // A request the worker could not answer, so the page's `request` with its id rejects, rather than waiting for good
    //  (#470).
    requestFailed: TransportData<TransportFailure, never>;
    // A load that failed (#470): the page says so and goes back to the main menu. `repairable` for a save loaded as it
    //  is that a repair matches (`saveRepairs.ts`), made by an older version: the page offers to fix it, in its own
    //  words, and `message`, which names the repairs, is only for the console.
    loadFailed: TransportData<{ message: string; repairable?: boolean }, never>;
    // A save the worker could not build (#581): the page says so, as it does one it could not write.
    // `handOver` when it was the game being carried over to a new page (#1118, #1144).
    // `passOn` for the save that passes the game on (#2128), which the page offers again: the game waits on it.
    //  `whole` when `message` says all there is to say, and isn't only why.
    saveFailed: TransportData<
      {
        message: string;
        handOver?: boolean;
        passOn?: boolean;
        whole?: boolean;
      },
      never
    >;
    // The Top Cities in the World report (#124): the UI asks for up to this many rows.
    topCities: TransportData<TopCitiesRow[], number>;
    // The Wonders of the World report (#992): every Wonder built, in the Wonders' own order.
    wonders: TransportData<WondersRow[], null>;
    // The worker has accepted `EndTurn`: nothing the UI sends is listened for until `turnStarted`.
    turnEnded: TransportData<null, never>;
    // The new turn is in the UI's data and the worker is listening for actions again.
    turnStarted: TransportData<null, never>;
    // The UI asks for the actions of the unit it has made active (#323), by its id. The answer is a `gameDataPatch`.
    unitActions: TransportData<never, string>;
    // Something went wrong in the worker that nothing else answers for (#470): an uncaught error or rejection, a game
    //  that could not start, an action that threw. The page says so. `WorkerTransport` sends the page's own listeners
    //  one for an error the `Worker` itself raises, a request the worker could not answer, and a worker that has said
    //  nothing for a while when a request is waiting on it.
    workerError: TransportData<TransportWorkerError, never>;
    // The worker has started and is listening (#470): until it has said anything, the page can't tell a worker that
    //  has stopped answering from one that is still loading.
    ready: TransportData<null, never>;
    // A sign of life as each player's turn starts (#470), which says no more than that.
    alive: TransportData<null, never>;
  }

  interface TransportPlayerActionMap {
    ActiveUnit: {
      id: string;
      unitAction: string;
      target: string;
      // Where the target is, for one the player hasn't discovered (`Unit.undiscoveredTargets`): it has no id that lasts.
      at?: { x: number; y: number };
      // What the player chose for an action that offers a choice (M2b): the improvement to pillage, by type name.
      choice?: string;
    };
    AdjustTradeRates: {
      id: string;
      value: [string, number][];
    };
    // A unit's order for its own tile that one of the player's actions carries (#2088), whether or not the unit is active
    //  or has moves left.
    CarriedOrder: {
      id: string;
      unitAction: string;
      choice?: string;
    };
    // Answers an offer put to the player (#1835), by its id.
    AnswerOffer: {
      id: string;
      accept: boolean;
    };
    // Offers another person a treaty, by their civilization and the name of its kind of term, or a whole deal, as a
    //  plugin's page part says it (`put`); and takes an offer back by its id.
    MakeOffer:
      | { civilization: string; kind: string }
      // `instead`: the id of one of theirs that this is the answer to, declined once this is sent and not before.
      | { civilization: string; put: unknown; instead?: string };
    WithdrawOffer: {
      id: string;
    };
    // `chosen` starts that build and takes the city off Auto; `auto` puts the city on Auto, or takes it off and leaves
    //  its build as it is (#194); `lock` locks its production, so it starts the same again once it's finished, taking
    //  it off Auto, or unlocks it (#1815).
    ChangeProduction: {
      id: string;
      chosen?: string;
      auto?: boolean;
      // With `auto`, what the city chooses from, under rules with a choice (Civ2's `units` or `improvements`, M2c).
      autoMode?: string;
      lock?: boolean;
      queue?: QueueEdit;
    };
    ChooseGovernment: {
      id: string;
      chosen: string;
    };
    ChooseResearch: {
      id: string;
      chosen: string;
    };
    ChangeSpecialist: {
      id: string;
    };
    ChangeWorkedTile: {
      id: string;
      tile: string;
    };
    CityBuild: {
      id: string;
      chosen?: string;
      auto?: boolean;
      // With `auto`, what the city chooses from, under rules with a choice (Civ2's `units` or `improvements`, M2c).
      autoMode?: string;
      lock?: boolean;
      queue?: QueueEdit;
    };
    CompleteProduction: {
      id: string;
      treasury: string;
    };
    // War on another civilization, declared from the Foreign Advisor where the rules let the player (Civilization IV's).
    DeclareWar: {
      civilization: string;
    };
    EndTurn: {};
    InactiveUnit: {
      id: string;
    };
    LaunchSpaceship: {
      id: string;
    };
    // Talks with another civilization, opened from the Foreign Advisor where the rules let the player (Civ2's, M2d),
    //  named as the Intelligence Report names its rows.
    OpenTalks: {
      civilization: string;
    };
    ReassignWorkers: {
      city: string;
    };
    RenameCity: {
      id: string;
      cityName: string;
    };
    // A name for one of the player's units, or `''` to take its name away (#2301).
    RenameUnit: {
      id: string;
      unitName: string;
    };
    Revolution: {
      id: string;
    };
    SellImprovement: {
      id: string;
      improvement: string;
      treasury: string;
    };
  }

  interface CheatDataMap {
    GrantAdvance: {
      advances: string[];
      player?: string;
    };
    CreateUnit: {
      player?: string;
      unitType: string;
      x: number;
      y: number;
    };
    GrantGold: {
      amount: number;
      player?: string;
    };
    ModifyUnit: {
      unitId: string;
      properties: {
        attack?: number;
        defence?: number;
        moves?: number;
        movement?: number;
        visibility?: number;
      };
    };
    RevealMap: null;
  }
}
