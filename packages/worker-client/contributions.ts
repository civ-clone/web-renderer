// What a plugin adds to the worker client (#1819), beside what every rule set shares and what the set's own worker
//  rules hand in (`setWorkerRules`): its own player actions and what acts on each, its own notices, what another
//  player's city shows of it, and what of a city or a unit only its own player is sent. A UI package's worker entry
//  (`civ-clone.ui.worker` in its `package.json`) calls `contribute` as it is imported, which the worker does for each
//  UI package the game's plugins let in, after the set's worker rules. The single-answer questions (civil disorder,
//  citizens' moods, the rating) stay the set's.

import City from '@civ-clone/core-city/City';
import type { ChoiceMeta } from '@civ-clone/core-client/ChoiceMeta';
import type Player from '@civ-clone/core-player/Player';
import type Game from '@civ-clone/core-game/Game';
import Deal from '@civ-clone/core-deal/Deal';
import type Offer from '@civ-clone/base-diplomacy/Offer';
import type { ActionHandler } from './Client/actions/ActionContext';
// Read when a plugin contributes, never as this is imported: each of these imports this.
import { reservedCityKey } from './UnknownObjects/City';
import { reservedUnitKey } from './UnknownObjects/Unit';
import { sharedActionHandlers } from './Client/handleAction';
import { currentWorkerRules } from './workerRules';
import type { NotificationTable } from './Client/notifications/NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import type UnitImprovement from '@civ-clone/core-unit-improvement/UnitImprovement';
import type Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import Tile from '@civ-clone/core-world/Tile';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import {
  CivilopediaValues,
  isCivilopediaValues,
} from '@civ-clone/ui-protocol/civilopedia';

type PlayerActionType = new (...args: any[]) => PlayerAction;
type UnitActionType = new (...args: any[]) => UnitAction;

/** A value another player's city can show: plain data, copied as it is read (`plainData`), so it can't change until read again. */
export type ForeignValue =
  | string
  | number
  | boolean
  | null
  | ForeignValue[]
  | { [key: string]: ForeignValue };

/**
 * Who another player's city is being sent to, for a field narrowed for each player (`ForeignCityField.forViewer`):
 *  whether they have seen the tile at `x`, `y`, and whether a player is one of theirs.
 */
export type ForeignViewer = {
  seen(x: number, y: number): boolean;
  owns(player: Player): boolean;
};

/**
 * Who is being sent some tiles (`Contribution.tilesChangedBy`): `knowsAs` says whether the copies they're sent are
 *  `player`'s, so say what that player knows. So they are for the player, and for anyone watching through them: the
 *  whole map's watcher, who `owns` nobody, and one watching several players, for the first of them alone.
 */
export type TileViewer = ForeignViewer & {
  knowsAs(player: Player): boolean;
};

/**
 * What another player's city shows of one key: its value, read whenever the player is sent the city, as last seen; or
 *  that, with what each player it's sent to may know of it (`forViewer`), as the value read is shared by every player
 *  the city is sent to. A rival's territory, say, only on the tiles the player has seen.
 */
export type ForeignCityField =
  | ((city: City) => ForeignValue)
  | {
      read: (city: City) => ForeignValue;
      forViewer?: (value: ForeignValue, viewer: ForeignViewer) => ForeignValue;
      /**
       * Whether the value, as read, says something of the tile at `x`, `y`: a player who comes to see that tile is sent
       *  the city again, so what `forViewer` now lets them know of it reaches them without waiting for the city to
       *  change. A rival's territory holding the tile, say.
       */
      onTile?: (value: ForeignValue, x: number, y: number) => boolean;
      /**
       * Engine events after which the value may be another with nothing else about the city having changed, each with
       *  the cities it may be another of, from what the event was raised with: it is read of them again, and every
       *  other player who knows one is sent it. Something that is kept in one city and then another, say.
       */
      changedBy?: readonly ForeignCityChange[];
    };

/** An event, and which cities it changes what others see of (`ForeignCityField.changedBy`). */
export type ForeignCityChange = [
  event: string,
  cities: (...args: any[]) => readonly City[]
];

/** A narrowed field's narrowing, and what says which tiles it's about. */
export type ForeignNarrowing = {
  forViewer: (value: ForeignValue, viewer: ForeignViewer) => ForeignValue;
  onTile?: (value: ForeignValue, x: number, y: number) => boolean;
};

/** What another player's city shows of the plugin, by key. */
export type ForeignCityFields = {
  [key: string]: ForeignCityField;
};

/** How a field's value is read of a city. */
export const foreignReader = (
  field: ForeignCityField
): ((city: City) => ForeignValue) =>
  typeof field === 'function' ? field : field.read;

/** What another player's unit shows of the plugin, by key. */
export type ForeignUnitFields = {
  [key: string]: (unit: Unit) => ForeignValue;
};

