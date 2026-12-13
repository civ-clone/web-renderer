import {
  City as CityData,
  CitizenMood,
  Player,
} from '@civ-clone/ui-protocol/types';
import ReportTable, {
  ReportColumn,
} from '@civ-clone/ui-component-report-table/ReportTable';
import {
  citizenFace,
  growthTurns,
  turnsText,
  yieldData,
  yieldIcon,
} from '@civ-clone/ui-city/components/lib/cityYields';
import corruptionIcon from '@civ-clone/ui-assets/components/lib/corruptionIcon';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import {
  cityName,
  growthLimitText,
} from '@civ-clone/ui-client/components/lib/city';
import { citizenMoods } from '@civ-clone/ui-client/lib/citizens';
import {
  buildOutlook,
  buildTurnsOrder,
} from '@civ-clone/ui-client/lib/cityTurns';
import {
  getLabelForBuildable,
  heldText,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { progressBar } from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import { s } from '@dom111/element';
import { t } from 'i18next';
import watchPlayer, {
  cityRowIds,
} from '@civ-clone/ui-reports/components/lib/watchPlayer';

// A figure, its bar and the turns left, in one cell. With no turns, as when nothing is being built, neither the bar nor
//  the turns.
// `turns` is how many are left, or what to say in their place ("Needs an Aqueduct", #781).
const meter = (
  figure: string,
  bar: HTMLElement,
  turns: number | string | null
): HTMLElement =>
  s(
    '<span class="ui-report-meter"></span>',
    s('<span class="ui-report-meter-figure"></span>', figure),
    ...(turns === null
      ? []
      : [
          bar,
          s(
            '<span class="ui-report-meter-turns"></span>',
            typeof turns === 'string' ? turns : turnsText(turns)
          ),
        ])
  );

const net = (city: CityData, group: string): number =>
  yieldData(city, group)[2];

// A build's turns, or, while a rule holds it once paid for, what it waits for in their place (#959), as the growth says
//  "Needs an Aqueduct".
const buildTurnsShown = (city: CityData): number | string => {
  const { turns, hold } = buildOutlook(city);

  return hold?.now ? heldText(hold) : turns;
};

const moodCount = (city: CityData, mood: CitizenMood): number =>
  citizenMoods(city).filter((cityMood) => cityMood === mood).length;

const moodColumn = (mood: CitizenMood): ReportColumn<CityData> => ({
  key: mood,
  heading: t(`ReportTable.CityStatus.${mood}`),
  icon: () => citizenFace(mood),
  kind: 'number',
  cell: (city) => moodCount(city, mood),
  sortValue: (city) => moodCount(city, mood),
  tone: (city) =>
    (mood === 'unhappy' || mood === 'angry') && city.civilDisorder
      ? 'negative'
      : null,
});

/**
 * Whether the rules the cities are under have Civ2's angry citizens and shield waste (M2c): they send the stages of
 *  happiness, or a city wastes shields. Civ1's cities send neither, so its report has the columns it always had.
 */
export const hasCiv2CityColumns = (cities: CityData[]): boolean =>
  cities.some(
    (city) =>
      city.citizens?.stages !== undefined ||
      reduceKnownYield(city.yields, 'Waste') !== 0
  );

const wasteOf = (city: CityData): number =>
  Math.abs(reduceKnownYield(city.yields, 'Waste'));

export const cityStatusColumns = (
  cities: CityData[] = []
): ReportColumn<CityData>[] => [
  {
    key: 'city',
    heading: t('ReportTable.city'),
    header: true,
    cell: (city) =>
      city.civilDisorder
        ? s(
            `<span class="ui-report-flagged">${glyph('flag')}</span>`,
            s(
              '<span class="visually-hidden"></span>',
              `${t('ReportTable.CityStatus.disorder')}: `
            ),
            cityName(city)
          )
        : cityName(city),
    sortValue: (city) => cityName(city),
    tone: (city) => (city.civilDisorder ? 'negative' : null),
  },
  {
    key: 'size',
    heading: t('ReportTable.CityStatus.size'),
    kind: 'meter',
    cell: (city) =>
      meter(
        localeProvider.number(city.growth.size),
        progressBar({
          group: 'Food',
          stored: city.growth.progress.value,
          capacity: city.growth.cost.value,
          perTurn: net(city, 'Food'),
          label: t('ReportTable.CityStatus.food-stored', {
            progress: city.growth.progress.value,
            total: city.growth.cost.value,
          }),
        }),
        // Not the turns to a growth the rules won't allow, unless it's starving, which the Food column shows.
        (net(city, 'Food') < 0 ? null : growthLimitText(city.growth)) ??
          growthTurns(city)
      ),
    sortValue: (city) => city.growth.size,
  },
  {
    key: 'build',
    heading: t('ReportTable.CityStatus.build'),
    kind: 'meter',
    cell: (city) =>
      meter(
        getLabelForBuildable(city.build.building),
        progressBar({
          group: 'Production',
          stored: city.build.progress.value,
          capacity: city.build.building ? city.build.cost.value : 0,
          perTurn: net(city, 'Production'),
          label: t('ReportTable.CityStatus.shields-stored', {
            progress: city.build.progress.value,
            total: city.build.cost.value,
          }),
        }),
        city.build.building ? buildTurnsShown(city) : null
      ),
    sortValue: (city) =>
      city.build.building ? buildTurnsOrder(buildOutlook(city)) : Infinity,
    sortFirst: 'ascending',
  },
  ...(
    [
      ['food', 'Food', 'warn'],
      ['shields', 'Production', 'negative'],
    ] as const
  ).map(
    ([key, group, tone]): ReportColumn<CityData> => ({
      key,
      heading: t(`ReportTable.CityStatus.${key}`),
      icon: () => yieldIcon(group),
      kind: 'number',
      cell: (city) => net(city, group),
      sortValue: (city) => net(city, group),
      // Starving, or not making enough to support its units.
      tone: (city) => (net(city, group) < 0 ? tone : null),
    })
  ),
  {
    key: 'trade',
    heading: t('ReportTable.CityStatus.trade'),
    icon: () => yieldIcon('Trade'),
    kind: 'number',
    cell: (city) => yieldData(city, 'Trade')[0],
    sortValue: (city) => yieldData(city, 'Trade')[0],
  },
  // What its trade makes, as the classic report shows (#821): what the city makes, before any upkeep (the Trade
  //  report's).
  ...(
    [
      ['research', 'Research'],
      ['gold', 'Gold'],
      ['luxuries', 'Luxuries'],
    ] as const
  ).map(
    ([key, group]): ReportColumn<CityData> => ({
      key,
      heading: t(`ReportTable.CityStatus.${key}`),
      icon: () => yieldIcon(group),
      kind: 'number',
      cell: (city) => yieldData(city, group)[0],
      sortValue: (city) => yieldData(city, group)[0],
    })
  ),
  {
    key: 'corruption',
    heading: t('ReportTable.CityStatus.corruption'),
    icon: () => corruptionIcon(),
    kind: 'number',
    cell: (city) => Math.abs(reduceKnownYield(city.yields, 'Corruption')),
    sortValue: (city) => Math.abs(reduceKnownYield(city.yields, 'Corruption')),
  },
  // The shields a city wastes (Civ2's waste, M2c), beside the trade it loses to corruption.
  ...(hasCiv2CityColumns(cities)
    ? [
        {
          key: 'waste',
          heading: t('ReportTable.CityStatus.waste'),
          icon: () => yieldIcon('Production'),
          kind: 'number' as const,
          cell: wasteOf,
          sortValue: wasteOf,
        },
      ]
    : []),
  ...(
    [
      'happy',
      'content',
      'unhappy',
      ...(hasCiv2CityColumns(cities) ? ['angry'] : []),
    ] as CitizenMood[]
  ).map(moodColumn),
];

/**
 * City Status (F1) under the new interface (#744): a row for each city, with its size and growth, what it's building,
 *  its food, shields, trade, research, gold, luxuries and corruption, and its happy, content and unhappy citizens, sortable by any of them.
 */
export class CityStatusTable extends FilterableWindow {
  #cities: CityData[];
  #table: ReportTable<CityData>;
  #unwatch: () => void;

  constructor(player: Player, portal: MapPortal) {
    // `city-status` for the window's eyebrow and size, as the classic report has.
    super(t('CityStatus.title'), s('<div></div>'), {
      classes: ['city-status', 'ui-report'],
      rowSelector: 'tbody tr',
    });

    this.#cities = player.cities;
    this.#table = new ReportTable({
      columns: cityStatusColumns(player.cities),
      label: t('CityStatus.title'),
      rowKey: (city) => city.id,
      open: (city) => portal.openCity(city),
    });

    this.#unwatch = watchPlayer(player, cityRowIds, (player) => {
      this.#cities = player.cities;

      this.update();
    });

    // Put in once: redrawing only its rows keeps the focus and the sort.
    super.update(this.#table.element());

    this.update();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  table(): ReportTable<CityData> {
    return this.#table;
  }

  override update() {
    this.#table.update(this.#cities);

    // The rows keep their elements, so their text is read again.
    this.reread();
  }
}

export default CityStatusTable;
