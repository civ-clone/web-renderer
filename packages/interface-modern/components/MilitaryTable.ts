import {
  MilitaryLossRow,
  MilitaryReport as MilitaryReportData,
  MilitaryStatusRow,
} from '@civ-clone/ui-protocol/reports';
import ReportTable, {
  ReportColumn,
} from '@civ-clone/ui-component-report-table/ReportTable';
import { GlyphName, glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { civilopedia } from '@civ-clone/ui-client/lib/reports';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import Military from '@civ-clone/ui-protocol/Requests/Military';
import Transport from '@civ-clone/ui-client/Transport';
import { unitTypeName } from '@civ-clone/ui-client/lib/names';
import { s } from '@dom111/element';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import { Player, Unit as UnitData } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { unitFullName, unitStates } from '@civ-clone/ui-client/lib/unitLabel';
import showUnit from '@civ-clone/ui-client/lib/showUnit';
import watchPlayer from '@civ-clone/ui-client/lib/watchPlayer';

const unitColumn = <Row extends { unit: string }>(): ReportColumn<Row> => ({
  key: 'unit',
  heading: t('ReportTable.Military.unit'),
  header: true,
  cell: ({ unit }) => unitTypeName(unit),
  sortValue: ({ unit }) => unitTypeName(unit),
});

const statColumn = (
  key: 'attack' | 'defence' | 'movement' | 'visibility',
  icon: GlyphName
): ReportColumn<MilitaryStatusRow> => ({
  key,
  heading: t(`ReportTable.Military.${key}`),
  icon: () => s(`<span class="ui-report-glyph">${glyph(icon)}</span>`),
  kind: 'number',
  cell: ({ stats }) => stats[key],
  sortValue: ({ stats }) => stats[key],
});

const countColumn = <Row>(
  key: string,
  count: (row: Row) => number
): ReportColumn<Row> => ({
  key,
  heading: t(`ReportTable.Military.${key}`),
  kind: 'number',
  // Nothing rather than 0, so what there is stands out.
  cell: (row) => (count(row) > 0 ? count(row) : null),
  sortValue: count,
});

const statesText = (unit: UnitData): string =>
  unitStates(unit).length > 0
    ? plainText('UnitCard.states', {
        states: unitStates(unit),
      })
    : '';

// Each of our units (#1074): its type, its home city or none, the city it's in, what it's doing and has earned, and its
//  moves left this turn. As the page has it (`player.units`): each unit's own state, worked out by no rule here.
const unitsColumns = (): ReportColumn<UnitData>[] => [
  {
    key: 'unit',
    heading: t('ReportTable.Military.unit'),
    header: true,
    // With its own name, where it has one (#2301): `Ada, Great Scientist`. Still in order of kind.
    cell: (unit) => unitFullName(unit),
    sortValue: (unit) => unitTypeName(unit._),
  },
  {
    key: 'home',
    heading: t('ReportTable.Military.home'),
    cell: ({ city }) =>
      city ? cityNameText(city) : t('ReportTable.Military.no-home'),
    sortValue: ({ city }) => (city ? cityNameText(city) : ''),
  },
  {
    key: 'in',
    heading: t('ReportTable.Military.in'),
    cell: ({ tile }) => (tile.city ? cityNameText(tile.city) : null),
    sortValue: ({ tile }) => (tile.city ? cityNameText(tile.city) : ''),
  },
  {
    key: 'state',
    heading: t('ReportTable.Military.state'),
    cell: (unit) => statesText(unit) || null,
    sortValue: statesText,
  },
  {
    key: 'moves-left',
    heading: t('ReportTable.Military.moves-left'),
    icon: () =>
      s(`<span class="ui-report-glyph">${glyph('stat-moves')}</span>`),
    kind: 'number',
    cell: ({ moves, movement }) =>
      t('UnitCard.moves', {
        remaining: Math.max(moves.value, 0),
        total: movement.value,
      }),
    sortValue: ({ moves }) => Math.max(moves.value, 0),
  },
];

/**
 * The Military report (F2) under the new interface (#744): each type of unit we have or are building, with its
 *  figures, then each type we have lost. A row opens the unit's Civilopedia entry. Then each of our units, following
 *  the game (#1074): pressing one closes the report and shows it on the map, as a city's supported unit does.
 */
export class MilitaryTable extends FilterableWindow {
  #losses: ReportTable<MilitaryLossRow>;
  #noLosses: HTMLElement = s(
    `<p class="ui-report-note" hidden>${t('MilitaryReport.no-losses')}</p>`
  );
  #noUnits: HTMLElement = s(
    `<p class="ui-report-note" hidden>${t('MilitaryReport.no-units')}</p>`
  );
  #status: ReportTable<MilitaryStatusRow>;
  #transport: Transport;
  // The player as the page has it now: refilled in place, its units list replaced, as the game changes.
  #player: Player;
  #units: ReportTable<UnitData>;
  #unwatch: () => void;

  constructor(transport: Transport, player: Player, portal: MapPortal) {
    // `military-report` for the window's eyebrow, as the classic report has.
    super(t('MilitaryReport.title'), s('<div></div>'), {
      classes: ['military-report', 'ui-report'],
      // A table none of whose units match is hidden, heading and all, as the classic report's sections are.
      groupSelector: '.ui-report-section',
      rowSelector: 'tbody tr',
    });

    const open = ({ key }: { key: string }) => civilopedia.open(transport, key);

    this.#transport = transport;
    this.#status = new ReportTable<MilitaryStatusRow>({
      caption: t('MilitaryReport.status'),
      columns: [
        unitColumn(),
        statColumn('attack', 'stat-attack'),
        statColumn('defence', 'stat-defence'),
        statColumn('movement', 'stat-moves'),
        statColumn('visibility', 'stat-visibility'),
        countColumn('active', ({ active }) => active),
        countColumn('in-production', ({ inProduction }) => inProduction),
      ],
      rowKey: ({ key }) => key,
      open,
    });
    this.#losses = new ReportTable<MilitaryLossRow>({
      caption: t('MilitaryReport.losses'),
      columns: [unitColumn(), countColumn('lost', ({ lost }) => lost)],
      rowKey: ({ key }) => key,
      open,
      totals: (rows) => ({
        lost: rows.reduce((total, { lost }) => total + lost, 0),
      }),
    });

    this.#player = player;
    this.#units = new ReportTable<UnitData>({
      caption: t('MilitaryReport.units'),
      className: 'ui-military-units',
      columns: unitsColumns(),
      rowKey: ({ id }) => id,
      // Not one lost since the table was last drawn, which the engine no longer has: the page has the player's units
      //  before the report is told. The unit as the page has it now, where it is now.
      open: (row) => {
        const unit = this.#player.units.find(({ id }) => id === row.id);

        if (unit === undefined) {
          return;
        }

        this.close();
        showUnit(unit, portal, transport);
      },
      sort: { key: 'unit', direction: 'ascending' },
    });

    // Put in once, and filled when the report comes.
    super.update(
      s(
        '<div class="ui-report-tables"></div>',
        s(
          '<div class="ui-report-section"></div>',
          this.#status.element(),
          this.#noUnits
        ),
        s(
          '<div class="ui-report-section"></div>',
          this.#losses.element(),
          this.#noLosses
        ),
        s('<div class="ui-report-section"></div>', this.#units.element())
      )
    );

    // The units follow the game, as they move and are lost or built; the rest is asked for when the report opens.
    // Each unit, its moves and its home, as each can change without the others.
    this.#unwatch = watchPlayer(
      player,
      (player) =>
        player.units.flatMap(({ id, moves, city }) => [
          id,
          moves.id,
          ...(city ? [city.id] : []),
        ]),
      (player) => {
        this.#player = player;
        this.showUnits(player.units);
      }
    );
    this.showUnits(player.units);

    this.update();
  }

  units(): ReportTable<UnitData> {
    return this.#units;
  }

  /** Draws `units`: the player's, as the page has them. */
  showUnits(units: UnitData[]): void {
    this.#units.update(units);
    this.#units.element().hidden = units.length === 0;

    this.reread();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  status(): ReportTable<MilitaryStatusRow> {
    return this.#status;
  }

  losses(): ReportTable<MilitaryLossRow> {
    return this.#losses;
  }

  /** Draws `report`: what the engine sent. */
  show({ status, losses }: MilitaryReportData): void {
    this.#status.update(status);
    this.#losses.update(losses);

    this.#noUnits.hidden = status.length > 0;
    this.#noLosses.hidden = losses.length > 0;
    this.#status.element().hidden = status.length === 0;
    this.#losses.element().hidden = losses.length === 0;

    this.reread();
  }

  // Asked for afresh each time the report opens; it doesn't follow the game while it's open.
  override update(): void {
    this.#transport
      .request(new Military())
      .then((report: MilitaryReportData) => this.show(report))
      // Not answered: the player has been told, and an empty report would only be in the way (#580).
      .catch((error) => {
        if (this.element().isConnected) {
          this.close();
        }

        unlessRequestFailed(error);
      });
  }
}

export default MilitaryTable;