/**
 * What another player's unit shows of a plugin (#2060):
 *  - `improvements`: which of the unit's improvements (`UnitImprovement`s) everyone who sees it is sent, its
 *    promotions say, as they are on the map for anyone who sees it. Each goes as one of the player's own units' do:
 *    its id and class names (`_` and `__`), and any keys its class adds, which a promotion has none of, so show only
 *    an improvement whose data everyone may see. Asked of each improvement as the unit is sent; the
 *    plugins' are as one, an improvement any of them shows being shown. Where no plugin names any, the stand-in has
 *    no `improvements` at all, as before.
 *  - `data`: values of the plugin's own, by key (`{ religion: (unit) => … }`, #2383), each plain data (`ForeignValue`),
 *    read and copied as the unit is sent, and the same for everyone who sees it. The unit's own player is sent its own
 *    data instead (an `AdditionalData`), so give that the same key for the page to read either alike.
 *  - `changedBy`: engine events, each raised with a unit first, after which what another player sees of the unit may
 *    have changed with nothing else sending it (a promotion taken where it stands): the unit's tile goes again to
 *    every other player who knows it.
 */
export type ForeignUnit = {
  improvements?: (improvement: UnitImprovement) => boolean;
  data?: ForeignUnitFields;
  changedBy?: readonly string[];
};

/**
 * Whole deals between two people, sent as an offer (#1835) is: the page part puts one together
 *  (`@civ-clone/ui-client/lib/offerDeals`), and the player's order to send it carries what is on it. What may be on one
 *  is the rules' to say (base-diplomacy's `TermOffered`).
 */
export type OfferedDeals = {
  /**
   * The deal `player` is offering `other`, from what their page sent, or null if it isn't one. The page may be anyone's,
   *  so take things of the game's by id from what they could put, never as they're described. A deal they can't give
   *  their side of is refused after.
   */
  deal: (put: unknown, player: Player, other: Player) => Deal | null;
  /**
   * What `player`, who sent it or was sent it, is told is on `offer`: plain data, for the page part to word. Null for one
   *  the page has its own words for, peace alone. It's asked again as the game goes on, and may say more.
   */
  told: (offer: Offer, player: Player) => ForeignValue;
  /**
   * Whom `player` would break an agreement with by `deal`, by civilization, which they're asked about before it's sent.
   *  Nobody, without it.
   */
  breaks?: (deal: Deal, player: Player) => string[];
};

export type Contribution = {
  /**
   * The plugin's own player actions and what acts on each, tried after the shared ones and the set's. What a handler
   *  resolves with says whether the player's turn is over: almost always `false`.
   */
  actionHandlers?: [PlayerActionType, ActionHandler<any>][];
  /**
   * The plugin's player actions about a unit (each one's value), and the unit's order for its own tile that each carries
   *  (#2088): `[[PromotionAvailable, PromoteUnit]]`. While the engine offers the player the action for a unit, and the
   *  unit the order, the page can give it (`openCarriedOrder`, or a notice's `order`) whether or not the unit is active
   *  or has moves left, and the unit is left as it was: an order is otherwise given only to an active unit with moves.
   *  The order is matched by its own class, not a subclass of it.
   */
  unitOrders?: [PlayerActionType, UnitActionType][];
  /** The plugin's own notices, after the shared ones and the set's, in its own order. */
  notifications?: NotificationTable;
  /**
   * The notices its game does without, by their keys (`Unit.defeated`), whoever would have given them: what the map
   *  already shows as it happens, say, in a battle that would otherwise have a notice for every soldier lost. Where only
   *  some of a key's are, a function says of each whether it is: an alliance's end, say, which the plugin tells of itself,
   *  and not a peace's. For a plugin whose game is all its own, as a scenario's is: an add-on beside others leaves them be.
   */
  untold?: readonly (string | ((notice: Notification) => boolean))[];
  /**
   * Its own Civilopedia entries (#1821), asked for each time the Civilopedia is: each class, the kind it's listed under
   *  (a built-in kind, `concept`, or its own), and the classes its page links to. A class that already has an entry
   *  (a unit the plugin's rules make available, say) keeps that one, with these links added.
   */
  civilopedia?: (game: Game) => CivilopediaItem[];
  /**
   * What another player's city shows of it: as last seen, as its size is. And what another player's unit shows of it
   *  (`Unit`), which is otherwise its stand-in (`UnknownUnit`): what it is, where, whose, whether it's aboard and its
   *  hit points.
   */
  foreign?: {
    City?: ForeignCityFields;
    Unit?: ForeignUnit;
  };
  /**
   * What only a city's own player is sent of it: keys of the city's own data (an `AdditionalData` of the plugin's), left
   *  out when the city is sent in full to another player, as a Diplomat's investigation opens it. What the city can buy
   *  with its player's treasure, say.
   *
   * `Unit`: keys of a unit's own data (an `AdditionalData` of the plugin's, such as base-unit-experience's
   *  `experience`), sent only where the unit goes in full: to its own player, and to a watcher of its civilization,
   *  who sees it as its own player does (#613). Another player is sent the unit's stand-in (`UnknownUnit`), which
   *  carries what it is, where, whose, whether it's aboard and its hit points, and of a plugin's data only what one shows (`foreign.Unit.data`), so these
   *  keys never reach them. Naming them makes that a promise the worker keeps, rather than how the stand-in happens
   *  to be built: a key the stand-in sends on purpose (`hitPoints`), or core-unit's `Unit` has, is refused.
   */
  ownerOnly?: {
    City?: readonly string[];
    Unit?: readonly string[];
  };
  /**
   * What the plugin has the player sent of themself: keys of the player's own data (an `AdditionalData` of the plugin's
   *  on `Player`), such as what they have of each resource. Compared with what was last sent as each patch goes, and
   *  sent again if it differs, as what changes it can be anything, done by anyone, with what each of their cities is
   *  building, which may turn on it. So each should be small, plain and quick to work out. Another player is sent a
   *  stand-in, which has none of it; and one watching several players is kept up with the first's alone.
   */
  playerKeys?: readonly string[];
  /**
   * The engine events after which what a player is sent of some tiles has changed, and which tiles those are, for the
   *  player looking (`viewer`): a deposit an advance of theirs shows, say. Each that they know goes again. What differs
   *  from player to player goes in an `AdditionalData` on `PlayerTile`, which is given the player's own copy of the
   *  tile: one on `Tile` is given the tile alone, and sends everyone the same.
   */
  tilesChangedBy?: TileChanges[];
  /**
   * What the plugin's page part can ask (`PluginRequest`), by a name of the plugin's own (`deals:table`), and what
   *  answers it with plain data, now or as a promise. Only the player's own page is answered, never a watcher's. The
   *  answer goes to that player alone, so it must hold nothing they may not know. One that throws is a failed request.
   */
  requests?: { [name: string]: PluginRequestHandler };
  /** Whole deals for people to offer each other. One plugin's alone. */
  offers?: OfferedDeals;
};

