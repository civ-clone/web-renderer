// The patches the client sends the player (#449), moved out of `DataTransferClient`: the queue, which builds each patch
//  when it is sent, in the order they were queued, the helpers that queue each part of the game once per flush (#138,
//  #411), the player's actions (#411), and the flush itself, held while an action is handled (#321).

import City from '@civ-clone/core-city/City';
import CityBuildItem from '@civ-clone/core-city-build/CityBuild';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import PlayerTradeRates from '@civ-clone/core-trade-rate/PlayerTradeRates';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import Yield from '@civ-clone/core-yield/Yield';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { ShorterAnarchy } from '@civ-clone/ui-protocol/types';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import DataQueue from '@civ-clone/core-data-client/DataQueue';
import Transport from '@civ-clone/core-data-client/Transport';
import ActionsState, { diffActions } from './ActionsState';
import { View } from './View';
import { PutOffer } from '../lib/AnswerOffer';
import withoutIdleRevolution from '../lib/revolutionChoice';
import type UnknownCity from '../UnknownObjects/City';
import { contributedPlayerKeys, plainData } from '../contributions';
import hostPlayerKeys, { SEEN_PLAYER_KEYS } from '../lib/hostPlayerKeys';
import { currentWorkerRules } from '../workerRules';
import { shorterAnarchyFor } from '../AdditionalData/shorterAnarchy';
import {
  sendsTileYields,
  shareTileYields,
} from '../AdditionalData/cityTileYields';
import {
  actionKey,
  filterToReference,
  filterToReferenceAllExcept,
  referenceObject,
} from './refs';
import {
  DataFilter,
  serialiseCity,
  serialiseOwn,
  serialisePlayerPart,
  serialiseTile,
  serialiseUnit,
} from './visibilityFilter';

type DataPatchValue = Parameters<DataQueue['add']>[1];

/**
 * The yields the engine holds for `tile` as `player` sees it, or `undefined` if it has none: `Tile` keeps them until
 *  something that changes them makes it forget them, but has no way to ask for them without working them out again,
 *  which would give the new government's yields once a change of government is under way (#488). Anything but a list
 *  of yields there is taken as none, so the square goes.
 */
const cachedYields = (tile: Tile, player: Player): Yield[] | undefined => {
  const cache = (tile as unknown as { _yieldCache?: unknown })._yieldCache,
    cached = cache instanceof Map ? cache.get(player) : undefined;

  return Array.isArray(cached) &&
    cached.every((tileYield) => tileYield instanceof Yield)
    ? cached
    : undefined;
};

// What a tile's yields send, each kind with what it is made up of, to compare.
const yieldsKey = (yields: Yield[]): string =>
  JSON.stringify(
    yields.map((tileYield) => [tileYield.constructor.name, tileYield.values()])
  );

export class PlayerPatches {
  #actions: ActionsState;
  #dataFilter: DataFilter;
  #dataQueue: DataQueue = new DataQueue();
  // One for each action being handled, so the several flushes an action causes (the moved unit's tiles, then the player)
  //  go out as a single patch once it is done (#321). Several at once where one waits for another's talks, each let go
  //  of by its own action alone (#1837). See `hold`.
  #holds: Set<symbol> = new Set();
  // The ids of the units, cities and parts of the player in the queue, each sent once a flush (#411).
  #queued: Set<string> = new Set();
  // The tiles in the queue, each sent once a flush (#138).
  #queuedTiles: Set<PlayerTile> = new Set();
  // The tiles a change of government queued, sent only if their yields changed (#488). See `governmentChanged`.
  #governmentTiles: Set<PlayerTile> = new Set();
  // What the plugins have the player sent of themself, as it was last sent, by key (`Contribution.playerKeys`).
  #playerKeysSent = new Map<string, string>();
  // Whether the player has gone whole since, so each goes again (`playerSent`).
  #playerKeysStale = false;
  // Those that couldn't be worked out, each said once rather than with every patch: again once it can be.
  #playerKeysFailed = new Set<string>();
  // Whether the player's cities have gone with what their tiles yield them since a plugin's rule brought it
  //  (`#tileYields`).
  #tileYieldsSent = false;
  // Whether the player's first data has gone, with their cities in full (`citiesSent`).
  #citiesSentInFull = false;
  // The Wonder that shortens the player's Anarchy (`shorterAnarchy`), as the page last had it.
  #shorterAnarchySent: string | null = null;
  #transport: Transport<TransportDataMap>;
  // Whose units and cities are own, and what is known of each square, asked for on every use (#613).
  #view: () => View;

