import { setScenarioGame } from './lib/scenarioGame';
import gameLacks, { listOrNone } from './lib/gameLacks';
import cityFounders from './lib/cityFounders';
import { holdUnbegun, watchForUnbegunGame } from './lib/unbegunGame';
import hearFirst from './lib/hearFirst';
import Client from '@civ-clone/core-client/Client';
import DataTransferClient from './DataTransferClient';
import { registerPeopleRules } from './lib/people';
import RemoteSeatTransport from './RemoteSeatTransport';
import { REMOTE_SEATS, RemoteInbound } from '@civ-clone/ui-protocol/lib/remote';
import {
  GameCopy,
  GameCopySent,
  changesBetween,
  claimedFingerprint,
  copyOf,
  fileOf,
} from '@civ-clone/ui-protocol/lib/gameCopy';
import { canPack, pack } from '@civ-clone/ui-protocol/lib/packed';
import {
  PLAYER_NAMES,
  PlayerNames,
  playerNames,
} from '@civ-clone/ui-protocol/lib/playerName';
import {
  Handover,
  LONGEST_HANDOVER_NAME,
  MOST_HANDOVERS,
  handovers,
  opensAs,
  rememberHandovers,
  sentNotice,
  playedFor,
  votes,
} from '@civ-clone/ui-protocol/lib/passedOn';
import Player from '@civ-clone/core-player/Player';
import { SaveGame } from '@civ-clone/core-save-game/SaveGame';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { SaveDetails } from '@civ-clone/ui-protocol/Transport';
import Transport from '@civ-clone/core-data-client/Transport';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import answer, { describeError } from './answer';
import civilizationsRuledOut, {
  mapToPlayFor,
} from './lib/civilizationsRuledOut';
import loadGame from './loadGame';
import { repairSave } from './saveRepair';
import {
  RawSave,
  SaveRepairId,
  SaveRepairRequest,
  isSaveRepairRequest,
  describeShapeProblem,
  needsAsking,
  repairsNeeded,
  saveShapeError,
} from '@civ-clone/ui-protocol/lib/saveRepairs';
import {
  SeatChanges,
  isSeatChanges,
  seatFromDescriptor,
  savedSeats,
} from '@civ-clone/ui-protocol/lib/savedSeats';
import Observer from './Observer';
import {
  Composition,
  PluginSet,
  Plugins,
  composition,
  drawnWith,
  isOffered,
  offeredSets,
  sameComposition,
} from './Plugins';
import { registerDiplomacyClasses } from './diplomacy';
import { registerBarbarianClasses } from './barbarians';
import BarbarianClient from '@civ-clone/simple-ai-client/BarbarianClient';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { DescribedClient, save } from '@civ-clone/core-save-game/save';
import Civilization from '@civ-clone/core-civilization/Civilization';
import { leaderScales } from './lib/leaderScales';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import requirementsData from './lib/requirements';
import { instance as gameChapterInstance } from './lib/gameChapter';
import { GameChapter } from '@civ-clone/ui-protocol/lib/campaign';
import { instance as gameIdInstance } from './lib/gameId';
import { instance as kitsInstance } from './lib/wearKits';
import {
  chosenCityStateType,
  cityStateTypeNames,
  cityStateTypes,
  drawCityState,
  markCityStates,
} from './lib/cityStates';
import { chooseType } from '@civ-clone/base-city-state-influence/types';
import { makeCityState } from '@civ-clone/base-city-state/cityStateOf';
import {
  applyRuleSets,
  checkSavedRuleSets,
  ruleSetsData,
} from './lib/ruleSets';
import civilopediaData, { entryInForce } from './lib/civilopedia';
import worldSizesData from './lib/worldSizes';
import { MapToPlay } from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import { instance as aiClientRegistryInstance } from '@civ-clone/core-ai-client/AIClientRegistry';
import {
  Seat,
  cleanSeat,
  seatsFromOptions,
} from '@civ-clone/ui-protocol/lib/seats';
import {
  SeatChoice,
  TakenCivilizations,
  applySeatChoice,
  applySeatPersonality,
  drawSeatChoice,
  resolveSeatChoice,
  resolveSeatPersonality,
} from './lib/seats';
import hasMet from './lib/hasMet';
import { playerProgress, turnProgress } from './lib/progress';
import registries from './Client/registries';
import Notification from '@civ-clone/ui-protocol/Notification';
import { MOST_KEPT } from './Client/Notifier';
import workerRules from './workerRules';
import City from '@civ-clone/core-city/City';
import { instance as rubbleInstance } from './lib/rubble';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { setGameUiPackages } from './lib/gameUiPackages';

export interface IGame {
  start(): void;
}

// A seat with its choices resolved and its AI client checked, ready to make a player and a client from.
// The most of what a player was told while away that a save keeps for them: the latest.
const MOST_NOTICES = MOST_KEPT;

type ResolvedSeat = {
  seat: Seat;
  choice: SeatChoice;
};

const chosenCivilizations = (seats: ResolvedSeat[]): (typeof Civilization)[] =>
  seats.flatMap(({ choice: { CivilizationType } }) =>
    CivilizationType === null ? [] : [CivilizationType as typeof Civilization]
  );

// A list of names the page or a file sent, or nothing where it sent none. Anything else is refused, not taken for
//  none: a game asked for with add-ons that can't be read isn't played without them.
const stringsOf = (value: unknown, what: string): string[] | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(
      `The ${what} asked for can't be read: ${JSON.stringify(value)}.`
    );
  }

  return value;
};

export class Game implements IGame {
  #automateLocalPlayer: boolean = false;
  #eventsBound: boolean = false;
  // A game is being played, started or loaded: its rule sets are fixed from then on (#158).
  #playing: boolean = false;
  #observer: Observer | null = null;
  #localPlayerClient: DataTransferClient | null = null;
  // The seat each client was made from (#608), for a save to record: who played it, and a person's name. Weak, so
  //  that the clients of a game before this one in the same worker aren't kept for it.
  #seats: WeakMap<Client, Seat> = new WeakMap();
  // The people whose civilizations have been destroyed while the game went on (#2347), by their players' ids.
  #destroyed: Set<string> = new Set();
  #transport: Transport<TransportDataMap>;
  // The players whose pages are somewhere else (#162), by the name the host's page gives each: who is connected, to
  //  be seated when a game starts, and then each one's own transport and the client that plays their seat.
  #remoteSeats: string[] = [];
  // What each of them typed as their name, and the host as theirs: for the seats nobody has named.
  #playerNames: PlayerNames = playerNames(null);
  #remotes: Map<
    string,
    { transport: RemoteSeatTransport; client: DataTransferClient }
  > = new Map();
  // Whether this game's remote players have been sent it yet: they are sent it as its first turn starts, not at their
  //  own first turn, which may be a long while after.
  #remotesGreeted: boolean = false;
  // The copy of the whole game last sent to the players somewhere else (#2128), for the next to be sent as what
  //  changed since, and the fingerprint of the copy each of them is taken to hold: those who aren't are sent it whole.
  #copy: GameCopy | null = null;
  #copyTurn: number = 0;
  #copiesHeld: Map<string, string> = new Map();
  // Those who have asked for the whole game again this round: once is enough, whatever their page says.
  #copiesAsked: Set<string> = new Set();
  // Those whose page has gone, who are sent nothing until it is back and says what it holds.
  #copiesGone: Set<string> = new Set();
  // Those of them the computer plays for until they are back, as the player here asked (#2128).
  #playedFor: Set<string> = new Set();
  // Who has agreed that the computer should play for somebody who isn't there (#2128), by the player ids of each: kept
  //  in the game's file, as the people of a game passed round by file can only say so one at a time.
  #votes: Map<string, Set<string>> = new Map();
  // Whom the computer plays for as the others agreed, by player id, until they are back: kept as what was agreed,
  //  and not worked out again from who said so, as who has a say changes with who is there.
  #agreed: Set<string> = new Set();
  // How it stood when the game was last offered to be passed on, to tell whether that has changed.
  #stood: { agreed: number; needed: number } = { agreed: 0, needed: 0 };
  // What is being sent of it, each after the one before: it is packed as it goes, which takes a moment.
  #copiesSending: Promise<void> = Promise.resolve();
  // The people in the game who are neither at this page nor connected to it (#2128), by their player's id, each with the
  //  client that minds their seat until the game is passed on to them, and holds what they are told until then.
  #away: Map<string, DataTransferClient> = new Map();
  // What a loaded file kept of what each player was told while they were away, by player id, until their client is made.
  #notices: Map<string, Notification[]> = new Map();
  // Each time the game has been passed on, or the computer given a person's seat (#2128), in order: kept in its saves,
  //  for a page to tell a file that is older than one it has seen, or that carried on differently.
  #handovers: Handover[] = [];
  // Whose turn the game is waiting at, who is away, by player id: whose the save that passes it on is to open.
  #passingTo: string | null = null;
  // Whether other people are in the game who play at pages of their own in turn (#2128), known before any client is made.
  #shared: boolean = false;

  // The rules this game can be played with, which the worker's entry hands in (#825), and what of them it is: a set
  //  (#668), with the add-ons ticked on top of it (#1817). Fixed by the first thing that needs them, as plugins can't be
  //  unloaded.
  #plugins: Plugins;
  #composition: Composition | null = null;

  // Whether this is a game on a server (#165): nobody plays at its own page, so everybody who isn't connected is away,
  //  and nobody is sent a copy of the whole game, which would show them what their seat may not see.
  #dedicated: boolean;