/** Who is asking, and what they're being asked. */
export type PluginRequestContext = {
  player: Player;
  /**
   * The question still open on their page that offers the choice with this id, or null. Its choices are the very
   *  objects the answer is taken from.
   */
  asking: (choiceId: string) => ChoiceMeta<any> | null;
  /** Whether it's their turn, handed over to them: the only time an order from their page is heard. */
  isOnTurn: () => boolean;
};

export type PluginRequestHandler = (
  data: any,
  context: PluginRequestContext
) => ForeignValue | Promise<ForeignValue>;

/**
 * An event, the tiles it changes, and whether what the player has there changes too (`ours`): a tile only says which
 *  units and city are on it, so theirs, worn down where they stand, are then sent again in full.
 */
export type TileChanges = [
  event: string,
  tiles: ChangedTiles,
  options?: { ours?: boolean }
];

/** Which tiles have changed for `viewer`, given what the event was raised with. */
export type ChangedTiles = (viewer: TileViewer, ...args: any[]) => Tile[];

/** One of a plugin's Civilopedia entries. */
export type CivilopediaItem = {
  Item: Function & { name: string };
  kind: string;
  links?: (Function & { name: string })[];
  /**
   * Numbers and words its text (`Civilopedia.text.<key>`) is given to interpolate, by name, so text that says what the
   *  plugin's rules do says their numbers as they are: `{{cost, number}}`, which must be given a number, not a word.
   */
  values?: CivilopediaValues;
  /** The key of its text, where it isn't its own: for an entry other rules or add-ons have too, and say other things of. */
  text?: string;
};

const contributed = new Map<string, Contribution>();

// The narrowed fields (`contributedForeignCityNarrowing`), made when first asked for after a change.
let narrowing: ReadonlyMap<string, ForeignNarrowing> | null = null;

// The actions the client acts on by name before any handler is asked (`dispatchAction` in `Client/handleAction.ts`).
const byName = [
  'CarriedOrder',
  'DeclareWar',
  'EndTurn',
  'OpenTalks',
  'ReassignWorkers',
  'RenameCity',
  'RenameUnit',
];

// Whether a handler for `taken` would be found for an action of class `action` before one for `action` itself:
//  dispatch takes the first an action is an instance of, and the page names an action by its class's name.
//  Either way round: a plugin's handler for a class others' actions are instances of would take theirs.
const shadows = (taken: PlayerActionType, action: PlayerActionType): boolean =>
  taken === action ||
  action.prototype instanceof taken ||
  taken.prototype instanceof action ||
  taken.name === action.name;

/**
 * `value` as plain data another player's city can be sent with (#1819): text, finite numbers, true and false, null,
 *  and lists and plain objects of those, copied. Throws for anything else, and for a list or object that holds itself.
 */
