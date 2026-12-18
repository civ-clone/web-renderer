import {
  BuildItem,
  City,
  CityBuild,
  CityImprovement,
  Player,
  Specialist,
  SpendCost,
} from '@civ-clone/ui-protocol/types';
import { BuildHold, buildHold } from '../lib/cityTurns';
import { toggleAuto, toggleLock } from '../components/lib/cityBuild';
import CityBuildAvailable from '@civ-clone/ui-protocol/Requests/CityBuildAvailable';
import Transport from '../Transport';
import { canToggleLock } from '../lib/cityKeys';
import { cityName } from '../components/lib/city';
import { unlessRequestFailed } from '../lib/unlessRequestFailed';
import watchCity from '../lib/watchCity';

// A city's screen while it's open, with no page in it (#2184): which city it shows, followed as the game changes and
//  stepped to the next; what the player does there, sent; and what has to be asked first, given to the screen to ask.
//  Two things the screen sends itself, as the parts that show them do: the tiles worked, and what's chosen to build, with
//  its queue (`components/lib/cityBuild`).

/** What the player is asked before gold is spent, or gained for what's sold. */
export type CityQuestion =
  | {
      kind: 'completeProduction';
      build: CityBuild;
      item: BuildItem['item'];
      spendCost: SpendCost;
      treasury: Player['treasuries'][number];
      /** What holds the build back (#959), to say before the gold is spent. */
      hold: BuildHold | null;
    }
  | {
      kind: 'sellImprovement';
      improvement: CityImprovement;
      saleValue: SpendCost;
    };

/** Why the city is to be shown again: it changed, only the player's gold did, or it's another city, stepped to. */
export type CityShown = 'changed' | 'gold' | 'stepped';

/** The screen, as the model needs it. */
export type CityScreenPorts = {
  /** Shows the city as it is now. */
  show(city: City, why: CityShown): void;
  /** The city is no longer the player's, captured or destroyed: the screen closes, and says so (`close`), as it does
   *  however it's closed. */
  lost(): void;
  /** Offers what the city can build, and sends what's chosen: the answer doesn't come back here. */
  chooseBuild(build: CityBuild, available: BuildItem[]): void;
  /** Asks, and calls `yes` if the player agrees. */
  confirm(question: CityQuestion, yes: () => void): void;
  /** Asks for a name, filled with the one it has, and calls `given` with the player's, trimmed: not for an empty one. */
  askName(name: string, given: (name: string) => void): void;
};

const treasuryFor = (
  player: Player,
  { resource }: SpendCost
): Player['treasuries'][number] =>
  // The engine only asks for a yield the player keeps a treasury of.
  player.treasuries.find((treasury) => treasury.yield._ === resource._)!;

/** The step through the player's cities, in the order the engine lists them, wrapping at either end (#678). */
const steppedCity = (cities: City[], city: City, by: number): City => {
  const index = cities.findIndex(({ id }) => id === city.id);

  if (index === -1 || cities.length < 2) {
    return city;
  }

  return cities[(index + by + cities.length) % cities.length]!;
};

export class CityScreenModel {
  // What's asked for now of what the city can build (#484), if anything: an answer to one before it is for nobody.
  #buildsAsked: object | null = null;
  #city: City;
  #closed = false;
  #ports: CityScreenPorts;
  #readOnly: boolean;
  // Whether a specialist has been changed and the city not yet updated with it. Changing one replaces it, so a second
  //  change sent before then would name a specialist the city no longer has, and be lost (#484).
  #specialistChanging = false;
  #transport: Pick<Transport, 'request' | 'send'>;
  #unwatch: (() => void) | null = null;

  /**
   * With `readOnly`, as for a rival's city a Diplomat has investigated (#58), the city stays as it was sent, and nothing
   *  about it can be changed.
   */
  constructor(
    city: City,
    transport: Pick<Transport, 'request' | 'send'>,
    ports: CityScreenPorts,
    { readOnly = false }: { readOnly?: boolean } = {}
  ) {
    this.#city = city;
    this.#transport = transport;
    this.#ports = ports;
    this.#readOnly = readOnly;
  }

  city(): City {
    return this.#city;
  }