  constructor(
    transport: Transport<TransportDataMap>,
    dataFilter: DataFilter,
    actions: ActionsState,
    view: () => View
  ) {
    this.#transport = transport;
    this.#dataFilter = dataFilter;
    this.#actions = actions;
    this.#view = view;
  }

  // A patch of anything else, queued as it is given: a value, or a function that builds it when it is sent.
  add(id: string, value: DataPatchValue, index: string | null = null): void {
    this.#dataQueue.add(id, value, index);
  }

  update(id: string, value: DataPatchValue, index: string | null = null): void {
    this.#dataQueue.update(id, value, index);
  }

  // A square newly seen, added to the player's world at its index there.
  seenTile(playerWorld: PlayerWorld, playerTile: PlayerTile): void {
    // What the player is sent of what they have seen (`SEEN_PLAYER_KEYS`) may have more to it now.
    this.#seenKeysFor.clear();
    this.#queuedTiles.add(playerTile);
    this.#dataQueue.add(
      playerWorld.id(),
      () => serialiseTile(this.#dataFilter, playerTile),
      `tiles[${playerWorld.entries().indexOf(playerTile)}]`
    );
  }

  // The frontend redraws a tile only when it arrives in a patch, so every change that alters one sends it (#138). Once
  //  per flush: the patch is only built when it's sent, so a later change to the same tile is in it all the same.
  tile(tile: Tile | PlayerTile | null): void {
    const playerTile = tile instanceof Tile ? this.#view().tile(tile) : tile;

    if (!playerTile || this.#queuedTiles.has(playerTile)) {
      return;
    }

    this.#queuedTiles.add(playerTile);

    this.#dataQueue.update(playerTile.id(), () =>
      serialiseTile(this.#dataFilter, playerTile)
    );
  }

  // The player's own city in full, for any change to it: the frontend holds it as the last patch of it left it, as an
  //  action's patch no longer sends the whole player (#411). Once per flush, as a tile is: the patch is only built when
  //  it's sent.
  city(city: City | null): void {
    if (
      city === null ||
      !this.#view().owns(city.player()) ||
      this.#queued.has(city.id())
    ) {
      return;
    }

    this.#queued.add(city.id());

    this.#dataQueue.update(city.id(), () =>
      serialiseCity(this.#dataFilter, city)
    );

    // What the city yields is part of what its player's treasuries gain each turn (core-treasury's `Income`), which they
    //  carry: they go again with it, though what they hold is the same.
    playerTreasuryRegistryInstance
      .getByPlayer(city.player())
      .forEach((playerTreasury) => this.playerObject(playerTreasury));
  }