  // What is set up for every game in this worker, new or loaded, each in the order it has always been registered
  //  (#869): the engine's events the page hears of, then the page's messages and requests, the larger each to a
  //  handler of its own and the rest answered in groups.
  constructor(
    transport: Transport<TransportDataMap>,
    plugins: Plugins,
    { dedicated = false }: { dedicated?: boolean } = {}
  ) {
    this.#transport = transport;
    this.#plugins = plugins;
    this.#dedicated = dedicated;

    watchForUnbegunGame(engine);
    this.#spawnClients();
    this.#wearKitsAsPlayersJoin();
    this.#warnOfUnknownRuleSets();
    this.#reportTurns();
    this.#keepRubble();
    this.#leaveDestroyed();
    this.#offerEnded();

    transport.receive('save', (request): void => this.#saveReceived(request));
    transport.receive('load', (request): void => this.#loadReceived(request));

    this.#answerSetup();

    transport.receive('start', (): void => this.#startReceived());
    transport.receive('setOption', (option): void => this.#setOption(option));
    transport.receive('remote', (envelope): void =>
      this.#remoteReceived(envelope)
    );
    transport.receive('playFor', (asked): void => {
      if (this.#localPlayerClient !== null) {
        this.#vote(this.#localPlayerClient.player().id(), asked?.for);
      }
    });

    this.#answerCivilopedia();
    this.#answerOptions();
  }

  /**
   * What this game is played with: the set asked for (#668) and the add-ons ticked on it (#1817), or what is already
   *  loaded, or the default set with the add-ons it starts a new game with (#2298). The first fixes it. Plugins register their rules into the engine's
   *  registries as they are imported, and can't be taken out again, so one can't be swapped for another, nor an
   *  add-on put on or taken off: asked for, it is refused, not loaded on top. `also` is a save's own record of the
   *  plugins that came with those, which it goes on being played with; a new game's are worked out.
   */
  #choose(id?: unknown, addOns?: string[], also?: string[]): Composition {
    // Asked for nothing in particular: what is fixed already, or the default set with its core and default add-ons.
    if (id === undefined) {
      if (this.#composition !== null) {
        return this.#composition;
      }

      id = this.#plugins.default;
    }

    const set = this.#plugins.sets.find((candidate) => candidate.id === id);

    if (set === undefined) {
      throw new Error(
        `There are no ${JSON.stringify(
          id
        )} rules here: the rules here are ${offeredSets(this.#plugins)
          // Those New Game offers: one it doesn't (#2352) is asked for by what starts it, not picked from these.
          .filter(({ offered }) => offered !== false)
          .map(({ id }) => id)
          .join(', ')}.`
      );
    }

    // A set the page doesn't offer without its art isn't one a player without it is told of.
    const named = (set: PluginSet): string =>
      isOffered(set) ? set.id : 'other';

    if (this.#composition !== null && this.#composition.set !== set) {
      throw new Error(
        `The ${named(
          this.#composition.set
        )} rules are loaded here already, and the ${named(
          set
        )} rules can't be loaded on top of them: they need the page loaded again.`
      );
    }

    const chosen = composition(this.#plugins, set, addOns, also);

    if (
      this.#composition !== null &&
      !sameComposition(this.#composition, chosen)
    ) {
      const withAddOns = ({ addOns, also }: Composition): string =>
        addOns.length + also.length === 0
          ? 'no add-ons'
          : [...addOns, ...also].join(', ');

      throw new Error(
        `The ${named(set)} rules are loaded here already with ${withAddOns(
          this.#composition
        )}, and can't be played with ${withAddOns(
          chosen
        )} instead: they need the page loaded again.`
      );
    }

    this.#composition = chosen;
    setGameUiPackages(chosen.ui);
    // A scenario's ending is scored, and not rated (#2353).
    setScenarioGame(set.scenario !== null);

    return chosen;
  }

  /** Loads the plugins `#choose` fixes: resolves with what the game is played with once they are all in. */
  #load(id?: unknown, addOns?: unknown, also?: unknown): Promise<Composition> {
    return new Promise<Composition>((resolve) =>
      resolve(
        this.#choose(
          id,
          stringsOf(addOns, 'add-ons'),
          stringsOf(also, 'plugins')
        )
      )
    ).then((chosen: Composition) => chosen.load().then(() => chosen));
  }

  // A player brought into a running game (#168) is a computer player's: the engine asks for its client, as it never
  //  makes one itself. Bound here rather than in `bindEvents`, so a loaded game answers too.
  #spawnClients(): void {
    engine.on('player:spawned', (player: Player): void => {
      if (clientRegistryInstance.getBy('player', player).length > 0) {
        return;
      }

      // The host's default AI, whatever the seats chose (#604): a player brought in mid-game has no seat.
      clientRegistryInstance.register(
        this.#createClient(player, { kind: 'computer' })
      );
    });
  }

  // Each player in its away kit (#2298), so no two look alike: as the game starts and as each turn does, which a new
  //  game's players have all joined by, chosen civilizations and all, and as one joins mid-game, before anyone is sent
  //  it. A player keeps its kit for the game (`lib/wearKits.ts`), and a loaded game is given them again as it loads
  //  (`#loadReceived`). Bound before any observer, so a watched game's first view has them.
  #wearKitsAsPlayersJoin(): void {
    const wear = (): void => {
      kitsInstance.wear(
        playerRegistryInstance.entries(),
        defaultGame.attributes
      );
      // And the city states marked (#2299), as their kits are given: for the same pages, at the same moments.
      markCityStates(defaultGame);
    };

    engine.on('game:start', wear);
    engine.on('turn:start', wear);
    engine.on('player:spawned', wear);
    engine.on('player:respawned', wear);
  }

  // A loaded game chose a rule set this build has no such set for (#158): it is played without, and says which.
  #warnOfUnknownRuleSets(): void {
    engine.on(
      'save:rule-sets-unknown',
      (unknown: { id: string; value: boolean | string }[]): void =>
        console.warn(
          `The saved game chose rule sets that are not here, and is played without them: ${unknown
            .map(({ id, value }) => `${id} (${value})`)
            .join(', ')}.`
        )
    );
  }

