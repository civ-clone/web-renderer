import { City as CityData, Player } from '@civ-clone/ui-protocol/types';
import ReportTable from '@civ-clone/ui-component-report-table/ReportTable';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import TopCities from '@civ-clone/ui-protocol/Requests/TopCities';
import { TopCitiesRow } from '@civ-clone/ui-protocol/reports';
import Transport from '@civ-clone/ui-client/Transport';
import Window from '@civ-clone/ui-component-window/Window';
import { viewCityText } from '@civ-clone/ui-client/components/lib/city';
import { renderCitizenCounts } from '@civ-clone/ui-city/components/lib/cityYields';
import {
  reportCityName,
  reportOwnerName,
  wonderName,
} from '@civ-clone/ui-client/lib/names';
import { nationCell } from './lib/nationCell';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { gameLacks } from '@civ-clone/ui-client/lib/gameLacks';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';

// Up to ten rather than Civ1's five (#124): there are fewer early in the game.
const limit = 10;

/**
 * One of your own cities, by its name and its founder (a report's rows carry no ids: a city you haven't seen can't be
 *  matched to anything). Two of yours with the same name and founder are told apart by `size`, when it's given; when
 *  that doesn't settle it, there's no match rather than a guess.
 */
export const ownCityNamed = (
  named: { name: string; civilization: string },
  player: Player,
  size: number | null = null
): CityData | null => {
  const found = player.cities.filter(
      (city) =>
        city.name === named.name &&
        city.originalPlayer.civilization._ === named.civilization
    ),
    candidates =
      found.length > 1 && size !== null
        ? found.filter((city) => city.growth.size === size)
        : found;

  return candidates.length === 1 ? candidates[0]! : null;
};

/** One of your own cities, for a row, and only when you own it (see `ownCityNamed`). */
export const ownCity = (row: TopCitiesRow, player: Player): CityData | null =>
  row.city === null || row.owner?.civilization !== player.civilization._
    ? null
    : ownCityNamed(row.city, player, row.size);

/**
 * Top Cities in the World (F8) under the new interface (#744): the ten best cities by Civ1's reckoning, with their
 *  owners, citizens and wonders, and a View button for your own.
 */
export class TopCitiesTable extends Window {
  #empty: HTMLElement = s(
    `<p class="ui-report-note" hidden>${t('TopCitiesReport.empty')}</p>`
  );
  #player: Player;
  #table: ReportTable<TopCitiesRow>;
  #transport: Transport;

  constructor(player: Player, portal: MapPortal, transport: Transport) {
    // `top-cities-report` for the window's eyebrow, as the classic report has.
    super(t('TopCitiesReport.title'), s('<div></div>'), {
      classes: ['top-cities-report', 'ui-report'],
    });

    this.#player = player;
    this.#transport = transport;
    this.#table = new ReportTable<TopCitiesRow>({
      columns: [
        {
          key: 'rank',
          heading: t('ReportTable.TopCities.rank'),
          kind: 'number',
          cell: ({ rank }) => rank,
          sortValue: ({ rank }) => rank,
          sortFirst: 'ascending',
        },
        {
          key: 'city',
          heading: t('ReportTable.city'),
          header: true,
          cell: ({ city }) => reportCityName(city),
          sortValue: ({ city }) => reportCityName(city),
        },
        {
          key: 'civilization',
          heading: t('ReportTable.Intelligence.civilization'),
          cell: ({ owner }) =>
            nationCell(owner?.colors, reportOwnerName(owner)),
          sortValue: ({ owner }) => reportOwnerName(owner),
        },
        {
          key: 'size',
          heading: t('ReportTable.CityStatus.size'),
          kind: 'number',
          cell: ({ size }) => size,
          sortValue: ({ size }) => size,
        },
        {
          key: 'citizens',
          heading: t('ReportTable.Happiness.citizens'),
          // An anonymous row gets a fixed pattern of faces, so nothing about how it's drawn comes from the city's name.
          cell: (row) =>
            renderCitizenCounts(row.citizens, row.city?.name ?? 'unknown'),
        },
        // Not in a game with no Wonders to build (#2353).
        ...(gameLacks('wonders')
          ? []
          : [
              {
                key: 'wonders',
                heading: t('ReportTable.TopCities.wonders'),
                cell: ({ wonders }: TopCitiesRow) =>
                  wonders.map(wonderName).join(', '),
                sortValue: ({ wonders }: TopCitiesRow) => wonders.length,
                sortFirst: 'descending' as const,
              },
            ]),
        {
          key: 'view',
          heading: t('ReportTable.Happiness.view'),
          action: {
            label: t('ReportTable.Happiness.view'),
            name: (row) => {
              const city = ownCity(row, this.#player);

              return city === null ? null : viewCityText(city);
            },
            run: (row) => {
              const city = ownCity(row, this.#player);

              if (city !== null) {
                portal.openCity(city);
              }
            },
          },
        },
      ],
      label: t('TopCitiesReport.title'),
      // The rank: a row is a place in the list, not a city it could be matched to.
      rowKey: ({ rank }) => `${rank}`,
    });

    super.update(s('<div></div>', this.#empty, this.#table.element()));

    this.update();
  }

  table(): ReportTable<TopCitiesRow> {
    return this.#table;
  }

  /** Draws `rows`: what the engine sent. */
  show(rows: TopCitiesRow[]): void {
    this.#empty.hidden = rows.length > 0;
    this.#table.element().hidden = rows.length === 0;
    this.#table.update(rows);
  }

  // Asked for afresh each time the report opens; it doesn't follow the game while it's open.
  override update(): void {
    this.#transport
      .request(new TopCities(limit))
      .then((rows: TopCitiesRow[]) => this.show(rows))
      // Not answered: the player has been told, and an empty report would only be in the way (#580).
      .catch((error) => {
        if (this.element().isConnected) {
          this.close();
        }

        unlessRequestFailed(error);
      });
  }
}

export default TopCitiesTable;