export const plainData = (
  value: unknown,
  holding: object[] = []
): ForeignValue => {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return value as ForeignValue;
  }

  // A promise's failure is the plugin's too, and told as such rather than left for the worker to find.
  if (typeof (value as { then?: unknown } | null)?.then === 'function') {
    (value as Promise<unknown>).then(undefined, (error) =>
      console.error('A plugin failed after the fact:', error)
    );
  }

  if (typeof value !== 'object' || holding.includes(value)) {
    throw new TypeError(`${String(value)} isn't plain data.`);
  }

  const prototype = Object.getPrototypeOf(value);

  // Copied item by item into a list of its own: the plugin's list's own methods aren't asked.
  if (prototype === Array.prototype) {
    const list = value as unknown[],
      copy: ForeignValue[] = [];

    for (let index = 0; index < list.length; index++) {
      copy.push(plainData(list[index], [...holding, value]));
    }

    return copy;
  }

  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(
      `A ${prototype?.constructor?.name ?? 'value'} isn't plain data.`
    );
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      // What the page would read as something else: an object's prototype, or a reference to one of the game's.
      if (key === '__proto__' || key === '#ref') {
        throw new TypeError(`'${key}' isn't a key plain data can have.`);
      }

      return [key, plainData(item, [...holding, value])];
    })
  );
};

// What a notice handler may hand back: nothing, a notice, or a list of them.
const told = (result: unknown): boolean =>
  result === null ||
  result instanceof Notification ||
  (Array.isArray(result) &&
    result.every((notice) => notice instanceof Notification));

/**
 * Adds what `name` (the UI package's own name) brings to the worker client, all of it in one call. Refused, leaving
 *  everything as it was: a name that has contributed already, whether a second call of the same package's or another
 *  package's using its name; what isn't a player's action, or one the client acts on by name; an action something
 *  else acts on (the client, the set's worker rules, which are loaded first, or another plugin), or that one of those
 *  would be found for first; a field another player's city has already, or that another plugin shows; and an
 *  owner-only key that every city, or every unit, has already.
 */
