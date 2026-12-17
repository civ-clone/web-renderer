import { City, Player } from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import i18next, { TOptions, t } from 'i18next';
import {
  BuildOutlook,
  buildOutlook,
  buildTurnsOrder,
} from '@civ-clone/ui-client/lib/cityTurns';
import {
  getLabelForBuildable,
  heldText,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import { turnsText } from '@civ-clone/ui-city/components/lib/cityYields';
import DataChanges, {
  instance as dataChanges,
} from '@civ-clone/ui-client/lib/DataChanges';
import watchPlayer, {
  rowIdsOf,
} from '@civ-clone/ui-reports/components/lib/watchPlayer';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';

// Every string here is set as text, not markup, so i18next's HTML escaping would show a name with `&` or `'` in it as
//  `&amp;` or `&#39;` (#704).
const text = (key: string, options: TOptions = {}): string =>
  t(key, { ...options, interpolation: { escapeValue: false } });

// The rows shown before "Show all".
export const citiesShown = 5;

type CityRow = {
  city: City;
  // `null` with nothing to build: otherwise its turns, and what holds it back (#959).
  build: BuildOutlook | null;
  disorder: boolean;
  starving: boolean;
};

// Nothing to build first, then the soonest done. A build waiting now (#959) comes after those, and one that never
//  finishes (no production to spare: 0 turns, as `turnsLeft` says `Never`) last. The sort is stable, so cities
//  otherwise keep the player's order.
const sortKey = ({ build }: CityRow): number =>
  build === null ? -1 : buildTurnsOrder(build);

// What a row says in place of its turns: a build waiting now has a marker, the words it stands for, said too.
const turnsShown = (build: BuildOutlook): string =>
  build.hold?.now ? heldText(build.hold) : turnsText(build.turns);

export const cityRows = (
  player: Player,
  cities: City[] = player.cities
): CityRow[] => {
  // The engine's own signal, the cities it asks the player to deal with (#274), not a rule worked out here. It asks
  //  nothing of this page for another civilization watched with them (#2022), whose cities say so themselves.
  const disorder = new Set(
    player.actions
      .filter((action) => action._ === 'CivilDisorder')
      .map((action) => (action.value as City).id)
  );

  return cities
    .map((city) => ({
      city,
      build: city.build.building ? buildOutlook(city) : null,
      disorder:
        disorder.has(city.id) ||
        (city.player.id !== player.id && city.civilDisorderDeclared === true),
      // Short of food, as the city screen's growth counts it: its food after upkeep comes to less than nothing.
      starving: reduceKnownYield(city.yields, 'Food') < 0,
    }))
    .sort((a, b) => sortKey(a) - sortKey(b));
};

// Everything a row shows, and the language it's said in: two lists with the same one look the same.
const shown = (rows: CityRow[], showAll: boolean): string =>
  JSON.stringify([
    i18next.language,
    showAll,
    rows.length,
    ...(showAll ? rows : rows.slice(0, citiesShown)).map(
      ({ city, build, disorder, starving }) => [
        city.id,
        cityName(city),
        build === null ? null : getLabelForBuildable(city.build.building),
        build === null ? null : turnsShown(build),
        disorder,
        starving,
      ]
    ),
  ]);

const flag = (className: string, label: string): HTMLElement => {
  const element = s(`<span class="flag ${className}"></span>`);

  element.textContent = label;

  return element;
};

/**
 * The player's cities in the sidebar (#700): what each is building and how many turns are left, the soonest first, and
 *  those with nothing to build before them. A city in disorder or starving is flagged. Five at first, the rest behind
 *  "Show all". A row opens its city.
 *
 * It follows the cities, their builds and their growth through `DataChanges` (#344), as the reports do, rather than
 *  being rebuilt every render. Most of what wakes it changes nothing it shows (a unit moving beside a city has the
 *  city sent again), so it is drawn again only when a row would read differently (#851).
 */
export class CitiesList extends Element {
  #citiesOf: (player: Player) => City[];
  #player: Player;
  #portal: Pick<MapPortal, 'openCity'>;
  // What the list last drew, as `shown` says it.
  #shown: string | null = null;
  #showAll = false;
  #unwatch: () => void;

  constructor(
    element: HTMLElement,
    player: Player,
    portal: Pick<MapPortal, 'openCity'>,
    changes: DataChanges = dataChanges,
    // The player's own, unless a watcher sees several civilizations' (`watchedCities`, #2022).
    citiesOf: (player: Player) => City[] = (player) => player.cities
  ) {
    super(element);

    this.#citiesOf = citiesOf;
    this.#player = player;
    this.#portal = portal;
    this.#unwatch = watchPlayer(
      player,
      (player) => rowIdsOf(citiesOf(player)),
      (player) => {
        this.#player = player;

        this.build();
      },
      changes
    );

    this.build();
  }

  build(): void {
    // The row the keyboard is on, to put it back there once the list is rebuilt.
    const focused = (
        this.element().contains(document.activeElement)
          ? (document.activeElement as HTMLElement)
          : null
      )?.dataset.city,
      rows = cityRows(this.#player, this.#citiesOf(this.#player)),
      shownNow = shown(rows, this.#showAll);

    if (shownNow === this.#shown) {
      return;
    }

    this.#shown = shownNow;

    this.empty();

    if (rows.length === 0) {
      const empty = s('<p class="empty"></p>');

      empty.textContent = text('CitiesList.empty');

      this.append(empty);

      return;
    }

    const list = s('<ul class="cities-list"></ul>');

    list.append(
      ...(this.#showAll ? rows : rows.slice(0, citiesShown)).map((row) =>
        this.#row(row)
      )
    );

    this.append(list);

    if (focused) {
      Array.from(list.querySelectorAll<HTMLElement>('[data-city]'))
        .find((row) => row.dataset.city === focused)
        ?.focus();
    }

    if (rows.length > citiesShown) {
      const more = s<HTMLButtonElement>(
        '<button type="button" class="btn-bare show-all"></button>'
      );

      more.textContent = text(
        this.#showAll ? 'CitiesList.show-fewer' : 'CitiesList.show-all',
        { count: rows.length }
      );
      more.setAttribute('aria-expanded', this.#showAll ? 'true' : 'false');
      more.addEventListener('click', () => {
        this.#showAll = !this.#showAll;

        this.build();

        // Rebuilt, so the button the keyboard was on is a new one.
        (
          this.element().querySelector('.show-all') as HTMLElement | null
        )?.focus();
      });

      this.append(more);
    }
  }

  dispose(): void {
    this.#unwatch();
  }

  #row({ city, build, disorder, starving }: CityRow): HTMLElement {
    const item = s('<li></li>'),
      button = s<HTMLButtonElement>(
        '<button type="button" class="btn-bare city-row"><span class="name"></span><span class="build"><span class="item"></span><span class="turns"></span></span></button>'
      );

    button.dataset.city = city.id;
    button.querySelector('.name')!.textContent = cityName(city);

    if (build === null) {
      button.classList.add('no-build');
      const build = button.querySelector('.build')!;

      build.textContent = '';
      build.append(flag('no-build', text('CitiesList.no-build')));
    } else {
      button.querySelector('.item')!.textContent = getLabelForBuildable(
        city.build.building
      );
      const turns = button.querySelector<HTMLElement>('.turns')!;

      if (build.hold?.now) {
        // Only a mark fits (#959): the hold glyph (#970), with the words as its tooltip, and what a screen reader says.
        const words = heldText(build.hold),
          said = s('<span class="visually-hidden"></span>');

        said.textContent = words;
        turns.title = words;
        turns.append(s(glyph('hold')), said);
      } else {
        turns.textContent = turnsText(build.turns);
      }
    }

    if (disorder || starving) {
      const flags = s('<span class="flags"></span>');

      if (disorder) {
        button.classList.add('disorder');
        flags.append(flag('disorder', text('CitiesList.disorder')));
      }

      if (starving) {
        button.classList.add('starving');
        flags.append(flag('starving', text('CitiesList.starving')));
      }

      button.append(flags);
    }

    // The city as the page holds it when the row is clicked: the row can outlast the object it was drawn from.
    button.addEventListener('click', () =>
      this.#portal.openCity(
        this.#citiesOf(this.#player).find(({ id }) => id === city.id) ?? city
      )
    );

    item.append(button);

    return item;
  }
}

export default CitiesList;
