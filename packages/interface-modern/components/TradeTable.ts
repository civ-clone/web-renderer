import { City as CityData, Player } from '@civ-clone/ui-protocol/types';
import ReportTable, {
  ReportCell,
} from '@civ-clone/ui-component-report-table/ReportTable';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { collectsNoGold } from '@civ-clone/ui-client/lib/empireTotals';
import { s } from '@dom111/element';
import { t } from 'i18next';
import watchPlayer, { tradeIds } from '@civ-clone/ui-client/lib/watchPlayer';
import {
  MaintenanceRow,
  cityGold,
  maintenance,
  totalGold,
  treasuryFigures,
} from '@civ-clone/ui-client/lib/tradeFigures';

const figureHeading = (key: string) => ({
  heading: t(`ReportTable.Trade.${key}`),
  kind: 'number' as const,
});

/**
 * The Trade report (F5) under the new interface (#744): each city's gold, its upkeep and what's left, with the totals
 *  in a footer unless the treasury has more than the cities' (`treasuryFigures`), and beside it what each kind of
 *  improvement costs to keep.
 */
export class TradeTable extends FilterableWindow {
  #anarchy: HTMLElement = s(
    `<p class="ui-report-note ui-report-note-warn" hidden>${t(
      'TradeReport.anarchy'
    )}</p>`
  );
  #cities: CityData[];
  #improvements: ReportTable<MaintenanceRow>;
  #player: Player;
  #table: ReportTable<CityData>;
  // The treasury's parts, where it has more than the cities' (#2281).
  #treasury: HTMLElement = s('<dl class="ui-report-treasury" hidden></dl>');
  #unwatch: () => void;

  constructor(player: Player, portal: MapPortal) {
    // `trade-report` for the window's eyebrow and size, as the classic report has.
    super(t('TradeReport.title'), s('<div></div>'), {
      classes: ['trade-report', 'ui-report'],
      // The cities only: a city's name finds its row, and leaves the upkeep as it is.
      rowSelector: '.ui-report-cities tbody tr',
    });

    this.#cities = player.cities;
    this.#player = player;

    this.#table = new ReportTable<CityData>({
      caption: t('ReportTable.Trade.cities'),
      className: 'ui-report-cities',
      columns: [
        {
          key: 'city',
          heading: t('ReportTable.city'),
          header: true,
          cell: (city) => cityName(city),
          sortValue: (city) => cityName(city),
        },
        ...(['income', 'upkeep', 'left'] as const).map((key) => ({
          key,
          ...figureHeading(key),
          cell: (city: CityData): ReportCell => cityGold(city)[key],
          sortValue: (city: CityData) => cityGold(city)[key],
          tone: (city: CityData) =>
            key === 'left' && cityGold(city)[key] < 0
              ? ('negative' as const)
              : null,
        })),
      ],
      rowKey: (city) => city.id,
      open: (city) => portal.openCity(city),
      // The treasury's own totals are under the tables where it has more than the cities' (#2344), as the classic report
      //  has them.
      totals: (cities) =>
        treasuryFigures(this.#player) === null
          ? { ...totalGold(cities) }
          : null,
    });

    this.#improvements = new ReportTable<MaintenanceRow>({
      caption: t('ReportTable.Trade.improvements'),
      columns: [
        {
          key: 'improvement',
          heading: t('ReportTable.Trade.improvement'),
          header: true,
          cell: ({ name }) => name,
          sortValue: ({ name }) => name,
        },
        {
          key: 'count',
          ...figureHeading('count'),
          cell: ({ count }) => count,
          sortValue: ({ count }) => count,
        },
        {
          key: 'cost',
          ...figureHeading('cost'),
          cell: ({ cost }) => cost,
          sortValue: ({ cost }) => cost,
        },
        {
          key: 'total',
          ...figureHeading('total'),
          cell: ({ total }) => total,
          sortValue: ({ total }) => total,
        },
      ],
      rowKey: ({ key }) => key,
      totals: (rows) => ({
        count: rows.reduce((sum, { count }) => sum + count, 0),
        total: rows.reduce((sum, { total }) => sum + total, 0),
      }),
    });

    this.#unwatch = watchPlayer(player, tradeIds, (player) => {
      this.#cities = player.cities;
      this.#player = player;

      this.update();
    });

    // Put in once: redrawing only their rows keeps the focus and the sort.
    super.update(
      s(
        '<div class="ui-report-trade"></div>',
        this.#anarchy,
        this.#table.element(),
        this.#improvements.element(),
        this.#treasury
      )
    );

    this.update();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  table(): ReportTable<CityData> {
    return this.#table;
  }

  improvements(): ReportTable<MaintenanceRow> {
    return this.#improvements;
  }

  override update() {
    this.#anarchy.hidden = !collectsNoGold(this.#player);
    this.#table.update(this.#cities);
    this.#improvements.update(maintenance(this.#cities));

    const figures = treasuryFigures(this.#player);

    this.#treasury.hidden = figures === null;
    this.#treasury.replaceChildren(
      ...(figures ?? []).flatMap(({ label, perTurn }) => {
        const title = document.createElement('dt'),
          value = document.createElement('dd');

        title.textContent = label;
        value.textContent = String(perTurn);

        return [title, value];
      })
    );

    // The rows keep their elements, so their text is read again.
    this.reread();
  }
}

export default TradeTable;