export const contribute = (name: string, given: Contribution): void => {
  if (contributed.has(name)) {
    throw new TypeError(
      `${name} has contributed already: a package brings all it adds in one call.`
    );
  }

  // As it is now, checked: what the plugin does with its own objects afterwards changes nothing here.
  const actionHandlers = [...(given.actionHandlers ?? [])].map(
      (entry): [PlayerActionType, ActionHandler<any>] => {
        const [action, handler] = Array.isArray(entry) ? entry : [];

        if (
          typeof action !== 'function' ||
          !(action.prototype instanceof PlayerAction)
        ) {
          throw new TypeError(
            `${name} can only act on a player's action: ${String(
              (action as { name?: string } | undefined)?.name ?? action
            )} isn't one.`
          );
        }

        if (typeof handler !== 'function') {
          throw new TypeError(
            `${name} has nothing to act on ${action.name} with.`
          );
        }

        return [action, handler];
      }
    ),
    unitOrders = [...(given.unitOrders ?? [])].map(
      (entry): [PlayerActionType, UnitActionType] => {
        const [action, order] = Array.isArray(entry) ? entry : [];

        if (
          typeof action !== 'function' ||
          !(action.prototype instanceof PlayerAction) ||
          typeof order !== 'function' ||
          !(order.prototype instanceof UnitAction)
        ) {
          throw new TypeError(
            `${name}'s unit orders must each be a player's action and the unit's action it carries.`
          );
        }

        return [action, order];
      }
    ),
    notifications = [...(given.notifications ?? [])].map(
      (entry): NotificationTable[number] => {
        const [event, handler] = Array.isArray(entry) ? entry : [];

        if (typeof event !== 'string' || typeof handler !== 'function') {
          throw new TypeError(
            `${name}'s notices must each be an event and what tells of it.`
          );
        }

        return [event, handler];
      }
    ),
    untoldKeys = Array.from((given.untold ?? []) as Iterable<unknown>).map(
      (notice): string | ((notice: Notification) => boolean) => {
        if (
          typeof notice !== 'function' &&
          (typeof notice !== 'string' || notice === '')
        ) {
          throw new TypeError(
            `${name}'s untold notices must each be a notice's key, or a function that says which are.`
          );
        }

        return notice as string | ((notice: Notification) => boolean);
      }
    ),
    fields = Object.entries({ ...(given.foreign?.City ?? {}) }),
    foreignUnit: unknown =
      given.foreign?.Unit === undefined ? {} : given.foreign.Unit,
    {
      improvements: sharedImprovements,
      data: unitData,
      changedBy: unitChangedBy,
    } = foreignUnit !== null && typeof foreignUnit === 'object'
      ? (foreignUnit as {
          improvements?: unknown;
          data?: unknown;
          changedBy?: unknown;
        })
      : { improvements: null, data: null, changedBy: null },
    unitFields: [string, unknown][] = Object.entries({
      ...((unitData ?? {}) as object),
    }),
    changedByEvents = Array.isArray(unitChangedBy)
      ? Array.from(unitChangedBy as unknown[])
      : [],
    ownerOnly: unknown = given.ownerOnly?.City ?? [],
    ownerOnlyKeys = Array.isArray(ownerOnly) ? Array.from(ownerOnly) : [],
    ownerOnlyUnit: unknown = given.ownerOnly?.Unit ?? [],
    ownerOnlyUnitKeys = Array.isArray(ownerOnlyUnit)
      ? Array.from(ownerOnlyUnit)
      : [],
    playerKeys: unknown = given.playerKeys ?? [],
    ownPlayerKeys = Array.isArray(playerKeys) ? Array.from(playerKeys) : [],
    tilesChangedBy = [...(given.tilesChangedBy ?? [])].map(
      (entry): TileChanges => {
        const [event, tiles, options] = Array.isArray(entry) ? entry : [];

        if (
          typeof event !== 'string' ||
          event === '' ||
          typeof tiles !== 'function'
        ) {
          throw new TypeError(
            `${name}'s changes to tiles must each be an event and which tiles it changes.`
          );
        }

        return [event, tiles, { ours: options?.ours === true }];
      }
    ),
    civilopedia = given.civilopedia,
    offers = given.offers,
    requests: unknown = given.requests ?? {},
    ownRequests = Object.entries(
      requests !== null && typeof requests === 'object'
        ? requests
        : { '': null }
    ),
    contribution: Contribution = {
      actionHandlers,
      unitOrders,
      notifications,
      untold: Object.freeze(untoldKeys),
      ...(civilopedia === undefined ? {} : { civilopedia }),
      foreign: {
        City: Object.fromEntries(fields),
        Unit: {
          ...(sharedImprovements === undefined
            ? {}
            : {
                improvements: sharedImprovements as ForeignUnit['improvements'],
              }),
          data: Object.freeze(
            Object.fromEntries(unitFields)
          ) as ForeignUnitFields,
          changedBy: Object.freeze(changedByEvents as string[]),
        },
      },
      ownerOnly: {
        City: Object.freeze(ownerOnlyKeys),
        Unit: Object.freeze(ownerOnlyUnitKeys),
      },
      playerKeys: Object.freeze(ownPlayerKeys),
      tilesChangedBy,
      requests: Object.fromEntries(ownRequests),
      ...(offers === undefined ? {} : { offers }),
    },
    others = [...contributed.entries()],
    actions = actionHandlers.map(([action]) => action),
    taken = [
      ...sharedActionHandlers,
      ...(currentWorkerRules()?.actionHandlers ?? []),
      ...others.flatMap(([, other]) => other.actionHandlers ?? []),
    ].map(([action]) => action);

  actions.forEach((action, index) => {
    if (
      byName.includes(action.name) ||
      actions.findIndex((other) => shadows(other, action)) !== index ||
      taken.some((other) => shadows(other, action))
    ) {
      throw new TypeError(
        `${name} can't act on ${action.name}: something else already does.`
      );
    }
  });

  if (
    offers !== undefined &&
    (typeof offers?.deal !== 'function' || typeof offers.told !== 'function')
  ) {
    throw new TypeError(
      `${name}'s offers must say what a deal is, and what a player is told of one.`
    );
  }

  if (
    offers !== undefined &&
    others.some(([, other]) => other.offers !== undefined)
  ) {
    throw new TypeError(
      `${name} can't have deals offered: something else already does.`
    );
  }

  if (civilopedia !== undefined && typeof civilopedia !== 'function') {
    throw new TypeError(
      `${name}'s Civilopedia entries must be a function of the game.`
    );
  }

  ownRequests.forEach(([request, handler]) => {
    if (request === '' || typeof handler !== 'function') {
      throw new TypeError(
        `${name}'s requests must each be a name and what answers it.`
      );
    }

    const owner = others.find(([, other]) =>
      Object.hasOwn(other.requests ?? {}, request)
    );

    if (owner !== undefined) {
      throw new TypeError(
        `${name} can't answer '${request}': ${owner[0]} already does.`
      );
    }
  });

  fields.forEach(([key, valueOf]) => {
    if (reservedCityKey(key)) {
      throw new TypeError(
        `${name} can't show '${key}' on another player's city: the city already has it.`
      );
    }

    const field = valueOf as unknown;

    if (
      typeof field !== 'function' &&
      (field === null ||
        typeof field !== 'object' ||
        typeof (field as { read?: unknown }).read !== 'function')
    ) {
      throw new TypeError(
        `${name} has nothing to read '${key}' of another player's city with.`
      );
    }

    if (
      typeof field === 'object' &&
      ['forViewer', 'onTile'].some(
        (option) =>
          (field as Record<string, unknown>)[option] !== undefined &&
          typeof (field as Record<string, unknown>)[option] !== 'function'
      )
    ) {
      throw new TypeError(
        `${name} can't narrow '${key}' of another player's city for each player with what isn't a function.`
      );
    }

    const changedBy =
      typeof field === 'object'
        ? (field as { changedBy?: unknown }).changedBy
        : undefined;

    if (
      changedBy !== undefined &&
      (!Array.isArray(changedBy) ||
        changedBy.some(
          (change) =>
            !Array.isArray(change) ||
            typeof change[0] !== 'string' ||
            change[0] === '' ||
            typeof change[1] !== 'function'
        ))
    ) {
      throw new TypeError(
        `${name} must give what changes '${key}' of another player's city as events, each with which cities it changes.`
      );
    }

    const owner = others.find(
      ([, other]) => key in (other.foreign?.City ?? {})
    );

    if (owner !== undefined) {
      throw new TypeError(
        `${name} can't show '${key}' on another player's city: ${owner[0]} already does.`
      );
    }
  });

  if (
    foreignUnit === null ||
    typeof foreignUnit !== 'object' ||
    (sharedImprovements !== undefined &&
      typeof sharedImprovements !== 'function')
  ) {
    throw new TypeError(
      `${name} must say which of another player's unit's improvements are shown with a function of each.`
    );
  }

  if (
    unitData !== undefined &&
    (unitData === null ||
      typeof unitData !== 'object' ||
      Array.isArray(unitData))
  ) {
    throw new TypeError(
      `${name} must give what another player's unit shows by key.`
    );
  }

  unitFields.forEach(([key, field]) => {
    if (typeof field !== 'function') {
      throw new TypeError(
        `${name} must give '${key}' of another player's unit with a function of the unit.`
      );
    }

    if (!/^[a-z][A-Za-z0-9]*$/.test(key) || reservedUnitKey(key)) {
      throw new TypeError(
        `${name} can't show '${key}' on another player's unit: it isn't a plain name, or every unit has it.`
      );
    }

    if (ownerOnlyUnitKeys.includes(key)) {
      throw new TypeError(
        `${name} can't both show '${key}' on another player's unit and keep it from them.`
      );
    }

    const other = others.find(
      ([, { foreign, ownerOnly }]) =>
        key in (foreign?.Unit?.data ?? {}) ||
        (ownerOnly?.Unit ?? []).includes(key)
    );

    if (other !== undefined) {
      throw new TypeError(
        `${name} can't show '${key}' on another player's unit: ${other[0]} already shows it, or keeps it from them.`
      );
    }
  });

  if (
    (unitChangedBy !== undefined && !Array.isArray(unitChangedBy)) ||
    changedByEvents.some((event) => typeof event !== 'string' || event === '')
  ) {
    throw new TypeError(
      `${name} must name the events that change what another player sees of a unit.`
    );
  }

  if (
    !Array.isArray(ownerOnly) ||
    ownerOnlyKeys.some((key) => typeof key !== 'string' || key === '')
  ) {
    throw new TypeError(
      `${name} must name what only a city's own player is sent of it.`
    );
  }

  ownerOnlyKeys.forEach((key: string) => {
    // A name a field of the city could have, that it has, as another player's city is sent or in full (its yields, its
    //  tiles): what isn't one can't be among them.
    if (
      /^[a-z][A-Za-z0-9]*$/.test(key) &&
      (reservedCityKey(key) || key in City.prototype)
    ) {
      throw new TypeError(
        `${name} can't keep '${key}' from another player: every city has it.`
      );
    }
  });

  if (
    !Array.isArray(ownerOnlyUnit) ||
    ownerOnlyUnitKeys.some((key) => typeof key !== 'string' || key === '')
  ) {
    throw new TypeError(
      `${name} must name what only a unit's own player is sent of it.`
    );
  }

  ownerOnlyUnitKeys.forEach((key: string) => {
    // What every unit is sent with, or another player's unit is sent with on purpose (its hit points, whether it's
    //  aboard): a plugin can't hide it.
    if (reservedUnitKey(key)) {
      throw new TypeError(
        `${name} can't keep '${key}' from another player: every unit has it.`
      );
    }

    const shower = others.find(
      ([, { foreign }]) => key in (foreign?.Unit?.data ?? {})
    );

    if (shower !== undefined) {
      throw new TypeError(
        `${name} can't keep '${key}' from another player: ${shower[0]} shows it.`
      );
    }
  });

  if (
    !Array.isArray(playerKeys) ||
    ownPlayerKeys.some((key) => typeof key !== 'string' || key === '')
  ) {
    throw new TypeError(`${name} must name what a player is sent of themself.`);
  }

  contributed.set(name, Object.freeze(contribution));
  narrowing = null;
};