  // The turn each city's destroyed, which the engine doesn't keep, for the rubble it leaves to break down from
  //  (`lib/rubble.ts`): for a new game and a loaded one alike. Bound before any client is, so a client sending the
  //  square on the same event sends it with its rubble.
  #keepRubble(): void {
    engine.on('city:destroyed', (city: City): void =>
      rubbleInstance.record(city, turnInstance.value())
    );
  }

  // What the page hears as the turns go round, for a new game and a loaded one alike.
  #reportTurns(): void {
    // A sign of life as each player's turn starts (#470), so that the page, waiting on a request while the AI players
    //  take their turns, doesn't take a long round for a game that has stopped. Bound here, so a loaded game sends it
    //  too.
    engine.on('player:turn-start', (): void =>
      this.#transport.send('alive', null)
    );

    // The turn and whose turn it is, for the line along the top of the page (#588). Bound here, with the sign of life,
    //  so a loaded game says so too, where `bindEvents` only runs for a new one.
    engine.on('turn:start', (turn: number): void => {
      this.#transport.send('notification', turnProgress(turn));
      this.#remotes.forEach(({ transport }) =>
        transport.send('notification', turnProgress(turn))
      );

      // And what the round changed, for the copy of the game each of them keeps (#2128): the whole game, the first
      //  time, which is the first turn's start, since they are greeted just before it.
      if (this.#remotesGreeted) {
        this.#sendCopies();
      }
    });

    engine.on('player:turn-start', (player: Player | null): void => {
      if (!player) {
        console.warn('Empty player object returned.');

        return;
      }

      // The game, for each player somewhere else, as soon as there is one to send (#162). Then whose turn it is, read
      //  as each of them.
      if (!this.#remotesGreeted) {
        this.#remotesGreeted = true;
        this.#remotes.forEach(({ client }) => client.greet());
      }

      this.#remotes.forEach(({ client, transport }) => {
        const notice = playerProgress(
          player,
          client.player(),
          (reader: Player, other: Player): boolean =>
            hasMet(reader, other, registries)
        );

        if (notice !== null) {
          transport.send('notification', notice);
        }
      });

      // The turn of somebody whose connection has gone waits for them (#2128), unless the computer plays for them: said to the
      //  others after whose turn it is, so that it is what they are left reading.
      this.#remotes.forEach(({ client }, id): void => {
        if (
          client.player() === player &&
          this.#copiesGone.has(id) &&
          !this.#playedFor.has(id)
        ) {
          this.#passOn(player);
        }
      });

      // Read as the local player, or as the observer's view, which may know everyone (#613).
      const notice = playerProgress(
        player,
        this.#localPlayerClient?.player() ?? this.#observer?.player() ?? null,
        (reader: Player, other: Player): boolean =>
          this.#observer?.view()?.hasMet(other) ??
          hasMet(reader, other, registries)
      );

      if (notice !== null) {
        this.#transport.send('notification', notice);
      }
    });
  }

  // The game written out as a save's file: the engine's own, and what the game doesn't keep itself.
  #file(name: string, passOn: boolean = false, endedFor?: string) {
    const file: SaveGame & {
      pluginSet?: string;
      addOns?: string[];
      also?: string[];
      rubble?: ReturnType<typeof rubbleInstance.toJSON>;
      notices?: { [playerId: string]: Notification[] };
      handovers?: Handover[];
      votes?: { [playerId: string]: string[] };
      playedFor?: string[];
      opensAs?: string;
      kits?: ReturnType<typeof kitsInstance.toJSON>;
      game?: string;
      campaign?: GameChapter;
    } = save(defaultGame, {
      name,
      describeClient: (client: unknown): DescribedClient =>
        this.#describeClient(client as Client),
    });

    // Which set of plugins the game is played with (#668), for a load to load: the file's own manifest says which
    //  packages, but not which set they were, and a save without it is taken as made before there were sets.
    if (this.#composition !== null) {
      file.pluginSet = this.#composition.set.id;

      // And the add-ons ticked on it, with the plugins that came with them (#1817): a load plays it with exactly
      //  those. Left out of a game with none, whose file is as it always was.
      if (this.#composition.addOns.length > 0) {
        file.addOns = [...this.#composition.addOns];
      }

      if (this.#composition.also.length > 0) {
        file.also = [...this.#composition.also];
      }
    }

    // The turn each city destroyed went, for its rubble (`lib/rubble.ts`), which the game itself doesn't keep.
    file.rubble = rubbleInstance.toJSON(turnInstance.value());

    // Each player's away kit (`lib/wearKits.ts`), which the game doesn't keep either, so each wears the same one
    //  after a load.
    file.kits = kitsInstance.toJSON();

    // Which game it is, the same in every save of it (`lib/gameId.ts`).
    file.game = gameIdInstance.value();

    // And which chapter of a campaign, where it's one (`lib/gameChapter.ts`): left out of any other game's.
    const chapter = gameChapterInstance.value();

    if (chapter !== null) {
      file.campaign = chapter;
    }

    // Whose the file is to open, in a game with more than one person in it: the next player's, where it is being
    //  passed on to them, and otherwise the player's at this page, whoever's turn it is saved at.
    const opener =
      endedFor ??
      (passOn ? this.#passingTo : null) ??
      this.#localPlayerClient?.player().id() ??
      null;

    if (this.#shared && opener !== null) {
      file.opensAs = opener;
    }

    // What each player who is away has been told since they last played (#2128), for their own page to tell them.
    // And each time it has been passed on, which a game played by one person never has been.
    if (this.#handovers.length > 0) {
      file.handovers = this.#handovers;
    }

    // And who has agreed that the computer should play for whom, of those it hasn't brought back.
    if (this.#votes.size > 0) {
      file.votes = Object.fromEntries(
        [...this.#votes].map(([absent, voters]) => [absent, [...voters]])
      );
    }

    if (this.#agreed.size > 0) {
      file.playedFor = [...this.#agreed];
    }

    // What each player who isn't there has been told meanwhile: those away, and those whose page has gone, who may
    //  be sent this file, or be seated again from it.
    const notices = Object.fromEntries(
      [
        ...[...this.#away],
        ...[...this.#remotes]
          .filter(([id]) => this.#copiesGone.has(id))
          .map(([, { client }]): [string, DataTransferClient] => [
            client.player().id(),
            client,
          ]),
      ]
        .map(([playerId, client]): [string, Notification[]] => [
          playerId,
          client.notices().slice(-MOST_NOTICES),
        ])
        .filter(([, held]) => held.length > 0)
    );

    if (Object.keys(notices).length > 0) {
      file.notices = notices;
    }

    return file;
  }

  // The page's `save`: the game written out and sent back, as a download's or an autosave's.
  #saveReceived({
    name,
    autosave,
    handOver = false,
    passOn = false,
    endedFor: askedFor,
    details,
  }: {
    name: string;
    autosave?: 'start' | 'autosave';
    handOver?: boolean;
    passOn?: boolean;
    endedFor?: string;
    details?: SaveDetails;
  }): void {
    // A file that opens as somebody else is only made of a game that has ended, for one of those who are away from
    //  it (#2347): asked for at any other time, or for anybody else, none is made (below).
    const endedFor =
      passOn &&
      askedFor !== undefined &&
      this.#endedAway().some((player) => player.id() === askedFor)
        ? askedFor
        : undefined;

    // Asked for at any other time, or for anybody else, no file is made: not one that says it is theirs, and not
    //  one taken for the turn's being passed on.
    if (askedFor !== undefined && endedFor === undefined) {
      return;
    }

    // What it's of says which game it is too, for the page to tell without reading the file (#1180).
    const kept: SaveDetails | undefined =
      details === undefined
        ? undefined
        : { ...details, game: gameIdInstance.value() };

    let data: string;

    try {
      data = JSON.stringify(this.#file(name, passOn, endedFor));
    } catch (error) {
      // Reported rather than thrown: the worker would otherwise die silently
      // mid-game, and a save that cannot be written is not a reason to lose
      // the game it was taken from. Said by the page as one it can't write
      // is, not as a passing notification that is easily missed (#581). An
      // autosave nobody asked for is only mentioned: the turn goes on (#653).
      if (autosave !== undefined) {
        this.#transport.send('notification', {
          key: 'SavedGame.autosave-failed',
          data: { error: describeError(error) },
        });

        return;
      }

      // A hand-over's says so (#1144): the game goes on, and the new art waits for the next load.
      this.#transport.send('saveFailed', {
        message: describeError(error),
        ...(handOver ? { handOver: true } : {}),
        // For the page to offer it again: the game waits on it.
        ...(passOn ? { passOn: true } : {}),
      });

      return;
    }

    // For the page that replaces this one (#1118), not a save of the player's.
    if (handOver && autosave === undefined) {
      this.#transport.send('handOverGame', { data });

      return;
    }

    if (autosave === undefined) {
      this.#transport.send('saveGame', {
        name,
        data,
        details: kept,
        ...(passOn ? { passOn: true } : {}),
        ...(endedFor === undefined ? {} : { endedFor }),
      });

      return;
    }

    // Compressed here rather than on the page (#653): late in a game the JSON is 15–30MB, and a Blob crosses to the
    //  page without a copy. Plain where the browser can't compress, as a download is. Read from `globalThis`: the
    //  TypeScript this builds with has no type for it yet.
    const Compression = (
      globalThis as {
        CompressionStream?: new (format: 'gzip') => TransformStream<
          Uint8Array,
          Uint8Array
        >;
      }
    ).CompressionStream;

    (Compression === undefined
      ? Promise.resolve(new Blob([data], { type: 'application/json' }))
      : new Response(
          new Blob([data]).stream().pipeThrough(new Compression('gzip'))
        ).blob()
    )
      .then((blob: Blob): void =>
        this.#transport.send('autosaveGame', {
          name,
          kind: autosave,
          data: blob,
          details: kept,
        })
      )
      .catch((error: Error): void =>
        this.#transport.send('notification', {
          key: 'SavedGame.autosave-failed',
          data: { error: describeError(error) },
        })
      );
  }

  // The page's `load`: a save's file, checked before it is put back.
  #loadReceived({
    data,
    seats,
    repair,
  }: {
    data: string;
    seats?: SeatChanges;
    repair?: SaveRepairRequest;
  }): void {
    this.#transport.send('notification', 'loading saved game...');

    let file: SaveGame;

    try {
      file = JSON.parse(data) as SaveGame;

      // The seats reassigned before loading (#608), by player id: a wrong shape is refused as a wrong file is.
      if (seats !== undefined && !isSeatChanges(seats)) {
        throw new TypeError(
          "The seats to load with must be { [playerId]: { kind: 'human' | 'computer', … } }."
        );
      }

      if (repair !== undefined && !isSaveRepairRequest(repair)) {
        throw new TypeError('A save to fix must be named: { name: string }.');
      }
    } catch (error) {
      // As any other failed load (#470).
      this.#transport.send('loadFailed', {
        message: describeError(error),
      });

      return;
    }

    // As typed on the page: its names never hold a yield's mark (#1995).
    this.load(
      file,
      Object.fromEntries(
        Object.entries(seats ?? {}).map(([playerId, seat]) => [
          playerId,
          cleanSeat(seat),
        ])
      ),
      repair
    );
  }

  // What the game setup asks of the rules before a game starts: which set of plugins, the levels, the civilizations, the
  //  rule sets and the AI clients.
  #answerSetup(): void {
    // The sets a new game can be played with (#668), for the art packs the page says it has, each with the one of its
    //  own it's drawn with there, and the one fixed already, if any: answered without loading anything, so asking fixes
    //  nothing. A page that is reloaded to load a save may ask, for the art the save's set names (#1114), and the save's
    //  set is still free to load.
    answer(this.#transport, 'pluginSets', (tilesets: unknown) => {
      const have = Array.isArray(tilesets)
        ? tilesets.filter((id): id is string => typeof id === 'string')
        : [];

      return {
        sets: offeredSets(this.#plugins, have).map((set) => ({
          id: set.id,
          tileset: drawnWith(set, have),
          tilesets: set.tilesets.filter((id) => have.includes(id)),
          // The map its games start on, where it has one of its own.
          ...(set.map === null ? {} : { map: set.map }),
          // Offered only beside it: a set whose original isn't offered is a game of its own.
          original: offeredSets(this.#plugins, have).some(
            ({ id }) => id === set.original
          )
            ? set.original
            : null,
          coreAddOns: [...set.coreAddOns],
          defaultAddOns: [...set.defaultAddOns],
          // One New Game doesn't list (#2352) says so: it is here for what starts it, and for a save of it.
          ...(set.offered === false ? { offered: false } : {}),
          // A scenario (#2353) says what the page starts it with: its seats, and the grid its map is on.
          ...(set.scenario === null ? {} : { scenario: set.scenario }),
        })),
        default: this.#plugins.default,
        chosen: this.#composition?.set.id ?? null,
        // The add-ons a game can be played with on top of a set offered here (#1817), and those fixed with the set.
        addOns: (this.#plugins.addOns ?? [])
          .map(({ id, sets, conflictsWith }) => ({
            id,
            sets: sets.filter((set) =>
              offeredSets(this.#plugins, have).some(({ id }) => id === set)
            ),
            conflictsWith: [...conflictsWith],
          }))
          .filter(({ sets }) => sets.length > 0),
        chosenAddOns: [...(this.#composition?.addOns ?? [])],
        // And the plugins that came with those: a save is played here only if it records all three the same.
        chosenAlso: [...(this.#composition?.also ?? [])],
      };
    });

    // The set a new game is played with, loaded: everything the setup asks for next comes from it. Refused once
    //  another set is fixed, as `#choose` refuses it: the page plays that set in a worker of its own.
    //  With add-ons (#1817), the page asks for the set and them together, as `{ id, addOns }`.
    answer(this.#transport, 'choosePluginSet', (choice: unknown) => {
      if (choice === null || typeof choice !== 'object') {
        return this.#load(choice).then(({ set }) => set.id);
      }

      const { id, addOns } = choice as { id?: unknown; addOns?: unknown };

      // With add-ons, the set is named: one left out isn't taken for whatever is here already, which would answer
      //  as if the add-ons had been chosen too.
      if (typeof id !== 'string') {
        throw new Error(
          `There are no ${JSON.stringify(id ?? choice)} rules here.`
        );
      }

      return this.#load(id, addOns).then(({ set }) => set.id);
    });

    // The levels come from the rules rather than a list here, so a ruleset with other levels needs no change to the menu
    //  (#173). The plugins are imported for it, as a load does, before the game has started. A failure is answered as
    //  the request's (`answer`), so the menu hears of it rather than waiting for good (#470).
    answer(this.#transport, 'difficulties', () =>
      this.#load().then(() =>
        defaultGame.availableDifficulties.sorted().map((Level) => ({
          name: typeNameOf(Level),
          level: Level.level(),
        }))
      )
    );

    // The world sizes the rules offer (#1175), and what a size typed in may be: none from rules that leave them to the
    //  page. Answered as `difficulties` is, with the plugins imported first.
    answer(this.#transport, 'worldSizes', () =>
      this.#load().then(() => worldSizesData())
    );

    // What the game setup (#604) offers: the civilizations and leaders still to be chosen, and the AI clients a computer
    //  seat can be given. Answered as `difficulties` is, with the plugins imported first.
    answer(this.#transport, 'civilizations', () =>
      this.#load().then(() =>
        this.#civilizationTypes().map(
          ({ CivilizationType, cityStateOnly }) => ({
            name: typeNameOf(CivilizationType),
            leaders: defaultGame.leaders
              .getByCivilization(CivilizationType)
              .map((LeaderType) => typeNameOf(LeaderType)),
            colours:
              defaultGame.attributes
                .getByCivilization(CivilizationType as typeof Civilization)
                .find((attribute) => attribute.name() === 'colors')
                ?.value() ?? [],
            ...(cityStateOnly ? { cityStateOnly } : {}),
          })
        )
      )
    );

    // The types a city state's seat chooses from. Answered as `civilizations` is.
    answer(this.#transport, 'cityStateTypes', () =>
      this.#load().then(() => cityStateTypeNames(defaultGame))
    );

    // The scales a computer seat can be given a place on, and where a seat would stand on those left alone
    //  (civ-clone/web-renderer#2361). Answered as `civilizations` is.
    answer(this.#transport, 'leaderScales', (query) =>
      this.#load().then(() => leaderScales(defaultGame, query ?? null))
    );

    // For each seat of a game being set up, the civilizations the rules keep off its map beside the other seats'
    //  (#2298), for the setup to grey out. Answered as `civilizations` is.
    answer(this.#transport, 'civilizationsRuledOut', (query) =>
      this.#load().then(() =>
        civilizationsRuledOut(
          query,
          {
            entries: () =>
              this.#civilizationTypes().map(
                ({ CivilizationType }) => CivilizationType
              ),
          },
          defaultGame.rules
        )
      )
    );

    // The rule sets a new game can switch (#158), from the rules as the levels are, and with the page's choices and
    //  its one change made: what switching a set does to what is beneath it is the rules' to say.
    answer(this.#transport, 'ruleSets', (query) =>
      this.#load().then(() => ruleSetsData(query, this.#playing))
    );

    answer(this.#transport, 'aiClients', () =>
      this.#load().then(() =>
        this.#availableAIClients().map((AIClientType) =>
          typeNameOf(AIClientType)
        )
      )
    );
  }

  // The page's `start`: a new game, once the plugins are in.
  #startReceived(): void {
    // Once: a start refused for its seats (#604) can be tried again on the same game.
    if (!this.#eventsBound) {
      this.#eventsBound = true;
      this.bindEvents();
    }

    // The plugins are in first: the seats name civilizations, leaders and AI clients that they register, so rules
    //  handed in to load lazily are in before the seats are checked against them (#825), as civ.one's sets are (#668).
    this.#load()
      .then(() => this.start())
      .catch((error: unknown): void => {
        console.error(error);

        this.#transport.send('workerError', {
          message: describeError(error),
        });
      });
  }

  // The page's `setOption`: one engine option, or the local player's automation.
  #setOption({ name, value }: { name: string; value: any }): void {
    // Who is connected from somewhere else (#162), for the next game to seat: not one of the engine's options.
    if (name === REMOTE_SEATS) {
      this.#remoteSeats = Array.isArray(value)
        ? value.filter((id): id is string => typeof id === 'string')
        : [];

      return;
    }

    // What they are each called, and the host: neither is the engine's.
    if (name === PLAYER_NAMES) {
      this.#playerNames = playerNames(value);

      return;
    }

    if (name === 'automateLocalPlayer') {
      this.#automateLocalPlayer = !!value;
      this.#localPlayerClient?.setAutomationEnabled(this.#automateLocalPlayer);

      this.#transport.send(
        'notification',
        `local player automation ${
          this.#automateLocalPlayer ? 'enabled' : 'disabled'
        }`
      );

      return;
    }

    this.#transport.send('notification', `setting ${name} to ${value}`);
    engine.setOption(name, value);
  }

  // What the civilopedia asks for: of the page at the keyboard, and of the page of a player somewhere else (#162),
  //  for whom an entry's effects are as they stand for that player.
  #answerCivilopedia(
    transport: Pick<
      Transport<TransportDataMap>,
      'receive' | 'reply' | 'send'
    > = this.#transport,
    asking: () => Player | null = () =>
      this.#localPlayerClient?.player() ?? null
  ): void {
    // What the ruleset's things need, make obsolete and are replaced by, for the civilopedia (#37, #183).
    answer(transport, 'getRequirements', () => requirementsData());

    // What the game has none of (#2353), for the page to leave out what is only about it.
    answer(transport, 'gameLacks', () => listOrNone(() => gameLacks()));

    // And which of its units found cities, for the help to name.
    answer(transport, 'cityFounders', () => listOrNone(() => cityFounders()));

    // Every entry the civilopedia shows, with the requirement entries about it and a unit's numbers (#183).
    answer(transport, 'getCivilopedia', () => civilopediaData());

    // An entry's effects, and what it leads to, as they stand for the player asking (#1310): none for an observer or before a game.
    answer(transport, 'getCivilopediaInForce', (key: string) => {
      const player = asking();

      return player === null ? null : entryInForce(key, player);
    });
  }

  // The engine's options, read and set by the page.
  #answerOptions(): void {
    answer(this.#transport, 'getOptions', (values: string[]) =>
      values.reduce((options, optionName) => {
        options[optionName] = engine.option(optionName);

        return options;
      }, {} as { [key: string]: any })
    );

    answer(this.#transport, 'setOptions', (values: { [key: string]: any }) => {
      Object.entries(values).forEach(([option, value]) => {
        if (option === 'automateLocalPlayer') {
          this.#automateLocalPlayer = !!value;
          this.#localPlayerClient?.setAutomationEnabled(
            this.#automateLocalPlayer
          );

          return;
        }

        engine.setOption(option, value);
      });

      return null;
    });
  }

  // What a new game says as it starts up, which a loaded one, never `start`ed, has nothing of. The turn and whose turn
  //  it is are bound in the constructor, for both (#588).
  private bindEvents(): void {
    this.#transport.send('notification', `binding events`);

    engine.on('engine:initialise', (): void =>
      this.#transport.send('notification', `initialising...`)
    );

    engine.on('engine:plugins:load:success', (packageName: string): void =>
      this.#transport.send('notification', `loaded plugin: ${packageName}`)
    );

    engine.on('engine:plugins-loaded', (): void =>
      this.#transport.send('notification', `plugins loaded`)
    );

    engine.on('engine:start', (): void =>
      this.#transport.send('notification', `starting...`)
    );

    engine.on('world:generate-start-tiles', (): void =>
      this.#transport.send('notification', `generating start tiles...`)
    );

    engine.on('world:built', (): void =>
      this.#transport.send('notification', `world built`)
    );

    engine.on('game:start', (): void =>
      this.#transport.send('notification', `game start`)
    );
  }

  // The AI clients a computer seat can be given (#604): the host's own default first, then the rest registered with
  //  core-ai-client, leaving out the barbarians' and any base another one extends (core-strategy-ai-client registers
  //  `StrategyAIClient`). What the `aiClients` request lists, and all `#aiClientType` accepts.
  #availableAIClients(): (new (player: Player) => Client)[] {
    const registered = aiClientRegistryInstance.entries();

    return [
      SimpleAIClient,
      ...registered.filter(
        (AIClientType) =>
          AIClientType !== SimpleAIClient &&
          AIClientType !== BarbarianClient &&
          !registered.some(
            (Other) =>
              Other !== AIClientType && Other.prototype instanceof AIClientType
          )
      ),
    ] as unknown as (new (player: Player) => Client)[];
  }

  // A watched game stops at its ending, as a played one does, for the page to see it (#606): with every client a
  //  computer's the game would otherwise call its scoring complete and run on. A played game carries on as before.
  //  The rule is the rule set's own, which it names.
  #stopAtEnding(observed: boolean): void {
    const rule = defaultGame.rules.getById(workerRules().carryOnUnattendedRule);

    if (observed) {
      rule?.disable();
    } else {
      rule?.enable();
    }
  }

  // The AI client a computer seat asked for, by class name; the host's own default when it asked for none.
  #aiClientType(name?: string): new (player: Player) => Client {
    if (name === undefined) {
      return SimpleAIClient;
    }

    const AIClientType = this.#availableAIClients().find(
      (Available) => typeNameOf(Available) === name
    );

    if (!AIClientType) {
      throw new TypeError(`There is no AI client called '${name}'.`);
    }

    return AIClientType;
  }

  // The civilizations a seat can have, in registration order, then those only a city state's can (#2299).
  #civilizationTypes(): {
    CivilizationType: typeof Civilization;
    cityStateOnly: boolean;
  }[] {
    return [
      ...(defaultGame.civilizations.entries() as (typeof Civilization)[]).map(
        (CivilizationType) => ({ CivilizationType, cityStateOnly: false })
      ),
      ...cityStateTypes(defaultGame).map((CivilizationType) => ({
        CivilizationType,
        cityStateOnly: true,
      })),
    ];
  }

  // How many city states the game asks for beside its `players` (#2299), which rules without any have none of.
  #cityStateCount(): number {
    const count = Number(engine.option('cityStates', 0));

    return cityStateTypes(defaultGame).length > 0 &&
      Number.isInteger(count) &&
      count > 0
      ? count
      : 0;
  }

  // The map the game asks for, as the rules are asked who can play on it before it's built.
  #mapAskedFor(): MapToPlay {
    const earth = engine.option('earth', false);

    return {
      ...mapToPlayFor({
        topologyId: String(engine.option('topologyId', 'square')),
        earth: Boolean(earth),
        width: Number(engine.option('width')),
        height: Number(engine.option('height')),
      }),
      // An Earth asked for by name, which a rule set may have several of.
      ...(typeof earth === 'string' ? { generatorId: earth } : {}),
    };
  }

  // What the person here left to chance as they set the game up seat by seat is drawn, once every other seat's choice is
  //  known, so they aren't asked for it as it starts (#2350). Not for a game that sets up no seats (`players`), which has
  //  asked them nothing; nor for someone playing from their own page (#162), who has chosen nothing themself and is
  //  asked there.
  #drawPeople(seats: ResolvedSeat[]): ResolvedSeat[] {
    if ((engine.option('seats') ?? null) === null) {
      return seats;
    }

    // What each draw leaves for the next: somebody who is away (#2128) is drawn for too, as they aren't here to ask.
    const chosen = chosenCivilizations(seats);

    return seats.map(({ seat, choice }): ResolvedSeat => {
      if (seat.kind !== 'human' || seat.remote !== undefined) {
        return { seat, choice };
      }

      const drawn = drawSeatChoice(
        choice,
        chosen,
        this.#mapAskedFor(),
        defaultGame,
        defaultGame.rng
      );

      if (choice.CivilizationType === null && drawn.CivilizationType !== null) {
        chosen.push(drawn.CivilizationType as typeof Civilization);
      }

      return { seat, choice: drawn };
    });
  }

  // A city state's seat left to chance is drawn one before the world's built (#2299), beside the civilizations every
  //  other seat has chosen: the rules seat the rest beside it, so it leaves them room. One the map has no room for (an
  //  Earth, where each starts in its own place) isn't played. Nothing's drawn for a game without one.
  #drawCityStates(seats: ResolvedSeat[]): ResolvedSeat[] {
    const map = this.#mapAskedFor(),
      chosen = chosenCivilizations(seats),
      // The players who are yet to choose, or be given, a civilization.
      waiting = seats.filter(
        ({ seat, choice }) =>
          !seat.cityState && choice.CivilizationType === null
      ).length;

    return seats.flatMap(({ seat, choice }): ResolvedSeat[] => {
      if (!seat.cityState || choice.CivilizationType !== null) {
        return [{ seat, choice }];
      }

      const CivilizationType = drawCityState(
        defaultGame,
        chosen,
        map,
        defaultGame.rng,
        waiting
      );

      if (CivilizationType === null) {
        return [];
      }

      chosen.push(CivilizationType);

      return [{ seat, choice: { CivilizationType, LeaderType: null } }];
    });
  }

  // Every seat resolved before any player exists (#604): a seat that can't be filled stops the game before it starts,
  //  and says why, rather than leaving a partly set up game running (#470).
  #resolveSeats(): ResolvedSeat[] {
    const seats = this.#withRemoteSeats(
        seatsFromOptions(
          engine.option('seats'),
          engine.option('players'),
          this.#cityStateCount()
        )
      ),
      taken: TakenCivilizations = new Set();

    // One person plays at this page (#161): the first seat that is a person's and nobody's somewhere else. Any other is
    //  somebody who is away (#2128), and the game is passed on to them when their turn comes.
    //  On a server (#165) nobody does.
    const here = this.#dedicated
      ? undefined
      : seats.find(
          (seat: Seat): boolean =>
            seat.kind === 'human' && seat.remote === undefined
        );

    const resolved = seats
      .map(
        (seat: Seat): Seat =>
          seat.kind === 'human' && seat.remote === undefined && seat !== here
            ? { ...seat, away: true }
            : seat
      )
      .map((seat: Seat): ResolvedSeat => {
        if (seat.kind === 'computer') {
          // Checked now, so that a wrong name is refused before anything starts; `#createClient` looks it up again.
          this.#aiClientType(seat.ai);
        }

        // The same, for `engine:start`.
        chosenCityStateType(defaultGame, seat);
        resolveSeatPersonality(seat);

        return { seat, choice: resolveSeatChoice(seat, defaultGame, taken) };
      });

    if (!seats.some(({ cityState }) => cityState)) {
      return this.#drawPeople(resolved);
    }

    // Each player needs a civilization, whatever the city states have chosen (#2299).
    if (
      (defaultGame.civilizations.entries() as (typeof Civilization)[]).filter(
        (CivilizationType) =>
          !resolved.some(
            ({ choice }) => choice.CivilizationType === CivilizationType
          )
      ).length <
      resolved.filter(
        ({ seat, choice }) =>
          !seat.cityState && choice.CivilizationType === null
      ).length
    ) {
      throw new TypeError(
        'The city states have chosen civilizations the players need.'
      );
    }

    return this.#drawCityStates(this.#drawPeople(resolved));
  }

  // Each player connected from somewhere else (#162) takes a computer's seat, in order, as that seat was set up:
  //  its civilization and leader stay as chosen. With more of them than computers, the rest watch nothing and play
  //  nothing. A seat list that already names remote seats is left as it is.
  #withRemoteSeats(seats: Seat[]): Seat[] {
    if (seats.some((seat) => seat.remote !== undefined)) {
      return seats;
    }

    const waiting = [...this.#remoteSeats];

    return seats.map((seat: Seat): Seat => {
      if (seat.kind !== 'computer' || seat.cityState || waiting.length === 0) {
        return seat;
      }

      // A person's seat has no AI client, nor a personality of its own (#2361): that is a computer's.
      const { ai, personality, ...rest } = seat;

      return { ...rest, kind: 'human', remote: waiting.shift() };
    });
  }

  // What the host's page passes on from a player somewhere else (#162), or says of them.
  #remoteReceived(envelope: RemoteInbound): void {
    const remote = this.#remotes.get(envelope?.seat);

    if (remote === undefined) {
      return;
    }

    if ('message' in envelope) {
      remote.transport.deliver(envelope.message);

      return;
    }

    // Gone (#2128): nobody plays their seat, and a turn of theirs waits for them. The host is offered the game to pass
    //  on to them as a file, and may be able to have the computer play for them meanwhile.
    if ('gone' in envelope) {
      const [current] = defaultGame.currentPlayers.entries();

      this.#copiesGone.add(envelope.seat);
      this.#copiesHeld.delete(envelope.seat);

      if (this.#playedFor.has(envelope.seat)) {
        return;
      }

      // Before there is a game, nothing can be passed on, and what they are asked as it starts keeps everybody
      //  waiting: the computer plays for them until they are back, as it always has.
      if (!this.#remotesGreeted) {
        this.#playedFor.add(envelope.seat);
        remote.client.leave();

        return;
      }

      remote.client.wait(this.#turnOf(remote.client));

      // Nothing is passed on to somebody whose civilization is destroyed (#2347), a last turn of theirs playing out.
      if (current === remote.client.player() && !remote.client.destroyed()) {
        this.#passOn(current);
      } else {
        this.#recount();
      }

      return;
    }

    // Here, or here again on a page that knows nothing of the game: the game as it stands, and theirs to play again.
    //  Before the first turn there is no game to send yet, and they are still theirs to play when it comes.
    if ('here' in envelope) {
      remote.client.arrive(this.#remotesGreeted);
      this.#playedFor.delete(envelope.seat);
      this.#votes.delete(remote.client.player().id());
      this.#agreed.delete(remote.client.player().id());
      // Before anything is counted: they are there again, with a say on whoever else the game waits for.
      this.#copiesGone.delete(envelope.seat);

      // The game was waiting for them: it goes on, and there is nothing to pass on.
      if (this.#passingTo === remote.client.player().id()) {
        this.#passOnOver();
      } else {
        this.#recount(envelope.seat);
      }

      // And the game for their copy, unless the one they say they have is the one they would be sent. What they say
      //  only ever decides that.
      if (this.#remotesGreeted) {
        const held = claimedFingerprint(envelope.copy);

        if (held === undefined || held !== this.#copy?.fingerprint) {
          this.#copiesHeld.delete(envelope.seat);
          this.#sendCopies(false);
        } else {
          this.#copiesHeld.set(envelope.seat, held);
          // Said, as their page has just been sent the game again and can't otherwise tell that its copy is of it.
          remote.transport.send('copy', {
            game: gameIdInstance.value(),
            turn: this.#copyTurn,
            opensAs: remote.client.player().id(),
            held,
          });
        }
      }
    }
  }

  // The whole game, for the copy each player somewhere else keeps of it (#2128): as what changed since the copy they
  //  hold, or whole where they hold none, or another. Made anew as a round starts (`fresh`), and otherwise as it last
  //  was, for whoever has just come.
  //
  // Everybody is sent the same: the game as a save has it, which is all of it. What their page draws is still only
  //  what their seat may see.
  #sendCopies(fresh: boolean = true): void {
    // On a server (#165) nobody is: what a player may not see stays there.
    if (this.#dedicated) {
      return;
    }

    if (fresh) {
      this.#copiesAsked.clear();
    }

    // With nobody to send it to, nothing is made: whoever comes back is sent the game whole.
    if (
      !canPack() ||
      ![...this.#remotes.keys()].some((id) => !this.#copiesGone.has(id))
    ) {
      if (fresh) {
        this.#copy = null;
        this.#copiesHeld.clear();
      }

      return;
    }

    const before = this.#copy;

    if (fresh || before === null) {
      try {
        this.#copy = copyOf(this.#file(''), before);
        this.#copyTurn = turnInstance.value();
      } catch (error) {
        // A game that can't be written out is still played: nobody's copy is brought up to date, and each is sent
        //  the whole game when it next can be.
        console.warn(error);
        this.#copy = null;
        this.#copiesHeld.clear();

        return;
      }
    }

    const copy = this.#copy!,
      changed = before !== null && before !== copy,
      // The turn it was made in, which a later send of it is still of.
      turn = this.#copyTurn,
      game = gameIdInstance.value(),
      // Whose copy is the one before, and so is sent what changed; and who is sent it whole.
      current: string[] = [],
      behind: string[] = [];

    this.#remotes.forEach((remote, id): void => {
      const held = this.#copiesHeld.get(id);

      if (this.#copiesGone.has(id) || held === copy.fingerprint) {
        return;
      }

      (changed && held === before.fingerprint ? current : behind).push(id);
      this.#copiesHeld.set(id, copy.fingerprint);
    });

    if (current.length === 0 && behind.length === 0) {
      return;
    }

    // Whose seats they are now: by the time it is packed another game may be here, with the same people in it.
    const seats = new Map(
        [...current, ...behind].map((id) => {
          const { transport, client } = this.#remotes.get(id)!;

          return [id, { transport, opensAs: client.player().id() }];
        })
      ),
      send = (ids: string[], sent: (id: string) => GameCopySent): void =>
        ids.forEach((id): void => {
          const seat = seats.get(id)!;

          // To the seat it was made for, if that is still the seat: one a load has replaced is sent its own game.
          if (this.#remotes.get(id)?.transport === seat.transport) {
            seat.transport.send('copy', sent(id));
          }
        }),
      opensAs = (id: string): string => seats.get(id)!.opensAs,
      // Read now, and packed in turn: the game goes on meanwhile.
      changes =
        current.length > 0
          ? JSON.stringify(changesBetween(before!, copy))
          : null,
      whole = behind.length > 0 ? fileOf(copy) : null;

    this.#copiesSending = this.#copiesSending
      .then(async (): Promise<void> => {
        if (changes !== null) {
          const packed = await pack(changes);

          send(current, (id) => ({
            game,
            turn,
            opensAs: opensAs(id),
            changes: packed,
          }));
        }

        if (whole !== null) {
          const packed = await pack(whole);

          send(behind, (id) => ({
            game,
            turn,
            opensAs: opensAs(id),
            whole: packed,
            fingerprint: copy.fingerprint,
          }));
        }
      })
      .catch((error: unknown): void => {
        // Not sent: taken to hold nothing, and sent the whole game when next it can be.
        console.warn(error);
        [...current, ...behind].forEach((id) => {
          if (this.#remotes.get(id)?.transport === seats.get(id)!.transport) {
            this.#copiesHeld.delete(id);
          }
        });
      });
  }

  // Everybody who plays the game, by player id: here, somewhere else, or away.
  #people(): string[] {
    return [
      ...(this.#localPlayerClient === null
        ? []
        : [this.#localPlayerClient.player().id()]),
      ...[...this.#remotes.values()].map(({ client }) => client.player().id()),
      ...this.#away.keys(),
      // Not one whose civilization is destroyed (#2347): the game goes on without them, and nothing in it is theirs
      //  to say.
    ].filter((id) => !this.#destroyed.has(id));
  }

  // Whether the game has ended, and isn't being played on after its ending: a game kept playing (which only one played
  //  alone can be) keeps its result for good, and is a game like any other if it is shared afterwards.
  #ended(): boolean {
    const result = registries.gameResults.get();

    return result !== null && !result.scoringComplete();
  }

  // Who is away from a game that has ended, and still in it (#2347): each sees its ending only from a file that opens
  //  as them. Nobody while the game goes on. Not somebody whose civilization was destroyed, who has no seat left
  //  for a file to open.
  #endedAway(): Player[] {
    if (!this.#ended()) {
      return [];
    }

    const players = playerRegistryInstance.entries();

    return [...this.#away.keys()]
      .filter((id) => !this.#destroyed.has(id))
      .map((id) => players.find((player) => player.id() === id))
      .filter((player): player is Player => player !== undefined);
  }

  // The game has ended with people away from it (#2347): the page is told who, before it is told the ending, to
  //  offer each of them a file of it. Only the page of somebody playing: a game being watched isn't theirs to send.
  #offerEnded(): void {
    const offer = (): void => {
      const reader = this.#localPlayerClient?.player() ?? null,
        away = this.#endedAway();

      if (reader === null || away.length === 0) {
        return;
      }

      this.#transport.send(
        'endedAway',
        away.map((player) => {
          const client = this.#away.get(player.id()),
            seat = client === undefined ? undefined : this.#seats.get(client);

          return {
            player: player.id(),
            name: seat?.name ?? null,
            civilization: hasMet(reader, player, registries)
              ? player.civilization().sourceClass().name
              : null,
          };
        })
      );
    };

    engine.on('game:over', offer);
    // And of a game opened at its ending, which is said again as it loads: by whoever made the files and came
    //  back to it, or by one of those it was sent to, with others still to send it to.
    engine.on('game:loaded', offer);
  }

  // A person's civilization is destroyed and the game goes on for the others (#2347): nothing they said about
  //  anybody's being played for counts any more, nor is there anything to say about them, and how it stands for
  //  whoever the game is waiting on is worked out again.
  #leaveDestroyed(): void {
    engine.on('player:defeated', (player: Player): void => {
      const id = player.id();

      // Not the person hosting: the game is still theirs to pass on, and to say of with the others, or it could
      //  come to wait on somebody with nobody left to say that the computer plays for them.
      if (
        !this.#people().includes(id) ||
        id === this.#localPlayerClient?.player().id()
      ) {
        return;
      }

      this.#destroyed.add(id);
      this.#votes.delete(id);
      this.#agreed.delete(id);
      this.#votes.forEach((voters) => voters.delete(id));

      // A question they still had open, on the computer's playing for somebody, is closed.
      this.#remotes.forEach(({ client, transport }): void => {
        if (client.player().id() === id) {
          transport.send('playForAsked', null);
        }
      });

      // It was them the game waited on: there is nobody to pass it on to.
      if (this.#passingTo === id) {
        this.#passOnOver();

        return;
      }

      this.#recount();
    });
  }

  // Who has a say on the computer's playing for `absent` (#2128): the other people who are there to give it. Not a
  //  guest whose connection has gone, while it is gone, nor somebody away whom the computer already plays for by
  //  agreement: counted, they could make what it takes more than those left could ever give.
  #voters(absent: string): string[] {
    const gone = new Set<string>(
      [...this.#remotes]
        .filter(([id]) => this.#copiesGone.has(id))
        .map(([, { client }]) => client.player().id())
    );

    return this.#people().filter(
      (id) => id !== absent && !gone.has(id) && !this.#agreed.has(id)
    );
  }

  // Who has a say has changed while the game waits for somebody, one of the others going or coming back: how it
  //  stands is worked out again. What had been agreed may now be enough, and the computer plays. Otherwise only how it
  //  stands is said, where that has changed: the file that passes the game on is the same, nobody having said
  //  anything new, so the page that offers it isn't made to save and offer it again.
  //  `back`, the seat of whoever has just come back, who is told what the game waits on whatever else has changed.
  #recount(back?: string): void {
    const player = playerRegistryInstance
      .entries()
      .find((candidate) => candidate.id() === this.#passingTo);

    if (player === undefined) {
      // Nothing is waited for: a question they still had open, from before their own connection went, is closed.
      if (back !== undefined) {
        this.#remotes.get(back)?.transport.send('playForAsked', null);
      }

      return;
    }

    const agreement = this.#agreement(player.id());

    if (agreement.agreed >= agreement.needed) {
      this.#passOn(player);

      return;
    }

    const changed =
      agreement.agreed !== this.#stood.agreed ||
      agreement.needed !== this.#stood.needed;

    this.#stood = agreement;
    this.#remotes.forEach((_, id): void => {
      if (changed || id === back) {
        this.#tellWaiting(id, player, agreement, id === back);
      }
    });

    if (changed) {
      this.#transport.send('passOnCounted', {
        for: player.id(),
        ...agreement,
      });
    }
  }

  // Somebody playing from a page of their own is told how the game stands while it waits for `player`: asked whether
  //  the computer should play for them, where they haven't said, once somebody has asked for that or, of a guest
  //  whose connection has gone, straight away (`agreed` of none: theirs to ask for); and otherwise
  //  that there is nothing to answer, which closes a question from before. With `notice`, also that the game waits.
  #tellWaiting(
    id: string,
    player: Player,
    agreement: { agreed: number; needed: number },
    notice: boolean
  ): void {
    const remote = this.#remotes.get(id);

    if (
      remote === undefined ||
      remote.client.player() === player ||
      this.#copiesGone.has(id)
    ) {
      return;
    }

    // Somebody whose civilization is destroyed (#2347) has no say: they are asked nothing.
    if (this.#destroyed.has(remote.client.player().id())) {
      remote.transport.send('playForAsked', null);

      return;
    }

    const awaited = [...this.#remotes.values()].find(
        ({ client }) => client.player() === player
      )?.client,
      holder = this.#away.get(player.id()) ?? awaited,
      seat = holder === undefined ? undefined : this.#seats.get(holder);

    if (notice) {
      remote.transport.send('notification', {
        key:
          awaited === undefined
            ? 'Game.progress.passed-on'
            : 'Game.progress.waiting',
        data: {},
      });
    }

    remote.transport.send(
      'playForAsked',
      // Once somebody has asked. Or, of a guest whose connection has gone, to ask for it themselves: something that
      //  has just happened, and not every round as the turn of somebody playing by file is.
      (agreement.agreed > 0 || awaited !== undefined) &&
        !this.#votes.get(player.id())?.has(remote.client.player().id())
        ? {
            for: player.id(),
            name: seat?.name ?? null,
            civilization: hasMet(remote.client.player(), player, registries)
              ? player.civilization().sourceClass().name
              : null,
            ...agreement,
          }
        : null
    );
  }

  // The game no longer waits for whoever it was to be passed on to: the page that offered it is told, and so is
  //  each guest who was asked whether the computer should play for them.
  #passOnOver(): void {
    this.#passingTo = null;
    this.#transport.send('passOnOver', null);
    this.#remotes.forEach(({ transport }, id): void => {
      if (!this.#copiesGone.has(id)) {
        transport.send('playForAsked', null);
      }
    });
  }

  // How the others stand on the computer's playing for `absent` (#2128): how many of them have agreed to it, and how
  //  many it takes, which is more than half of them. With two people in the game that is the other one alone.
  #agreement(absent: string): { agreed: number; needed: number } {
    const others = this.#voters(absent),
      votes = this.#votes.get(absent);

    return {
      agreed: others.filter((id) => votes?.has(id)).length,
      needed: Math.floor(others.length / 2) + 1,
    };
  }

  // `voter` would have the computer play for whoever the game is waiting for, until they are back. Counted once, and
  //  only of somebody who plays the game and isn't the one waited for.
  //  `asked`, whom their page asked it of: what was asked of somebody the game no longer waits for, a dialog left open
  //  or an answer on its way while they came back, is not an answer about whoever it waits for now.
  #vote(voter: string, asked?: string): void {
    const absent = this.#passingTo;

    if (
      absent === null ||
      (asked !== undefined && asked !== absent) ||
      voter === absent ||
      !this.#voters(absent).includes(voter) ||
      this.#votes.get(absent)?.has(voter)
    ) {
      return;
    }

    this.#votes.set(absent, (this.#votes.get(absent) ?? new Set()).add(voter));

    const player = playerRegistryInstance
      .entries()
      .find((candidate) => candidate.id() === absent);

    if (player === undefined) {
      return;
    }

    // Enough of them, and the computer plays; or the game still waits, and the others are asked.
    this.#passOn(player);
  }

  // The computer plays for `player`, whom the game was waiting for, as the others have agreed: until their page is
  //  back, or the game is opened as them.
  //  `agreed`, where it is as they agree to it: said in the game's history then, and not each time the game comes back
  //  to a turn the computer already plays.
  #playAbsent(player: Player, agreed: boolean = false): void {
    const remote = [...this.#remotes].find(
        ([, { client }]) => client.player() === player
      ),
      away = this.#away.get(player.id()),
      seat = this.#seats.get((remote?.[1].client ?? away)!);

    // In the game's history, as a seat given to the computer is.
    if (agreed && this.#handedOver(player.id(), seat?.name, true)) {
      this.#sayHandovers();
    }

    this.#passOnOver();

    if (remote !== undefined) {
      this.#playedFor.add(remote[0]);
      remote[1].client.leave();

      return;
    }

    away?.playFor();
  }

  // Whether it is the turn of `client`'s player, asked whenever it matters.
  #turnOf(client: DataTransferClient): () => boolean {
    return (): boolean => {
      const [current] = defaultGame.currentPlayers.entries();

      return current === client.player();
    };
  }

  // A player somewhere else whose copy has gone wrong asks for the whole game again (#2128): once a round, since it
  //  is megabytes each time, and whatever their page says.
  #copyAsked(id: string): void {
    if (this.#copiesAsked.has(id) || !this.#remotesGreeted) {
      return;
    }

    this.#copiesAsked.add(id);
    this.#copiesHeld.delete(id);
    this.#sendCopies(false);
  }

  // A watched game's computer players give the worker a moment before each turn they take (#607): an all-computer
  //  turn loop never otherwise leaves its promise chain, so a `pause` from the page would wait for good. The class
  //  keeps its name, which a save records.
  #paced(
    AIClientType: new (player: Player) => Client
  ): new (player: Player) => Client {
    const Paced = class extends (AIClientType as new (
      player: Player
    ) => Client) {
      override async takeTurn(): Promise<any> {
        await new Promise((resolve) => setTimeout(resolve, 0));

        return super.takeTurn();
      }
    };

    Object.defineProperty(Paced, 'name', { value: AIClientType.name });

    return Paced;
  }

  // What a save records of a client (#608): a person's seat, with their name, or a program by class name, as the
  //  file always had it.
  #describeClient(client: Client): DescribedClient {
    const seat = this.#seats.get(client);

    // A seat played from somewhere else (#162) is a person's, and saved as one (#2128): whoever loads the file says
    //  where each of them is then.
    return {
      kind: seat?.kind === 'human' ? 'human' : 'ai',
      // As `#aiClientType` names one, so that a load finds the same class.
      module: typeNameOf(client.constructor as { name: string }),
      ...(seat?.name === undefined ? {} : { name: seat.name }),
    };
  }

  // A seat from a save (#608) whose AI client this build doesn't have plays with the default instead, as every
  //  computer player in a loaded game did before the file said which.
  #seatAvailableHere(player: Player, seat: Seat): Seat {
    if (
      seat.kind !== 'computer' ||
      seat.ai === undefined ||
      isBarbarian(player)
    ) {
      return seat;
    }

    try {
      this.#aiClientType(seat.ai);

      return seat;
    } catch (error) {
      // Said on the page, not only the console: the player plays on, differently from how it was saved.
      this.#transport.send(
        'notification',
        `The AI client '${seat.ai}' that played a computer seat is not available here; the default plays it instead.`
      );

      return { ...seat, ai: undefined };
    }
  }

  #createClient(player: Player, given: Seat, paced: boolean = false): Client {
    const seat = this.#named(given),
      // None of them takes a turn in a game that ended before it began (#2370).
      client = hearFirst(
        holdUnbegun(this.#makeClient(player, seat, paced)),
        (): boolean => this.#personNext(player)
      );

    this.#seats.set(client, seat);

    return client;
  }

  // Whether the turn after `player`'s may be a person's: theirs, or the first of the next round. `player` is still among
  //  those to move as their turn ends, unless they were defeated in it. Barbarians have no seat, as the game brings them
  //  in itself, and nothing is heard as their turn ends: they're looked past, or with them last in a round nothing ever
  //  would be, not even that the page wants automation stopped.
  #personNext(player: Player): boolean {
    const next = defaultGame.currentPlayers
      .entries()
      .filter((other: Player): boolean => other !== player)
      .map((other) => this.#seats.get(defaultGame.clients.getByPlayer(other)))
      .find((seat) => seat !== undefined);

    return next === undefined || next.kind === 'human';
  }

  // A person's seat that nobody named, in a game hosted for others (#162), takes the name its player typed: whoever is
  //  connected for it, or the host at this page. A name the seat was given, as it was set up or saved, stays.
  #named(seat: Seat): Seat {
    if (seat.kind !== 'human' || seat.away || (seat.name ?? '').trim() !== '') {
      return seat;
    }

    const name =
      seat.remote !== undefined
        ? this.#playerNames.guests[seat.remote]
        : this.#playerNames.host;

    return typeof name === 'string' && name !== '' ? { ...seat, name } : seat;
  }

  #makeClient(player: Player, seat: Seat, paced: boolean): Client {
    // However many people play: the rule sets leave it to the host to say who is one, or a leader could be sent an offer
    //  (#1835). Once, however many clients are made.
    registerPeopleRules({
      clients: defaultGame.clients,
      interactions: defaultGame.interactions,
      rules: defaultGame.rules,
    });

    // The barbarians (#169) are never the human's: `civ1-barbarians` spawns their player, and it asks for a client
    //  with `player:spawned` like any player added mid-game.
    if (isBarbarian(player)) {
      return new BarbarianClient(player);
    }

    if (seat.kind !== 'human') {
      const AIClientType = this.#aiClientType(seat.ai);

      return new (paced ? this.#paced(AIClientType) : AIClientType)(player);
    }

    // What a file kept for the player to be told (#2128), wherever they now are.
    const notices = this.#notices.get(player.id()) ?? [];

    this.#notices.delete(player.id());

    // A player somewhere else (#162) has a transport of their own, through the host's page.
    if (seat.remote !== undefined) {
      const id = seat.remote,
        transport = new RemoteSeatTransport((message): void =>
          this.#transport.send('remote', { seat: id, message })
        ),
        client = new DataTransferClient(player, transport, {
          notices,
          remote: true,
        });

      this.#remotes.set(id, { transport, client });
      this.#votes.delete(player.id());
      this.#agreed.delete(player.id());
      transport.receive('copy', (): void => this.#copyAsked(id));
      // Theirs to agree to, while they are there, that the computer plays for whoever the game waits on.
      transport.receive('playFor', (asked): void => {
        if (!this.#copiesGone.has(id)) {
          this.#vote(player.id(), asked?.for);
        }
      });

      // What the rules say is theirs to read as it is anybody's; what is set up, saved or chosen is the host's.
      this.#answerCivilopedia(transport, () => client.player());

      return client;
    }

    // Somebody who is away (#2128): their seat is minded, on a transport that goes nowhere, until their turn comes and
    //  the game is passed on to them.
    if (seat.away) {
      const client = new DataTransferClient(
        player,
        new RemoteSeatTransport((): void => {}),
        // Shared, as every seat in such a game is: nothing that ends it is listened for here.
        { away: (): void => this.#passOn(player), notices, shared: true }
      );

      this.#away.set(player.id(), client);

      return client;
    }

    // One human player on this transport (#161): a second one is somebody away, above, so this is a seat list or a save
    //  read wrongly, and is refused rather than quietly taking the page over.
    if (this.#localPlayerClient !== null) {
      throw new TypeError(
        'Only one human player can be played here (civ-clone/web-renderer#161).'
      );
    }

    const client = new DataTransferClient(player, this.#transport, {
      automationEnabled: this.#automateLocalPlayer,
      notices,
      // With other people in the game, what ends it or changes it for everyone isn't one player's to do.
      shared: this.#shared,
    });

    this.#localPlayerClient = client;
    // Here, they are nobody the computer plays for.
    this.#votes.delete(player.id());
    this.#agreed.delete(player.id());

    return client;
  }

  /**
   * Put a saved game back, in place of generating a new one.
   *
   * The plugins are imported first and nothing else: no `engine.start()`, so
   * `engine:start` never fires and the rules that build a world and spawn
   * settlers never run. See `loadGame`.
   */
  load(
    file: SaveGame,
    changes: SeatChanges = {},
    // A save made by an older version that the player asked to be fixed (`saveRepair.ts`), and the name the fixed copy
    //  is kept under. Without it, a save that needs fixing isn't loaded, and the page offers to fix it.
    repair?: SaveRepairRequest
  ): void {
    // A file that isn't a save this version reads is refused as one, fixed or not: no repair would change it.
    const notASave = saveShapeError(file);

    if (notASave !== null) {
      this.#transport.send('loadFailed', {
        message: describeShapeProblem(notASave),
      });

      return;
    }

    const asking = needsAsking(repairsNeeded(file as unknown as RawSave));

    // Refused as a save the page offers to fix, in its own words: the repairs it needs named only for the console.
    if (repair === undefined && asking.length > 0) {
      this.#transport.send('loadFailed', {
        message: `This save was made by an older version, and needs fixing: ${asking.join(
          ', '
        )}.`,
        repairable: true,
      });

      return;
    }

    let repairs: SaveRepairId[];

    // Before anything is read from it, which set of plugins it's played with being one of them: every repair it needs
    //  when it's being fixed, and otherwise only those made without asking (`quiet`), if any.
    try {
      repairs = repairSave(file, {
        setForSavesWithoutOne: this.#plugins.withoutOne,
      });
    } catch (error) {
      console.error(error);

      this.#transport.send('loadFailed', { message: describeError(error) });

      return;
    }

    // A save with no human in it is watched, as a game set up without one is (#607): the observer sees it as its
    //  first civilization once it is back, since a loaded game doesn't start. A file with no clients at all is left
    //  to the load to refuse (#470).
    // Of the players the file has, as the page reassigned them (#608): a client listed for a player the game no
    //  longer has makes nobody human.
    // The changes as own entries only: a file names the ids, and `constructor` is one a plain object answers to.
    // A seat is played from somewhere else (#162) only by somebody who is connected, and by one of them once: any
    //  other is a person's all the same, and they are away.
    const connected = new Set<string>(this.#remoteSeats),
      changed = new Map<string, Seat>(
        Object.entries(changes).map(([playerId, seat]): [string, Seat] => {
          if (seat.remote === undefined) {
            return [playerId, seat];
          }

          if (seat.kind === 'human' && connected.delete(seat.remote)) {
            return [playerId, seat];
          }

          const { remote, ...rest } = seat;

          return [playerId, rest];
        })
      );

    // A city state is always the computer's (#2299), as `isSeat` has it for a new game.
    if (
      savedSeats(file as Parameters<typeof savedSeats>[0]).some(
        ({ playerId, seat }) =>
          seat.cityState === true && changed.get(playerId)?.kind === 'human'
      )
    ) {
      this.#transport.send('loadFailed', {
        message: "A city state can't be played by a person.",
      });

      return;
    }

    const players = new Set<string>(file.registries?.players ?? []),
      observed =
        Array.isArray(file.clients) &&
        !file.clients.some(
          (descriptor) =>
            (players.size === 0 || players.has(descriptor.playerId)) &&
            (changed.get(descriptor.playerId) ?? seatFromDescriptor(descriptor))
              .kind === 'human'
        );

    this.#observer?.dispose();
    this.#observer = observed ? new Observer(this.#transport) : null;

    // The people in it (#2128): one plays at this page, each of the others from somewhere else or not at all yet
    //  (`here`, below). What each was told while they were away comes with it.
    const people = (Array.isArray(file.clients) ? file.clients : [])
        .filter(
          (descriptor) =>
            (players.size === 0 || players.has(descriptor.playerId)) &&
            (changed.get(descriptor.playerId) ?? seatFromDescriptor(descriptor))
              .kind === 'human'
        )
        .map(({ playerId }) => playerId)
        // A file that lists one twice has one person in it all the same.
        .filter((playerId, index, all) => all.indexOf(playerId) === index),
      // Those of them who aren't playing from somewhere else: one plays here, the one the page says (`Seat.here`), as
      //  it does when the file may be for somebody somewhere else to open, or the one the file is for. The rest are
      //  away.
      apart = people.filter(
        (playerId) => changed.get(playerId)?.remote === undefined
      ),
      here = this.#dedicated
        ? undefined
        : apart.find((playerId) => changed.get(playerId)?.here === true) ??
          opensAs(file as { opensAs?: unknown }, apart);

    // A game hosted for others is played here too: the page with the game is somebody's in it. Not on a server (#165).
    if (
      !this.#dedicated &&
      people.length > apart.length &&
      here === undefined
    ) {
      this.#transport.send('loadFailed', {
        message:
          'One of the people in the game has to play at this page, for others to join it.',
      });

      return;
    }

    // Nobody from the game before this one.
    this.#forgetRemotes();
    this.#forgetAway();
    this.#shared = this.#dedicated || people.length > 1;
    this.#handovers = handovers((file as { handovers?: unknown }).handovers);
    // Only what was said by and about the people the game now has: a seat given to the computer here has no say, and
    //  nothing agreed about it stands if it is later a person's again.
    this.#votes = new Map(
      [...votes((file as { votes?: unknown }).votes)]
        .filter(([absent]) => people.includes(absent))
        .map(([absent, voters]): [string, Set<string>] => [
          absent,
          new Set([...voters].filter((voter) => people.includes(voter))),
        ])
        .filter(([, voters]) => voters.size > 0)
    );
    this.#agreed = new Set(
      [...playedFor((file as { playedFor?: unknown }).playedFor)].filter(
        (absent) => people.includes(absent)
      )
    );

    // The people the file has whose seats the page has given to the computer, in a game that had more than one: each
    //  is said in its history, once the game is back, so their own turn, if they take it after all, shows as the game
    //  having split.
    const filed = (Array.isArray(file.clients) ? file.clients : []).filter(
        (descriptor, index, all) =>
          (players.size === 0 || players.has(descriptor.playerId)) &&
          seatFromDescriptor(descriptor).kind === 'human' &&
          all.findIndex(({ playerId }) => playerId === descriptor.playerId) ===
            index
      ),
      takenOver =
        filed.length > 1
          ? filed.filter(
              ({ playerId }) => changed.get(playerId)?.kind === 'computer'
            )
          : [];

    const { notices } = file as SaveGame & { notices?: unknown };

    if (typeof notices === 'object' && notices !== null) {
      people.forEach((playerId: string): void => {
        const held = Object.prototype.hasOwnProperty.call(notices, playerId)
          ? (notices as { [playerId: string]: unknown })[playerId]
          : undefined;

        if (Array.isArray(held)) {
          // Only what has the shape of a notice, and no more of them than a save keeps: the file is anybody's to have
          //  written. The page reads what each says with the same care (`keptNotice`).
          this.#notices.set(
            playerId,
            held
              .slice(-MOST_NOTICES)
              .map(sentNotice)
              .filter(
                (notice): notice is NonNullable<typeof notice> =>
                  notice !== null
              ) as unknown as Notification[]
          );
        }
      });
    }

    // The file says which rule sets its game is played under (#158), and they are not the page's to change.
    this.#playing = true;

    // And which set of plugins (#668), read before any is loaded.
    //  The add-ons it was played with and the plugins that came with them (#1817) are the file's too: exactly those,
    //  and none for a file that names none.
    const { pluginSet, addOns, also } = file as SaveGame & {
      pluginSet?: unknown;
      addOns?: unknown;
      also?: unknown;
    };

    // A file that names no plugins that came with the rest had none, and isn't given those a new game would be.
    this.#load(pluginSet, addOns, also ?? [])
      .then(({ manifest }: Composition) => {
        // Sets that can't be used as the save chose them are said before the game is put back, and it isn't (#954).
        //  A set that names something not loaded is played without it, and said as a set the save chose that isn't
        //  here is.
        const orphans = checkSavedRuleSets(
          file.ruleSets?.choices,
          file.engine.plugins
        );

        if (orphans.length > 0) {
          console.warn(
            `The saved game's rule sets name rules that are not here, and it is played without them: ${orphans
              .map(({ message }) => message)
              .join(' ')}`
          );
        }

        this.#stopAtEnding(observed);

        // The rubble its destroyed cities left (`lib/rubble.ts`), before any client sends a square: none in a save
        //  made before there was any.
        rubbleInstance.restore(
          (file as SaveGame & { rubble?: unknown }).rubble
        );

        // Each player's away kit, worn as the game loads: none in a save made before there were any, whose players
        //  are given theirs again.
        kitsInstance.restore((file as SaveGame & { kits?: unknown }).kits);
        gameIdInstance.restore((file as SaveGame & { game?: unknown }).game);
        gameChapterInstance.restore(
          (file as SaveGame & { campaign?: unknown }).campaign
        );

        // Each client from the seat the save records, or the one the page reassigned it to (#608): a person's
        //  again, or the AI that served it.
        return loadGame(
          file,
          (player: Player, seat: Seat): Client =>
            this.#createClient(
              player,
              ((given: Seat): Seat =>
                given.kind === 'human' &&
                given.remote === undefined &&
                player.id() !== here
                  ? { ...given, away: true }
                  : given)(
                this.#seatAvailableHere(
                  player,
                  changed.get(player.id()) ?? seat
                )
              ),
              observed
            ),
          manifest,
          (): void => {
            kitsInstance.wear(
              playerRegistryInstance.entries(),
              defaultGame.attributes
            );
            markCityStates(defaultGame);

            if (
              takenOver.filter((descriptor) =>
                this.#handedOver(
                  descriptor.playerId,
                  seatFromDescriptor(descriptor).name,
                  true
                )
              ).length > 0
            ) {
              this.#sayHandovers();
            }

            this.#observer?.observeFirst();

            // The fixed game, as it is now, kept beside the save it was fixed from, which is left as it was: saved
            //  again, it needs no fixing.
            if (repair !== undefined) {
              this.#saveReceived({
                name: repair.name,
                ...(repair.details === undefined
                  ? {}
                  : { details: repair.details }),
              });
            }

            this.#greetLocalPlayer();
            this.#greetRemotes();
            this.#sendCopies();
          },
          repairs
        );
      })
      .then((): void =>
        this.#transport.send('notification', `loaded '${file.meta.name}'`)
      )
      // Its own channel, as the page has already put its menu away: it says so and goes back to it (#470).
      .catch((error: unknown): void => {
        console.error(error);

        // Said as a load that failed, or, for a save being fixed, one that couldn't be: only a save one of the repairs
        //  matches is offered for fixing, above, as no repair would change what went wrong with any other.
        this.#transport.send('loadFailed', { message: describeError(error) });
      });
  }

  // The loaded game, for the page, where it goes on with anything but the person's own turn, which sends it: a computer
  //  player can meet them, or the rules ask them something, before that comes, and the page needs the game, and what its
  //  plugins bring to the page, to ask it (#2266). One waiting at its ending is sent too, as keeping playing starts a turn.
  #greetLocalPlayer(): void {
    const client = this.#localPlayerClient,
      [current] = defaultGame.currentPlayers.entries();

    if (client === null || current === client.player()) {
      return;
    }

    client.greet();
  }

  // The same for each player somewhere else (#162), as the loaded game goes on: a game that starts sends it as its
  //  first turn does. One whose turn it is has it from the turn; one who went while the game was being put back is
  //  waited for, as anybody who goes is.
  #greetRemotes(): void {
    const [current] = defaultGame.currentPlayers.entries(),
      connected = new Set<string>(this.#remoteSeats);

    this.#remotesGreeted = true;

    this.#remotes.forEach(({ client, transport }, id): void => {
      // Gone while the game was being put back: waited for, as anybody who goes is.
      if (!connected.has(id)) {
        // Their going may have been heard before there was a game to wait in, and taken as the computer's to play.
        this.#playedFor.delete(id);
        client.setAutomationEnabled(false);
        client.wait(this.#turnOf(client));
        this.#copiesGone.add(id);

        if (current === client.player()) {
          this.#passOn(current);
        }

        return;
      }

      if (current === client.player()) {
        return;
      }

      client.greet();

      const notice =
        current === undefined
          ? null
          : playerProgress(
              current,
              client.player(),
              (reader: Player, other: Player): boolean =>
                hasMet(reader, other, registries)
            );

      if (notice !== null) {
        transport.send('notification', notice);
      }
    });
  }

  // Nobody somewhere else from the game before this one.
  #forgetRemotes(): void {
    this.#remotes.forEach(({ client, transport }, id) => {
      // A question about somebody the last game waited for is not one about this game.
      if (!this.#copiesGone.has(id)) {
        transport.send('playForAsked', null);
      }

      client.dispose();
      transport.dispose();
    });
    this.#remotes.clear();
    this.#remotesGreeted = false;
    this.#copy = null;
    this.#copiesHeld.clear();
    this.#copiesAsked.clear();
    this.#copiesGone.clear();
    this.#playedFor.clear();
  }

  // Nobody away from the game before this one, nor anything kept for them.
  #forgetAway(): void {
    this.#away.forEach((client) => client.dispose());
    this.#away.clear();
    this.#destroyed.clear();
    this.#notices.clear();
    this.#votes.clear();
    this.#agreed.clear();
    this.#passingTo = null;
  }

  // The turn has come of somebody who is away (#2128): the game waits here, and the page is told whose it is, to save
  //  the game and pass it on to them. Their civilization is said only where the player here has met them.
  //
  // The same for somebody who was playing from a page of their own, whose connection has gone: the game waits for them
  //  to be back, and is theirs to be sent meanwhile.
  #passOn(player: Player): void {
    // A game that has ended waits for nobody (#2347): opened from a file of its ending at a turn that was somebody
    //  else's, there is no turn to pass on.
    if (this.#ended()) {
      return;
    }

    const gone = [...this.#remotes.values()].find(
        ({ client }) => client.player() === player
      )?.client,
      client = this.#away.get(player.id()) ?? gone,
      seat = client === undefined ? undefined : this.#seats.get(client),
      reader = this.#localPlayerClient?.player() ?? null;

    this.#passingTo = player.id();

    // The others have agreed that the computer plays for them: the game doesn't stop.
    const agreement = this.#agreement(player.id());

    this.#stood = agreement;

    if (this.#agreed.has(player.id())) {
      this.#playAbsent(player);

      return;
    }

    // Agreed now: by the one who has just said so, or by those who had, as somebody else who hadn't is no longer
    //  there to be counted.
    if (agreement.agreed >= agreement.needed) {
      this.#agreed.add(player.id());
      this.#playAbsent(player, true);

      return;
    }

    // Passed on by whoever is here, once for this stop: the game saved here again, or loaded from a save made here,
    //  is the same handover, and not another.
    if (reader !== null) {
      const turn = turnInstance.value(),
        last = this.#handovers[this.#handovers.length - 1];

      if (
        last === undefined ||
        last.computer === true ||
        last.turn !== turn ||
        last.seat !== reader.id() ||
        // For somebody else: one from before a file said whom it was for is the same stop.
        (last.to !== undefined && last.to !== player.id())
      ) {
        // Said only as it happens: a stop come back to from an old save is no news, and what the browser has seen
        //  since stays what it remembers.
        if (
          this.#handedOver(
            reader.id(),
            this.#seats.get(this.#localPlayerClient!)?.name,
            false,
            player.id()
          )
        ) {
          this.#sayHandovers();
        }
      }
    }

    // Everybody playing from somewhere else is told too: the game waits for a file to come back, and not for them.
    //  Each of them who hasn't agreed is asked whether the computer should play for whoever it is (see
    //  `#tellWaiting` for when).
    this.#remotes.forEach((_, id): void =>
      this.#tellWaiting(id, player, agreement, true)
    );

    this.#transport.send('passOn', {
      ...(gone === undefined ? {} : { gone: true }),
      ...(reader === null
        ? {}
        : {
            between: {
              game: gameIdInstance.value(),
              from: reader.id(),
              to: player.id(),
            },
          }),
      votes: {
        ...agreement,
        for: player.id(),
        mine:
          reader !== null &&
          this.#votes.get(player.id())?.has(reader.id()) === true,
      },
      name: seat?.name ?? null,
      civilization:
        reader !== null && hasMet(reader, player, registries)
          ? player.civilization().sourceClass().name
          : null,
      seats: Object.fromEntries(
        Array.from(this.#remotes)
          .filter(([, remote]) => remote.client.player() !== player)
          .map(([id, remote]) => {
            const name = this.#seats.get(remote.client)?.name;

            return [
              remote.client.player().id(),
              {
                kind: 'human' as const,
                ...(name === undefined ? {} : { name }),
                remote: id,
              },
            ];
          })
      ),
    });
  }

  // One more for the game's history: `seat`'s player passed it on, or the computer was given their seat.
  //  Whether there was room for it: a history as long as one is read is added to no more.
  #handedOver(
    seat: string,
    name?: unknown,
    computer = false,
    to?: string
  ): boolean {
    if (this.#handovers.length >= MOST_HANDOVERS) {
      return false;
    }

    this.#handovers.push({
      // Not from the game's own numbers, as its id isn't (`lib/gameId.ts`).
      id: Array.from(crypto.getRandomValues(new Uint32Array(2)), (part) =>
        part.toString(36)
      ).join(''),
      turn: turnInstance.value(),
      seat,
      ...(typeof name !== 'string' || name === ''
        ? {}
        : { name: name.slice(0, LONGEST_HANDOVER_NAME) }),
      ...(computer ? { computer: true as const } : {}),
      ...(to === undefined ? {} : { to }),
    });

    return true;
  }

  // The page is told the game's history as it is now, for its browser to remember.
  #sayHandovers(): void {
    this.#transport.send('handovers', {
      game: gameIdInstance.value(),
      ...rememberHandovers(this.#handovers),
    });
  }

  start(): void {
    let seats: ResolvedSeat[], chosen: Composition;

    try {
      chosen = this.#choose();
      seats = this.#resolveSeats();

      // The rule sets the game was set up with (#158), before anything is made under the rules. Refused with the
      //  seats, and for the same reason: a game that starts otherwise than it was set up should not start.
      applyRuleSets(engine.option('ruleSets', []));
    } catch (error: unknown) {
      console.error(error);

      this.#transport.send('workerError', { message: describeError(error) });

      return;
    }

    this.#playing = true;

    // Nobody from the game before this one.
    this.#forgetRemotes();
    this.#forgetAway();
    this.#handovers = [];

    // Whether other people take their turns in this game at pages of their own (#2128): away, or joined from a link
    //  (#162), whose host's it is no more than anybody's.
    this.#shared = seats.some(
      ({ seat }) => seat.away === true || seat.remote !== undefined
    );

    // No rubble but what this game's cities leave.
    rubbleInstance.clear();
    kitsInstance.clear();
    gameIdInstance.restore();
    gameChapterInstance.restore(engine.option('campaign'));
    // This game's only: the options outlast it, and the next one here may be no chapter.
    engine.setOption('campaign', undefined);

    // A game nobody here plays is watched instead (#607): the page sees it as one of its players, and can hold the
    //  turns. Made before the engine starts, so it hears the game start.
    const observed = !seats.some(({ seat }) => seat.kind === 'human');

    // Whatever the game before this one had: a played game isn't watched.
    this.#observer?.dispose();
    this.#observer = observed ? new Observer(this.#transport) : null;

    engine.on('engine:start', (): void => {
      // The manifest is what `save` writes into the file and `hydrate` checks
      // it against, and the class registry is what turns a saved `type` back
      // into something to allocate. Registered before any player claims a
      // civilisation, because `civ1-player` unregisters one as it is claimed.
      engine.registerPlugins(chosen.manifest);
      registerClasses(defaultGame);
      registerDiplomacyClasses(defaultGame);
      registerBarbarianClasses(defaultGame);

      this.#stopAtEnding(observed);
    });

    engine.on('engine:start', (): void => {
      // Before any player is added: the rules that run as a player is added read it (Chieftain's starting gold).
      const name = engine.option('difficulty'),
        Level = defaultGame.availableDifficulties
          .sorted()
          .find((Available) => typeNameOf(Available) === name);

      if (Level) {
        defaultGame.difficulty.set(Level);
      }
    });

    engine.on('engine:start', (): void => {
      // The seats the game was set up with (#604), or the `players` count as one human and the rest computers.
      seats.forEach(({ seat, choice }: ResolvedSeat): void => {
        const player = new Player(),
          client = this.#createClient(player, seat, observed);

        applySeatChoice(player, choice, defaultGame);
        applySeatPersonality(player, resolveSeatPersonality(seat), defaultGame);

        // Before it's given its units, for it to start with its one city (#2299).
        if (seat.cityState) {
          makeCityState(defaultGame, player);

          // The rest are dealt theirs once every seat's choice is known, as the first player is added its units.
          const CityStateType = chosenCityStateType(defaultGame, seat);

          if (CityStateType !== null) {
            chooseType(defaultGame, player, CityStateType);
          }
        }

        // The client first, so the rules that run as the player is added know whether a person plays it.
        clientRegistryInstance.register(client);
        playerRegistryInstance.register(player);
      });

      this.#transport.send('notification', `generating world...`);
    });

    // we don't want to try and use FS objects so replace this call with the direct events instead.
    engine.start();

    // A game that can't start would otherwise leave the page waiting with nothing to say why (#470).
    this.#load()
      .then(() => engine.emit('plugins:load:end'))
      .catch((error: unknown): void => {
        console.error(error);

        this.#transport.send('workerError', { message: describeError(error) });
      });
  }
}

export default Game;
