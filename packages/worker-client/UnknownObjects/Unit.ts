import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import CoreUnit from '@civ-clone/core-unit/Unit';
import DataObject from '@civ-clone/core-data-object/DataObject';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import UnitImprovement from '@civ-clone/core-unit-improvement/UnitImprovement';
import { isAboard } from '../AdditionalData/aboard';
// Read when a stand-in is made, never as this is imported: contributions imports this.
import {
  ForeignValue,
  contributedForeignUnitFields,
  plainData,
  showsUnitImprovements,
  shownToOthers,
} from '../contributions';

// What another player's unit shows of its own, besides what it is, where and whose: its hit points, where the rules
//  give units them (Civ2, M2b), as a damaged unit's bar is on the map for anyone who sees it. Read from the unit as
//  each payload is made. Not sent where the rules register none, so a Civ1 unit's stand-in is as it was. Nothing else
//  of the unit's own data, but what a plugin shows of it (`foreign.Unit.data`): what a plugin names as only its own player's (`ownerOnly.Unit`, its
//  experience, say) is never read here.
const hitPointsData = (unit: CoreUnit) =>
  additionalDataRegistryInstance
    .getByType(unit.sourceClass())
    .find((additionalData) => additionalData.key() === 'hitPoints');

// The plugins' fields that couldn't be said (`foreign.Unit.data`), each logged once.
const failedFields = new WeakSet<Function>();

export class Unit extends DataObject {
  #_: string;
  #tile: Tile;
  #player: Player;
  #unit: CoreUnit | null;

  constructor(
    name: string,
    tile: Tile,
    player: Player,
    unit: CoreUnit | null = null
  ) {
    super();

    this.#_ = name;
    this.#tile = tile;
    this.#player = player;
    this.#unit = unit;

    this.addKey('_', 'tile', 'player');

    if (unit !== null) {
      this.addKey('aboard');
    }

    if (unit !== null && hitPointsData(unit) !== undefined) {
      this.addKey('hitPoints');
    }

    // Only where a plugin shows some (#2060): an unticked game's stand-in is as it was.
    if (unit !== null && showsUnitImprovements()) {
      this.addKey('improvements');
    }

    if (unit !== null) {
      this.#contribute(unit);
    }
  }

  // Each key a plugin shows everyone who sees the unit (`foreign.Unit.data`, #2383: its religion, say), as a key of its
  //  own, read as each payload is made. A plugin's failure to say is its own: the key is null, and the unit is sent.
  #contribute(unit: CoreUnit): void {
    Object.entries(contributedForeignUnitFields()).forEach(([key, field]) => {
      Object.defineProperty(this, key, {
        value: (): ForeignValue => {
          try {
            return plainData(field(unit));
          } catch (error) {
            // Said once for each key, as it's asked of every unit in every payload.
            if (!failedFields.has(field)) {
              failedFields.add(field);
              console.error(
                `A plugin couldn't say what '${key}' another player's unit shows:`,
                error
              );
            }

            return null;
          }
        },
      });
      // A key `keys()` can't know of: no plugin's field is in the class's type.
      this.addKey(key as keyof this);
    });
  }

  // The unit's improvements a plugin shows everyone who sees it (its promotions, say), read as each payload is made.
  improvements(): UnitImprovement[] {
    return this.#unit === null
      ? []
      : defaultGame.unitImprovements
          .getByUnit(this.#unit)
          .filter((improvement) => shownToOthers(improvement));
  }

  static fromUnit(unit: CoreUnit): Unit {
    return new Unit(unit.constructor.name, unit.tile(), unit.player(), unit);
  }

  // What it is now: a unit upgraded in place (M2c) is its new type.
  _(): string {
    return this.#unit?.constructor.name ?? this.#_;
  }

  // Whether it's aboard a ship (or other transport) at sea, so the maps show the ship rather than it (#1962): `true`,
  //  not the ship's id, as the ship's stand-in has an id of its own. Not in port, where it would tell which of another
  //  player's units are loaded, ready to sail.
  aboard(): true | null {
    const unit = this.#unit;

    return unit !== null &&
      unit.tile().isWater() &&
      defaultGame.cities.getByTile(unit.tile()) === null &&
      isAboard(unit)
      ? true
      : null;
  }

  hitPoints(): unknown {
    return this.#unit === null
      ? null
      : hitPointsData(this.#unit)?.data(this.#unit) ?? null;
  }

  // Whose it is now: one bribed, captured or given away is its new owner's, on everybody's map.
  player(): Player {
    return this.#unit?.player() ?? this.#player;
  }

  tile(): Tile {
    return this.#tile;
  }
}

/**
 * Whether `key` is one a plugin can't keep from another player (`ownerOnly.Unit`), nor show them as a value of its own
 *  (`foreign.Unit.data`): what this stand-in sends of every
 *  unit (what it is, where, whose, whether it's aboard, its hit points), and what core-unit's `Unit` has, its methods
 *  and fields, and the worker's own data for it (its actions). A rule set's own unit data (Civ2's `firepower`) isn't
 *  known here: it never reaches another player either, as the stand-in reads only what a plugin names.
 */
export const reservedUnitKey = (key: string): boolean =>
  key in CoreUnit.prototype ||
  [
    '_',
    '__',
    'id',
    'improvements',
    'actions',
    'actionsForNeighbours',
    'actionTargets',
    'undiscoveredTargets',
    'targetChoices',
    ...Object.getOwnPropertyNames(Unit.prototype),
    ...Object.getOwnPropertyNames(CoreUnit.prototype),
    ...Object.getOwnPropertyNames(DataObject.prototype),
    ...Object.getOwnPropertyNames(Object.prototype),
  ].includes(key);

export default Unit;