/** What every plugin brought, in the order they were loaded. */
export const contributions = (): Contribution[] => [...contributed.values()];

/** Forgets every contribution: for a test that loads more than one game in one process. */
export const clearContributions = (): void => {
  contributed.clear();
  narrowing = null;
};

/** The plugins' own player actions and what acts on each. */
export const contributedActionHandlers = (): [
  PlayerActionType,
  ActionHandler<any>
][] => contributions().flatMap(({ actionHandlers }) => actionHandlers ?? []);

/** The plugins' player actions about a unit, and the order each carries (`Contribution.unitOrders`). */
export const contributedUnitOrders = (): [PlayerActionType, UnitActionType][] =>
  contributions().flatMap(({ unitOrders }) => unitOrders ?? []);

/** Whether a plugin's game does without this notice (`Contribution.untold`). One that can't say doesn't. */
export const isUntold = (notice: Notification): boolean =>
  contributions().some(({ untold }) =>
    untold?.some((which): boolean => {
      if (typeof which === 'string') {
        return which === notice.key();
      }

      try {
        return which(notice) === true;
      } catch (error) {
        console.error(error);

        return false;
      }
    })
  );

/**
 * The plugins' own notices. A plugin's failure to tell one is its own: nothing is told, and the engine goes on as if
 *  the notice had been, as it does for the rest of its listeners.
 */
