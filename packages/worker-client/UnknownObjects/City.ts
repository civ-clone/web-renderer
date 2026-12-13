import CoreCity from '@civ-clone/core-city/City';
import DataObject from '@civ-clone/core-data-object/DataObject';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import { workerRules } from '../workerRules';
import {
  ForeignValue,
  contributedForeignCityFields,
  foreignReader,
  plainData,
} from '../contributions';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';

export class City extends DataObject {
  #civilDisorderDeclared: boolean;
  #name: string;
  #originalPlayer: Player;
  #player: Player;
  #growth: {
    size: number;
  } = {
    size: 0,
  };
  #tile: Tile;
  // How the city is drawn, under rules that say (M2c, Civ2's era rows), as last seen.
  #style: object | null = null;
  // Whether it's drawn walled, under rules that say (#688), as last seen: v474.05 reads the walls as they are now, which
  //  tells the player of walls built since they last saw it.
  #walled: boolean | null = null;
  // What the plugins show of it (#1819), by key: read when its size is (when it's seen, and when rules that draw a
  //  city's style or walls redraw a rival's), never as it is sent.
  #contributed = new Map<string, ForeignValue>();

  constructor(
    name: string,
    tile: Tile,
    player: Player,
    size: number,
    originalPlayer: Player = player,
    civilDisorderDeclared: boolean = false
  ) {
    super();

    this.#civilDisorderDeclared = civilDisorderDeclared;
    this.#name = name;
    this.#originalPlayer = originalPlayer;
    this.#player = player;
    this.#growth.size = size;
    this.#tile = tile;

    // `originalPlayer` is the founder, which is whose list the city's name comes from (`Generic.city-name`). Without
    //  it, any string naming another player's city showed the raw `{{city.originalPlayer.civilization._}}` (#2).
    // `civilDisorderDeclared` lets the map show a rival's city in disorder, as v474.05 does for any city it draws, as it
    //  does for your own (#265).
    this.addKey(
      '_',
      'civilDisorderDeclared',
      'growth',
      'name',
      'originalPlayer',
      'player',
      'tile'
    );
  }

  // Under rules that say how a city is drawn (M2c), and only then, so a Civ1 rival's city goes as it always has.
  #setStyle(city: CoreCity): void {
    const styleOf = workerRules().cityStyle;

    if (styleOf === undefined) {
      return;
    }

    if (this.#style === null) {
      this.addKey('style');
    }

    this.#style = styleOf(city);
  }

  style(): object | null {
    return this.#style;
  }

  // Under rules that say whether a city is walled (#688), and only then.
  #setWalled(city: CoreCity): void {
    const walledOf = workerRules().walled;

    if (walledOf === undefined) {
      return;
    }

    if (this.#walled === null) {
      this.addKey('walled');
    }

    this.#walled = walledOf(city);
  }

  walled(): boolean | null {
    return this.#walled;
  }

  // Each key a plugin shows (#1819), as a key of its own, read as its size is, and copied as plain data, so that it stays as it was
  //  when read until it is read again. `contribute` has refused a key the city has already. A plugin's failure to say
  //  is its own: the field shows what it last did (nothing, the first time), and the city goes on being sent.
  #setContributed(city: CoreCity): void {
    Object.entries(contributedForeignCityFields()).forEach(([key, field]) => {
      let value: ForeignValue = this.#contributed.get(key) ?? null;

      try {
        value = plainData(foreignReader(field)(city));
      } catch (error) {
        console.error(
          `A plugin couldn't say what '${key}' another player's city shows:`,
          error
        );
      }

      if (!this.#contributed.has(key)) {
        Object.defineProperty(this, key, {
          value: (): ForeignValue | undefined => this.#contributed.get(key),
        });
        // A key of its own, which `keys()` can't know of: no plugin's field is in the class's type.
        this.addKey(key as keyof this);
      }

      this.#contributed.set(key, value);
    });
  }

  static fromCity(city: CoreCity): City {
    const cityGrowth = cityGrowthRegistryInstance.getByCity(city);

    const unknownCity = new City(
      city.name(),
      city.tile(),
      city.player(),
      cityGrowth.size(),
      city.originalPlayer(),
      workerRules().civilDisorder(city)
    );

    unknownCity.#setStyle(city);
    unknownCity.#setWalled(city);
    unknownCity.#setContributed(city);

    return unknownCity;
  }

  _(): string {
    return 'City';
  }

  name(): string {
    return this.#name;
  }

  originalPlayer(): Player {
    return this.#originalPlayer;
  }

  player(): Player {
    return this.#player;
  }

  civilDisorderDeclared(): boolean {
    return this.#civilDisorderDeclared;
  }

  growth(): {
    size: number;
  } {
    return this.#growth;
  }

  tile(): Tile {
    return this.#tile;
  }

  update(city: CoreCity): void {
    const cityGrowth = cityGrowthRegistryInstance.getByCity(city);

    this.#name = city.name();
    this.#player = city.player();
    this.#growth.size = cityGrowth.size();
    this.#civilDisorderDeclared = workerRules().civilDisorder(city);
    this.#setStyle(city);
    this.#setWalled(city);
    this.#setContributed(city);
  }
}

/**
 * Whether a plugin can show `key` on another player's city (#1819): a plain name, starting with a lower-case letter, so
 *  never a data object's own field (`_keys`, `_id`) nor what a city is sent as (`_`, `__`), and none the city has of
 *  its own or may, nor an object's.
 */
export const reservedCityKey = (key: string): boolean =>
  !/^[a-z][A-Za-z0-9]*$/.test(key) ||
  [
    'civilDisorderDeclared',
    'growth',
    'originalPlayer',
    'style',
    'walled',
    'addKey',
    'allTransient',
    'id',
    'keys',
    'sourceClass',
    'stateKeys',
    'toPlainObject',
    ...Object.getOwnPropertyNames(City.prototype),
    ...Object.getOwnPropertyNames(DataObject.prototype),
    ...Object.getOwnPropertyNames(Object.prototype),
  ].includes(key);

export default City;
