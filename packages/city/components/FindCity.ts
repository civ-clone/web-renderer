import ChoiceWindow, {
  ChoiceRow,
} from '@civ-clone/ui-component-choice-window/ChoiceWindow';
import { City, Tile } from '@civ-clone/ui-protocol/types';
import { KnownCity } from '@civ-clone/ui-client/lib/findCity';
import { OpenedFindCity } from '@civ-clone/ui-client/lib/gameWindows';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import {
  cityStateColour,
  isCityState,
} from '@civ-clone/ui-protocol/lib/cityState';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';
import { s } from '@dom111/element';
import { t } from 'i18next';

// Find City (#346) as a list that can be typed in, for the interface's `gameWindows` slot, in either interface: the classic
//  one has none of its own.

const swatch = (city: City): Node => {
  const element = s<HTMLElement>(
      '<span class="ui-civ-swatch" aria-hidden="true"></span>'
    ),
    [first, second] = playerColours(city.player);

  // Every civilization has at least one colour.
  element.style.setProperty('--swatch-first', first!);
  element.style.setProperty('--swatch-second', second ?? first!);

  // Ringed in black, a city state's (#2299).
  if (isCityState(city.player)) {
    element.classList.add('city-state');
    element.style.setProperty('--swatch-ring', cityStateColour);
  }

  return element;
};

/** A row for each city, the owner under its name so that two cities of one name can be told apart. */
export const findCityRows = (cities: KnownCity[]): ChoiceRow[] =>
  cities.map(
    ({ city, tile }): ChoiceRow => ({
      value: tile.id,
      label: cityName(city),
      sprite: () => swatch(city),
      meta: t('Generic.civilization-name.nation-start', {
        civilization: city.player.civilization._,
      }),
      facts: [
        {
          label: t('ReportTable.CityStatus.size'),
          value: t('City.size', { size: city.growth.size }),
        },
      ],
      primary: t('Actions.ShowOnMap.label'),
    })
  );

export const findCityWindow = (
  cities: KnownCity[],
  show: (tile: Tile) => void
): ChoiceWindow & OpenedFindCity => {
  const window = new ChoiceWindow(
    t('FindCity.title'),
    findCityRows(cities),
    (id) => {
      const found = cities.find(({ tile }) => tile.id === id);

      if (found) {
        show(found.tile);
      }
    },
    {
      autoChooseSingle: false,
      classes: ['find-city'],
      intro:
        cities.length === 0 ? s(`<p>${t('FindCity.no-cities')}</p>`) : null,
      // Over everything: a click on the page would take the focus, and the keys meant for the list, to the game.
      modal: true,
      typeAhead: true,
    }
  );

  return Object.assign(window, { focus: (): void => window.focusFilter() });
};

export default findCityWindow;