  /** Follows the city from now on, once the screen is there to show it. */
  follow(): void {
    if (this.#readOnly || this.#closed) {
      return;
    }

    this.#unwatch?.();
    this.#unwatch = watchCity(this.#city, {
      update: (city, _data, goldOnly) => {
        this.#city = city;
        this.#ports.show(city, goldOnly ? 'gold' : 'changed');

        // The specialists shown now are the city's latest, so they can be changed again: not for the player's gold
        //  alone, which says nothing of them.
        if (!goldOnly) {
          this.#specialistChanging = false;
        }
      },
      close: () => {
        // At once, however long the screen takes to go.
        this.close();
        this.#ports.lost();
      },
    });
  }

  /** The screen has closed: nothing more is shown on it, nor offered once an answer comes. */
  close(): void {
    this.#closed = true;
    this.#buildsAsked = null;
    this.#unwatch?.();
    this.#unwatch = null;
  }

  /**
   * Shows the player's city `by` places along from this one, wrapping at either end (#678). It starts afresh: following
   *  that city, with no specialist change or list of builds of the last one's outstanding.
   */
  step(by: number): void {
    if (this.#readOnly || this.#closed) {
      return;
    }

    // As the page holds them now.
    const city = steppedCity(
      this.#city.player.cities ?? [this.#city],
      this.#city,
      by
    );

    if (city.id === this.#city.id) {
      return;
    }

    this.#unwatch?.();
    this.#unwatch = null;
    this.#city = city;
    this.#buildsAsked = null;
    this.#specialistChanging = false;
    this.#ports.show(city, 'stepped');
    this.follow();
  }

  /** Asks for a name, and sends it to the worker, which decides whether it stands (#676). */
  rename(): void {
    if (this.#readOnly) {
      return;
    }

    const { id } = this.#city,
      // The name as shown, which a translation may have changed: left as it is, it is not a new name.
      shown = cityName(this.#city);

    this.#ports.askName(shown, (name) => {
      if (name === shown) {
        return;
      }

      this.#transport.send('action', {
        name: 'RenameCity',
        id,
        cityName: name,
      });
    });
  }

  async chooseProduction(): Promise<void> {
    // Asked again before the first answer came: one list is enough (#484).
    if (this.#readOnly || this.#closed || this.#buildsAsked !== null) {
      return;
    }

    const asked = (this.#buildsAsked = {});

    let available;

    try {
      available = await this.#transport.request(
        new CityBuildAvailable(this.#city.build.id)
      );
    } catch (error) {
      if (this.#buildsAsked === asked) {
        this.#buildsAsked = null;
      }

      // Not answered: the player has been told, and can ask again (#580).
      unlessRequestFailed(error);

      return;
    }

    // Closed while waiting: the list would open over the map (#484). Or moved on to another city (#678), and perhaps
    //  back: it's no longer what was asked for.
    if (this.#buildsAsked !== asked) {
      return;
    }

    this.#buildsAsked = null;
    this.#ports.chooseBuild(this.#city.build, available);
  }

  changeSpecialist({ id }: Specialist): void {
    if (this.#readOnly || this.#specialistChanging) {
      return;
    }

    this.#specialistChanging = true;
    this.#transport.send('action', { name: 'ChangeSpecialist', id });
  }

  toggleAuto(): void {
    if (!this.#readOnly) {
      toggleAuto(this.#city.build, this.#transport);
    }
  }

  // The production lock on or off (#1815), where it can be.
  toggleLock(): void {
    if (!this.#readOnly && canToggleLock(this.#city)) {
      toggleLock(this.#city.build, this.#transport);
    }
  }

  completeProduction(spendCost: SpendCost): void {
    // The city the question is about, whichever the screen has stepped to by the time it's answered (#678).
    const { build, player } = this.#city;

    if (this.#readOnly || !build.building) {
      return;
    }

    const treasury = treasuryFor(player, spendCost);

    this.#ports.confirm(
      {
        kind: 'completeProduction',
        build,
        item: build.building.item,
        spendCost,
        treasury,
        hold: buildHold(build),
      },
      () =>
        this.#transport.send('action', {
          name: 'CompleteProduction',
          id: build.id,
          treasury: treasury.id,
        })
    );
  }

  sellImprovement(improvement: CityImprovement, saleValue: SpendCost): void {
    if (this.#readOnly) {
      return;
    }

    // As for buying: the city it was asked about (#678).
    const { id, player } = this.#city,
      treasury = treasuryFor(player, saleValue);

    this.#ports.confirm(
      { kind: 'sellImprovement', improvement, saleValue },
      () =>
        this.#transport.send('action', {
          name: 'SellImprovement',
          id,
          improvement: improvement.id,
          treasury: treasury.id,
        })
    );
  }
}

export default CityScreenModel;