export const contributedNotifications = (): NotificationTable =>
  contributions().flatMap(({ notifications }) =>
    (notifications ?? []).map(([event, handler]): NotificationTable[number] => [
      event,
      (...args) => {
        try {
          const result = handler(...args);

          if (
            typeof (result as { then?: unknown } | null)?.then === 'function'
          ) {
            (result as unknown as Promise<unknown>).then(undefined, (error) =>
              console.error(`A plugin couldn't tell of '${event}':`, error)
            );
          }

          if (!told(result)) {
            throw new TypeError(
              `It handed back ${String(result)}, which is no notice.`
            );
          }

          return result;
        } catch (error) {
          console.error(`A plugin couldn't tell of '${event}':`, error);

          return null;
        }
      },
    ])
  );

/**
 * The plugins' Civilopedia entries for `game`, in the order the plugins were loaded. A plugin whose entries can't be
 *  read, or aren't entries, is logged and left out, so the rest of the Civilopedia is still sent.
 */
export const contributedCivilopedia = (game: Game): CivilopediaItem[] =>
  [...contributed.entries()].flatMap(([name, { civilopedia }]) => {
    if (civilopedia === undefined) {
      return [];
    }

    try {
      const items = civilopedia(game);

      if (!Array.isArray(items)) {
        throw new TypeError('they are not a list.');
      }

      return items.filter((item): boolean => {
        const fine =
          typeof item?.Item === 'function' &&
          typeof item.kind === 'string' &&
          item.kind !== '' &&
          (item.links === undefined ||
            (Array.isArray(item.links) &&
              item.links.every((link) => typeof link === 'function'))) &&
          (item.values === undefined || isCivilopediaValues(item.values));

        if (!fine) {
          console.error(
            `${name} gave a Civilopedia entry that isn't one:`,
            item
          );
        }

        return fine;
      });
    } catch (error) {
      console.error(`${name}'s Civilopedia entries couldn't be read:`, error);

      return [];
    }
  });

/** What another player's city shows of the plugins, by key. */
export const contributedForeignCityFields = (): ForeignCityFields =>
  Object.assign(
    {},
    ...contributions().map(({ foreign }) => foreign?.City ?? {})
  );

/**
 * What another player's city shows of the plugins narrowed for each player it's sent to, by key: made once for what's
 *  been contributed, the same map until a plugin contributes or the contributions are cleared.
 */
export const contributedForeignCityNarrowing = (): ReadonlyMap<
  string,
  ForeignNarrowing
> =>
  (narrowing ??= new Map(
    Object.entries(contributedForeignCityFields()).flatMap(([key, field]) =>
      typeof field === 'function' || field.forViewer === undefined
        ? []
        : [[key, { forViewer: field.forViewer, onTile: field.onTile }] as const]
    )
  ));

/**
 * Whether another player is sent `improvement` of one of their rival's units (`ForeignUnit.improvements`): when a
 *  plugin shows it. A plugin's failure to say is its own: that improvement isn't shown, and it's logged.
 */
export const shownToOthers = (improvement: UnitImprovement): boolean =>
  [...contributed.entries()].some(([name, { foreign }]) => {
    const shown = foreign?.Unit?.improvements;

    if (shown === undefined) {
      return false;
    }

    try {
      return shown(improvement) === true;
    } catch (error) {
      console.error(
        `${name} couldn't say whether another player sees a unit's ${improvement.constructor.name}:`,
        error
      );

      return false;
    }
  });

/** Whether any plugin shows another player's units' improvements: without one, the stand-in sends none. */
export const showsUnitImprovements = (): boolean =>
  contributions().some(
    ({ foreign }) => foreign?.Unit?.improvements !== undefined
  );

/** What another player's unit shows of the plugins, by key (`ForeignUnit.data`). */
export const contributedForeignUnitFields = (): ForeignUnitFields =>
  Object.assign(
    {},
    ...contributions().map(({ foreign }) => foreign?.Unit?.data ?? {})
  );

/** The engine events after which another player's unit is sent again, of every plugin's (`ForeignUnit.changedBy`). */
export const contributedForeignUnitEvents = (): string[] => [
  ...new Set(
    contributions().flatMap(({ foreign }) => foreign?.Unit?.changedBy ?? [])
  ),
];

/**
 * What changes what another player's city shows, of every plugin's (`ForeignCityField.changedBy`). A plugin's failure to
 *  say which cities is its own: none go again, and it's logged.
 */