  // A rival's city as the player last saw it, its stand-in (`unknownCityOf`), sent again for what they may now know of
  //  it: a tile of its territory they've come to see (plugin-culture#4). Once per flush, however many such tiles they
  //  see in it, as the patch is only built when it's sent.
  rivalCity(unknownCity: UnknownCity): void {
    const key = `rival ${unknownCity.id()}`;

    if (this.#queued.has(key)) {
      return;
    }

    this.#queued.add(key);

    this.#dataQueue.update(unknownCity.id(), () =>
      unknownCity.toPlainObject(
        this.#dataFilter(filterToReference(Tile, Unit, Player))
      )
    );
  }

  // Every one of `player`'s cities in full, for a change that reaches them all: a change of government (#488), or a
  //  city lost or won, which can take the capital the others' corruption is measured from, or a wonder that works in
  //  every city, with it (#515). In a view of several, theirs alone (#1860): the main player's unless told whose, for
  //  a plugin's own action (`actionHandlers`), which is always the main player's.
  cities(player: Player = this.#view().primary()): void {
    cityRegistryInstance.getByPlayer(player).forEach((city) => this.city(city));

    // Its treasuries, which each city takes with it, go even with no city left to take them: the last one lost takes
    //  what it brought in with it (core-treasury's `Income`).
    playerTreasuryRegistryInstance
      .getByPlayer(player)
      .forEach((playerTreasury) => this.playerObject(playerTreasury));
  }

  // The cities of everyone the view is of, for a change that's nobody's in particular. The whole map's view owns no
  //  one, but its main player's treasuries go all the same.
  everyonesCities(): void {
    new Set([this.#view().primary(), ...this.#view().owners()]).forEach(
      (player) => this.cities(player)
    );
  }

  // What one of the player's cities is building, for a change to that alone: a new choice, or a purchase (#411). The
  //  city in full is several times the size, with all of its yields.
  cityBuild(cityBuild: CityBuildItem): void {
    if (
      this.#cityBuildAlone(cityBuild) &&
      // Under rules where a city's yields can depend on what it's building (Civ2's Palace), they can change with the
      //  choice, so the city goes too (#645).
      currentWorkerRules()?.cityBuildYields === true
    ) {
      this.city(cityBuild.city());
    }
  }

  // The build without its city, for what changes nothing of what is being built, only what is said of it. Whether it
  //  was queued: not if it isn't ours, or already is.
  #cityBuildAlone(cityBuild: CityBuildItem): boolean {
    if (
      !this.#view().owns(cityBuild.city().player()) ||
      this.#queued.has(cityBuild.id())
    ) {
      return false;
    }

    this.#queued.add(cityBuild.id());

    this.#dataQueue.update(cityBuild.id(), () =>
      serialiseOwn(
        this.#dataFilter,
        cityBuild,
        filterToReference(Player, City, Unit)
      )
    );

    return true;
  }

  // The player's own unit in full, for any change to it (#411), once per flush. With its actions if it's the one the UI
  //  has them for when the patch is sent, and without them otherwise.
  unit(unit: Unit | null): void {
    if (
      unit === null ||
      !this.#view().owns(unit.player()) ||
      this.#queued.has(unit.id())
    ) {
      return;
    }

    this.#queued.add(unit.id());

    this.#dataQueue.update(unit.id(), () =>
      serialiseUnit(this.#dataFilter, unit)
    );
  }

  // Everything of ours on these squares, whose units and cities an action can change by being there: a move into or out
  //  of a city (martial law, a Republic's units abroad), a transport's cargo, a city founded under a stack (#411).
  onTiles(...tiles: (Tile | null)[]): void {
    tiles.forEach((tile) => {
      if (tile === null) {
        return;
      }

      unitRegistryInstance
        .getByTile(tile)
        .forEach((tileUnit) => this.unit(tileUnit));

      this.city(cityRegistryInstance.getByTile(tile));
    });
  }

  // Our cities that have this square among theirs.
  citiesAround(tile: Tile): void {
    tile
      .getSurroundingArea()
      .entries()
      .forEach((areaTile) => {
        const city = cityRegistryInstance.getByTile(areaTile);

        if (
          city !== null &&
          this.#view().owns(city.player()) &&
          city.tiles().entries().includes(tile)
        ) {
          this.city(city);
        }
      });
  }

  // One of the player's keys on its own, as an update of that key (#411): the list of its units or cities when one is
  //  added, which go as refs, as each is sent on its own, or its age when an advance starts a new one (D9), which can
  //  be another owner's in an observer's view, or the whole map's main player's.
  playerKey(
    key: 'cities' | 'era' | 'eraShares' | 'units',
    player: Player = this.#view().primary()
  ): void {
    if (this.#queued.has(`${player.id()} ${key}`)) {
      return;
    }

    this.#queued.add(`${player.id()} ${key}`);

    this.#dataQueue.update(
      player.id(),
      () =>
        serialisePlayerPart(
          this.#dataFilter,
          player,
          additionalDataRegistryInstance
            .getByType(Player)
            .find((additionalData) => additionalData.key() === key)!
            .data(player),
          filterToReferenceAllExcept()
        ),
      key
    );
  }

  /**
   * The player's actions, which can change after every action, as updates of `actions` and `mandatoryActions` rather
   *  than the whole player (#411). What each acts on goes as a ref: units, cities, builds, research, government and
   *  rates are all held by the frontend and sent whenever they change. All but an offer (#1835), which is sent nowhere
   *  else, so goes in full with its action. An action the frontend already holds, one in
   *  the list it was last sent, goes as a ref too: `actions()` makes every one afresh, with a new id, so the one sent
   *  before stands in for it. Nothing goes when the list is as it was, as after most moves. The mandatory ones are
   *  the same objects (`mandatoryActions()` is `actions()` filtered), and are worked out with them: their patch comes
   *  second, and the queue builds patches in order.
   */
  actions(): void {
    let mandatoryActions: ObjectMap | undefined;

    this.#dataQueue.update(
      this.#view().primary().id(),
      () => {
        const held = this.#actions.held,
          // In a scenario's game, without a revolution that would leave nothing to choose (#2353).
          actions = withoutIdleRevolution(
            this.#view().primary().actions(),
            this.#view().primary()
          ).map((action) => held?.get(actionKey(action)) ?? action),
          mandatory = actions.filter(
            (action) => action instanceof MandatoryPlayerAction
          ),
          changed = diffActions(actions, mandatory, this.#actions),
          filter = (object: any) =>
            object instanceof PlayerAction
              ? held !== null && held.get(actionKey(object)) === object
                ? referenceObject(object)
                : object
              : object instanceof PutOffer
              ? object
              : referenceObject(object),
          serialise = (list: PlayerAction[]): ObjectMap => {
            this.#actions.serialising = true;

            try {
              return serialisePlayerPart(
                this.#dataFilter,
                this.#view().primary(),
                list,
                filter
              );
            } finally {
              this.#actions.serialising = false;
            }
          };

        mandatoryActions =
          changed.mandatory === undefined
            ? undefined
            : serialise(changed.mandatory);

        const sent =
          changed.actions === undefined
            ? undefined
            : serialise(changed.actions);

        this.#actions.hold(changed.nextHeld);

        return sent;
      },
      'actions'
    );

    this.#dataQueue.update(
      this.#view().primary().id(),
      () => mandatoryActions,
      'mandatoryActions'
    );
  }

  // The whole player, for an action that changes it broadly: a revolution, a new government, a spaceship launched.
  //  Its cities are refs here: what changes them sends them.
  player(): void {
    this.wholePlayer(filterToReference(PlayerWorld, PlayerTile, Tile, City));
  }

  /**
   * The whole player, but for its actions, which go straight after it (#411): an action the frontend already holds
   *  goes as a ref there, so the hundreds a large game has don't all go again. The player's patch replaces what the
   *  frontend holds of it, actions and all, so they always go, if only as refs, and in the same flush, so that none it
   *  holds is let go of in between.
   */
  wholePlayer(
    localFilter: (object: any) => any,
    type: 'add' | 'update' = 'update'
  ): void {
    const player = this.#view().primary();

    this.playerSent();
    this.#dataQueue[type](player.id(), () => {
      const standIn = this.#view().payload(true),
        filter = this.#dataFilter(localFilter);

      this.#actions.heldKeys = undefined;
      this.#actions.heldMandatory = undefined;

      // As `serialisePlayerPart`: the filter sees what `toPlainObject` is called on first.
      return player.toPlainObject((object: any) =>
        object === player ? standIn : filter(object)
      );
    });

    this.actions();
  }

  // The other civilizations of a view of several (#613), each whole but for the map, which is the view's and the page
  //  has: their cities above all, which it lists (#2022). One patch each: a city sent on its own has its player in it,
  //  and the whole map's refs with them.
  otherMembers(): void {
    const view = this.#view();

    view
      .owners()
      .filter((member) => member !== view.primary())
      .forEach((member) =>
        this.#dataQueue.add(member.id(), () => {
          const filter = this.#dataFilter(
            filterToReference(PlayerWorld, PlayerTile, Tile)
          );

          // Everyone else watched goes on their own, the first as the view has it (`wholePlayer`). As the founder of a
          //  city the member holds now, the first would go again as it is, its own map and all, over the one the page
          //  has, and another with all of their cities.
          return member.toPlainObject((object: any) =>
            object instanceof Player && object !== member && view.owns(object)
              ? referenceObject(object)
              : filter(object)
          );
        })
      );
  }

  // What an action can change of the player's own as a side effect, a hut's gold or advance, a trade route's bonus, a
  //  bribe, cheaply enough to compare before and after each one (#411). `withIncome`, for talks and the player's own actions, adds
  //  what each treasury gains each turn (core-treasury's `Income`), which an agreement made or ended changes on its own:
  //  it reads every city's yields, too dear for each of a unit's orders, whose changes to a city send its treasury with
  //  it (`city`).
  playerState(
    withIncome: boolean = false
  ): Map<PlayerResearch | PlayerTreasury, string> {
    const playerResearch = playerResearchRegistryInstance.getByPlayer(
      this.#view().primary()
    );

    return new Map<PlayerResearch | PlayerTreasury, string>([
      ...playerTreasuryRegistryInstance
        .getByPlayer(this.#view().primary())
        .map((playerTreasury): [PlayerTreasury, string] => [
          playerTreasury,
          withIncome
            ? JSON.stringify([playerTreasury.value(), playerTreasury.income()])
            : String(playerTreasury.value()),
        ]),
      [
        playerResearch,
        JSON.stringify([
          playerResearch.researching()?.name ?? null,
          playerResearch.progress().value(),
          playerResearch.cost().value(),
          playerResearch.complete().length,
        ]),
      ],
    ]);
  }

  // Each of them that has changed since `before`.
  playerStateChanged(
    before: Map<PlayerResearch | PlayerTreasury, string>,
    withIncome: boolean = false
  ): void {
    this.playerState(withIncome).forEach((state, object) => {
      if (before.get(object) !== state) {
        this.playerObject(object);
      }
    });
  }

  // The player's research, trade rates or treasury, once per flush.
  playerObject(
    object: PlayerResearch | PlayerTradeRates | PlayerTreasury
  ): void {
    if (this.#queued.has(object.id())) {
      return;
    }

    this.#queued.add(object.id());

    this.#dataQueue.update(object.id(), () =>
      object.toPlainObject(this.#dataFilter(filterToReference(Player)))
    );
  }

  /**
   * A government's yields reach every city, and every square that yields enough of something to be docked or given a
   *  bonus, so a change of government sends every city and every square whose yields it changed (#488). Most squares
   *  yield the same under the new government as under the old: going into Anarchy from Despotism changes none.
   *
   * `player:government:changed` is raised before the engine forgets the squares' yields, so what each yielded under the
   *  old government is still there to compare with what it yields once the patch is built. A square with none, which
   *  the engine had forgotten already, goes regardless. A square something else in the same flush sends goes in full
   *  from there. A second change in the same flush keeps the yields from before the first, which the frontend holds.
   *
   * A view of several's squares yield what they yield its main player, so another's government changes none of them.
   */
  governmentChanged(player: Player): void {
    if (player !== this.#view().primary()) {
      this.cities(player);

      return;
    }

    this.#view()
      .world()
      .forEach((playerTile) => {
        if (
          this.#queuedTiles.has(playerTile) ||
          this.#governmentTiles.has(playerTile)
        ) {
          return;
        }

        // Worked out now, as the yields themselves could be changed in place before the patch is built.
        let before: string | undefined;

        try {
          const cached = cachedYields(playerTile.tile(), player);

          before = cached === undefined ? undefined : yieldsKey(cached);
        } catch {
          before = undefined;
        }

        this.#governmentTiles.add(playerTile);

        this.#dataQueue.update(playerTile.id(), () => {
          if (this.#queuedTiles.has(playerTile)) {
            return undefined;
          }

          // Anything that goes wrong comparing them sends the square, rather than leaving the frontend's as it was.
          try {
            if (
              before !== undefined &&
              before === yieldsKey(playerTile.yields())
            ) {
              return undefined;
            }
          } catch {
            // Sent in full, below.
          }

          return serialiseTile(this.#dataFilter, playerTile);
        });
      });

    this.cities(player);
  }

  // Holds every flush while `fn` runs, as the action listener does while an action is handled, awaited talks and all,
  //  so the queue keeps accumulating and goes in one patch once it is done (#321).
  async hold<T>(fn: () => Promise<T>): Promise<T> {
    const hold = Symbol('hold');

    this.#holds.add(hold);

    try {
      return await fn();
    } finally {
      this.#holds.delete(hold);
    }
  }

  // The player has gone whole, what the plugins have them sent with it: what was last sent of that on its own says nothing
  //  of what the frontend holds now, so it goes again with the next patch.
  playerSent(): void {
    this.#playerKeysStale = true;
  }

  /**
   * The player's cities have gone in full, as the game's first data: with what their tiles yield them, where they're
   *  sent so.
   */
  citiesSent(): void {
    this.#citiesSentInFull = true;
    this.#shorterAnarchySent = this.#shorterAnarchyNow()?.key ?? null;
    this.#tileYieldsSent ||= sendsTileYields();
  }

  // What the plugins have the player sent of themself, where it isn't as it was last sent: whatever is being sent may be
  //  why, or anything done since the last patch. Where one has changed, what each city is building goes too: whether
  //  it's held back may turn on it (a resource freed by a unit disbanded elsewhere), and nothing
  //  else sends them. Not the cities themselves: the choices haven't changed (#2132). One that can't be worked out is
  //  logged, and the rest are sent.
  // The page's own keys this game has data for (`hostPlayerKeys`), looked for again only when something has been
  //  added to or taken from what the game's objects are sent with: this runs with every patch, and an ordinary game
  //  has none.
  #hostKeysFor = -1;
  #hostKeysFound: string[] = [];
  // Whose each key that says only what they have seen (`SEEN_PLAYER_KEYS`) was last worked out for, with no tile seen
  //  since (`seenTile`): it is as it was sent, and isn't worked out again.
  #seenKeysFor = new Map<string, string>();

  #hostKeys(): string[] {
    const { length } = additionalDataRegistryInstance;

    if (length !== this.#hostKeysFor) {
      this.#hostKeysFor = length;
      this.#seenKeysFor.clear();
      this.#hostKeysFound = hostPlayerKeys(
        additionalDataRegistryInstance.getByType(Player)
      );
    }

    return this.#hostKeysFound;
  }

  #contributedKeys(): void {
    // The plugins' keys, then the page's own where the game has them (`hostPlayerKeys`): a game with neither sends
    //  nothing.
    const contributed = contributedPlayerKeys(),
      host = this.#hostKeys(),
      keys =
        host.length === 0
          ? contributed
          : [...new Set([...contributed, ...host])];

    if (keys.length === 0) {
      return;
    }

    const player = this.#view().primary(),
      provided = additionalDataRegistryInstance.getByType(Player),
      again = this.#playerKeysStale;
    let changed = false;

    this.#playerKeysStale = false;
    keys.forEach((key) => {
      // Nothing seen since it was last worked out for this player, so it is as it was sent.
      if (
        !again &&
        this.#seenKeysFor.get(key) === player.id() &&
        this.#playerKeysSent.has(key)
      ) {
        return;
      }

      try {
        const value = plainData(
            provided
              .find((additionalData) => additionalData.key() === key)
              ?.data(player) ?? null
          ),
          sent = `${player.id()} ${JSON.stringify(value)}`,
          last = this.#playerKeysSent.get(key);

        this.#playerKeysFailed.delete(key);

        if (SEEN_PLAYER_KEYS.has(key) && host.includes(key)) {
          this.#seenKeysFor.set(key, player.id());
        }

        if (last === sent && !again) {
          return;
        }

        // Not the first time, when the cities' builds go as they are with the player or have gone already.
        // Nor for one of the page's own, which no city's build turns on.
        changed ||=
          contributed.includes(key) && last !== undefined && last !== sent;

        this.#playerKeysSent.set(key, sent);
        this.#dataQueue.update(
          player.id(),
          () =>
            serialisePlayerPart(
              this.#dataFilter,
              player,
              value,
              filterToReferenceAllExcept()
            ),
          key
        );
      } catch (error) {
        // Whatever the page has of it may be out of date by the time it can be.
        this.#playerKeysSent.delete(key);
        this.#seenKeysFor.delete(key);

        if (!this.#playerKeysFailed.has(key)) {
          this.#playerKeysFailed.add(key);
          console.error(`The player's ${key} couldn't be sent:`, error);
        }
      }
    });

    if (changed) {
      cityRegistryInstance.getByPlayer(player).forEach((city) => {
        try {
          this.#cityBuildAlone(cityBuildRegistryInstance.getByCity(city));
        } catch {
          // One being founded, with no build yet: it goes whole once it has, and mustn't stop the rest of the patch.
        }
      });
    }
  }

  /**
   * Lets go of every hold, as a turn is handed over or played out: whatever an action still waits for, nothing the
   *  turns after it send is kept back for it.
   */
  releaseHolds(): void {
    this.#holds.clear();
  }

  // From when a plugin's rule changes what a tile yields a city in a game whose rules don't send it (Civ1's): each of
  //  the player's cities goes again, now with what its tiles yield it (`shareTileYields`), as it doesn't by
  //  itself until it next changes. Once for each player, and not before their first data, which has them.
  #tileYields(): void {
    if (!this.#citiesSentInFull || this.#tileYieldsSent || !shareTileYields()) {
      return;
    }

    this.#tileYieldsSent = true;
    this.everyonesCities();
  }

  // The Wonder that shortens the player's Anarchy, as it is now, with a key to compare: `null` for a player with no
  //  government.
  #shorterAnarchyNow(): {
    government: PlayerGovernment;
    key: string;
    value: ShorterAnarchy | null;
  } | null {
    const player = this.#view().primary(),
      [government] = playerGovernmentRegistryInstance.filter(
        (playerGovernment) => playerGovernment.player() === player
      );

    if (government === undefined) {
      return null;
    }

    const value = shorterAnarchyFor(player);

    return {
      government,
      key: `${government.id()} ${JSON.stringify(value)}`,
      value,
    };
  }

  // Sent again when it has changed, as an update of that key of the government alone (#2439): a Wonder's city captured,
  //  handed over or destroyed, or an advance anyone learns that makes it obsolete, sends no government. Compared as each
  //  patch goes, whatever changed it. Not before the player's first data, which has it.
  #shorterAnarchy(): void {
    if (!this.#citiesSentInFull) {
      return;
    }

    const now = this.#shorterAnarchyNow();

    if (now === null || now.key === this.#shorterAnarchySent) {
      return;
    }

    this.#shorterAnarchySent = now.key;
    this.#dataQueue.update(
      now.government.id(),
      () =>
        serialisePlayerPart(
          this.#dataFilter,
          this.#view().primary(),
          now.value,
          filterToReferenceAllExcept()
        ),
      'shorterAnarchy'
    );
  }

  flush(): void {
    if (this.#holds.size > 0) {
      // The queue keeps accumulating, and the listener flushes it all in one go when the action is done.
      return;
    }

    this.flushNow();
  }

  /**
   * Sends what's queued even while another action holds the flushes (#1837), for the answer to an action that's done:
   *  it goes before the page is told so (`actionHandled`), and the other may be waiting on talks the player has open.
   */
  flushNow(): void {
    this.#contributedKeys();
    this.#shorterAnarchy();
    this.#tileYields();

    // Taken out of the queue before it is built, so it is emptied whether it goes or not: kept, what couldn't be sent
    //  would stop every later patch the same way (#470). A patch queued while these are built (by one of their value
    //  functions) stays for the next flush, where it used to be thrown away with them (#877). What was queued is
    //  forgotten only after the build, which reads it (`governmentChanged`), so such a patch's object may be queued
    //  once more before it goes: sent twice, which does no harm.
    try {
      this.#transport.send('gameDataPatch', this.#dataQueue.take());
    } finally {
      this.#queuedTiles.clear();
      this.#governmentTiles.clear();
      this.#queued.clear();
    }
  }
}

export default PlayerPatches;