export const contributedForeignCityChanges = (): ForeignCityChange[] =>
  Object.entries(contributedForeignCityFields()).flatMap(([key, field]) =>
    (typeof field === 'function' ? [] : field.changedBy ?? []).map(
      ([event, cities]): ForeignCityChange => [
        event,
        (...args) => {
          try {
            return [...cities(...args)].filter((city) => city instanceof City);
          } catch (error) {
            console.error(
              `A plugin couldn't say of which cities '${event}' changes '${key}':`,
              error
            );

            return [];
          }
        },
      ]
    )
  );

/** What only a city's own player is sent of it, of every plugin's. */
export const contributedOwnerOnlyCityKeys = (): string[] => [
  ...new Set(contributions().flatMap(({ ownerOnly }) => ownerOnly?.City ?? [])),
];

/**
 * What only a unit's own player is sent of it, of every plugin's (`Contribution.ownerOnly.Unit`): declared, and kept
 *  from other players because the stand-in they're sent (`UnknownUnit`) reads only what a plugin shows of a unit
 *  (`foreign.Unit`), which `contribute` refuses a key of these for.
 */
export const contributedOwnerOnlyUnitKeys = (): string[] => [
  ...new Set(contributions().flatMap(({ ownerOnly }) => ownerOnly?.Unit ?? [])),
];

/** What the plugins have a player sent of themself, by key (`Contribution.playerKeys`). */
export const contributedPlayerKeys = (): string[] => [
  ...new Set(contributions().flatMap(({ playerKeys }) => playerKeys ?? [])),
];

/**
 * The plugins' events that change what a player is sent of some tiles (`Contribution.tilesChangedBy`). A plugin's failure
 *  to say which is its own: none go again, and it's logged.
 */
export const contributedTileChanges = (): Required<TileChanges>[] =>
  [...contributed.entries()].flatMap(([name, { tilesChangedBy }]) =>
    (tilesChangedBy ?? []).map(
      ([event, tiles, options = {}]): Required<TileChanges> => [
        event,
        (viewer, ...args) => {
          try {
            return [...tiles(viewer, ...args)].filter(
              (tile) => tile instanceof Tile
            );
          } catch (error) {
            console.error(
              `${name} couldn't say which tiles '${event}' changes:`,
              error
            );

            return [];
          }
        },
        options,
      ]
    )
  );

const offeredDeals = (): OfferedDeals | undefined =>
  contributions().find(({ offers }) => offers !== undefined)?.offers;

/** Whether a plugin has people offer each other whole deals. */
export const offersDeals = (): boolean => offeredDeals() !== undefined;

/** The deal `player`'s page is offering `other`, or null if it isn't one: what it sent may be anything. */
export const contributedDeal = (
  put: unknown,
  player: Player,
  other: Player
): Deal | null => {
  try {
    const deal = offeredDeals()?.deal(put, player, other) ?? null;

    if (
      deal !== null &&
      !(deal instanceof Deal && deal.by() === player && deal.other() === other)
    ) {
      throw new TypeError('It isn’t a deal between the two.');
    }

    return deal;
  } catch (error) {
    console.error("A plugin couldn't make a deal of an offer:", error);

    return null;
  }
};

// The offers a plugin failed to describe, each reported once: they're asked about each time the player is sent anything.
const untold = new WeakSet<Offer>();

/** What `player` is told is on `offer`, as a copy, or null for what the page words itself. */
export const contributedDealTold = (
  offer: Offer,
  player: Player
): ForeignValue => {
  try {
    return plainData(offeredDeals()?.told(offer, player) ?? null);
  } catch (error) {
    if (!untold.has(offer)) {
      untold.add(offer);
      console.error("A plugin couldn't say what is on an offer:", error);
    }

    return null;
  }
};

// Whether a plugin has failed to say so, which is reported once: it's asked of everybody's row in a report.
let breaksFailed = false;

/** Whom `player` would break an agreement with by `deal`, by civilization. */
export const contributedBreaks = (deal: Deal, player: Player): string[] => {
  try {
    return [...(offeredDeals()?.breaks?.(deal, player) ?? [])].map(String);
  } catch (error) {
    if (!breaksFailed) {
      breaksFailed = true;
      console.error("A plugin couldn't say what a deal breaks:", error);
    }

    return [];
  }
};

/**
 * Answers what a plugin's page part asks, by name, with a copy of the plain data its worker part gives. Throws for a name
 *  nobody answers, what isn't plain data, and whatever the plugin throws.
 */
export const answerPluginRequest = (
  name: string,
  data: unknown,
  context: PluginRequestContext
): ForeignValue | Promise<ForeignValue> => {
  const handler = contributions()
    .map(({ requests }) =>
      Object.hasOwn(requests ?? {}, name) ? requests![name] : undefined
    )
    .find((one) => one !== undefined);

  if (handler === undefined) {
    throw new TypeError(`No plugin answers '${name}'.`);
  }

  const answer = handler(data, context);

  return answer instanceof Promise
    ? answer.then((value) => plainData(value))
    : plainData(answer);
};

export default contribute;
