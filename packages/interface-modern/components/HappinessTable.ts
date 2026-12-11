import {
  City as CityData,
  CitizenMood,
  CityImprovementContent,
  MartialLaw,
  MilitaryUnhappiness,
  Player,
  Unit as UnitData,
} from '@civ-clone/ui-protocol/types';
import {
  citizenFace,
  happinessReasonLabel,
  renderHappinessStages,
  renderPopulation,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import Element from '@dom111/element';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { filteredOutClass } from '@civ-clone/ui-widgets/lib/filterRows';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import ReportTable from '@civ-clone/ui-component-report-table/ReportTable';
import SupportedUnit from '@civ-clone/ui-hud/components/SupportedUnit';
import Unit from '@civ-clone/ui-hud/components/Unit';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { citizenMoods } from '@civ-clone/ui-client/lib/citizens';
import { hasCiv2CityColumns } from './CityStatusTable';
import {
  cityName,
  viewCityText,
} from '@civ-clone/ui-client/components/lib/city';
import { getLabelForBuildableEntity } from '@civ-clone/ui-client/components/lib/cityBuild';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { s } from '@dom111/element';
import interfaceArt, {
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import { t } from 'i18next';
import watchPlayer, {
  cityIds,
} from '@civ-clone/ui-reports/components/lib/watchPlayer';

const moodCount = (city: CityData, mood: CitizenMood): number =>
  citizenMoods(city).filter((cityMood) => cityMood === mood).length;

// What made each change to a city's citizens, as the classic report draws it: the improvement, the unit keeping order
//  or causing unrest, the luxuries, or else its name.
const reasonLabel = (
  city: CityData,
  cityYield: { _: string }
): string | HTMLElement | Element => {
  switch (cityYield._) {
    case 'CityImprovementContent':
      return getLabelForBuildableEntity(
        (cityYield as CityImprovementContent).cityImprovement
      );
    case 'MartialLaw':
      return new Unit((cityYield as MartialLaw).unit);
    case 'MilitaryUnhappiness':
      return new SupportedUnit(city, (cityYield as MilitaryUnhappiness).unit, [
        'MilitaryUnhappiness',
      ]);
    case 'LuxuryHappiness': {
      const luxuries = s('<span></span>');

      assetStore
        .shownAtURL(
          interfaceSpriteKey(groupIcons.Luxuries),
          interfaceArt().ui.icon
        )
        .then((url) =>
          luxuries.append(
            s(`<img src="${url}" alt="">`),
            localeProvider.number(reduceKnownYield(city.yields, 'Luxuries'))
          )
        );

      return luxuries;
    }
    // A plugin's, or one with nothing to draw: its name, from the translations.
    default:
      return happinessReasonLabel(cityYield);
  }
};

/** Why a city's citizens are as they are, step by step, under the table for the city chosen in it. */
export const renderHappinessDetails = (city: CityData): HTMLElement => {
  const causes = city.citizens?.causes ?? [],
    // Under rules that work happiness out in stages (Civ2, M2c), the stages, as Civ2's city screen lists them: here
    //  rather than on civ.one's city screen, where Civ1's happiness is (#1166).
    stages = renderHappinessStages(city);

  return s(
    '<section class="ui-report-details"></section>',
    s('<h3 class="ui-report-details-title"></h3>', cityName(city)),
    ...(stages !== null
      ? [stages]
      : causes.length === 0
      ? [s('<p></p>', t('ReportTable.Happiness.no-causes'))]
      : causes.map((cause) =>
          s(
            '<div class="ui-report-cause"></div>',
            renderPopulation(city, cause.moods),
            s(
              '<div class="ui-report-detail"></div>',
              reasonLabel(city, cause.yield)
            )
          )
        ))
  );
};

// What a city's panel draws, to tell whether it needs drawing again: its citizens and units are pictures, and a figure
//  in it can arrive late, so its text wouldn't say.
const unitShown = (unit?: UnitData): unknown[] =>
  unit
    ? [
        unit._,
        unit.busy?._,
        (unit.improvements ?? []).map(({ _ }: { _: string }) => _),
      ]
    : [];

const reasonsShown = (city: CityData): string =>
  JSON.stringify([
    city.id,
    cityName(city),
    reduceKnownYield(city.yields, 'Luxuries'),
    (city.specialists ?? []).map(({ _ }) => _),
    city.citizens?.stages ?? null,
    (city.citizens?.causes ?? []).map(({ moods, yield: cause }) => [
      cause._,
      (cause as { cityImprovement?: { _: string } }).cityImprovement?._,
      unitShown((cause as { unit?: UnitData }).unit),
      // A plugin's reason's words can say more of the yield than its name.
      happinessReasonLabel(cause),
      moods,
    ]),
  ]);

/**
 * The Happiness report (F4) under the new interface (#744): each city's citizens as Civ1 draws them, with the happy,
 *  content and unhappy counted beside them to sort by, and a View button. Choosing a city shows why its citizens are
 *  as they are in a panel at the bottom of the window, in view whichever row was chosen and without moving the rows
 *  (#793). Choosing another replaces it, and its close button or Escape puts it away, leaving the row marked.
 */
export class HappinessTable extends FilterableWindow {
  #cities: CityData[];
  #chosen: string | null = null;
  #marked: string | null = null;
  #shown: string | null = null;
  #showing: string | null = null;
  #details: HTMLElement = s(
    '<div class="ui-report-details-area" aria-live="polite"></div>'
  );
  #closeButton: HTMLElement = h(
    s(
      `<button type="button" class="btn-icon ui-report-details-close" aria-label="${t(
        'Generic.close'
      )}">${glyph('close')}</button>`
    ),
    { click: () => this.#closeDetails() }
  );
  #table: ReportTable<CityData>;
  #unwatch: () => void;

  constructor(player: Player, portal: MapPortal) {
    // `happiness-report` for the window's eyebrow, as the classic report has.
    super(t('HappinessReport.title'), s('<div></div>'), {
      classes: ['happiness-report', 'ui-report'],
      rowSelector: 'tbody tr',
    });

    this.#cities = player.cities;
    this.#table = new ReportTable<CityData>({
      columns: [
        {
          key: 'city',
          heading: t('ReportTable.city'),
          header: true,
          cell: (city) =>
            s(
              '<span class="ui-report-nation"></span>',
              ...(city.civilDisorder
                ? [
                    s(
                      `<span class="ui-report-flagged">${glyph('flag')}</span>`
                    ),
                    s(
                      '<span class="visually-hidden"></span>',
                      `${t('ReportTable.CityStatus.disorder')}: `
                    ),
                  ]
                : city.celebrateLeader
                ? [
                    s(
                      '<span class="visually-hidden"></span>',
                      `${t('ReportTable.Happiness.celebrating')}: `
                    ),
                  ]
                : []),
              cityName(city)
            ),
          sortValue: (city) => cityName(city),
          tone: (city) =>
            city.civilDisorder
              ? 'negative'
              : city.celebrateLeader
              ? 'positive'
              : null,
        },
        {
          key: 'citizens',
          heading: t('ReportTable.Happiness.citizens'),
          cell: (city) => renderPopulation(city),
        },
        // And the angry, under rules that have them (Civ2, M2c).
        ...(
          [
            'happy',
            'content',
            'unhappy',
            ...(hasCiv2CityColumns(player.cities) ? ['angry'] : []),
          ] as CitizenMood[]
        ).map((mood) => ({
          key: mood,
          heading: t(`ReportTable.CityStatus.${mood}`),
          icon: () => citizenFace(mood),
          kind: 'number' as const,
          cell: (city: CityData) => moodCount(city, mood),
          sortValue: (city: CityData) => moodCount(city, mood),
        })),
        {
          key: 'view',
          heading: t('ReportTable.Happiness.view'),
          action: {
            label: t('ReportTable.Happiness.view'),
            name: viewCityText,
            run: (city) => portal.openCity(city),
          },
        },
      ],
      label: t('HappinessReport.title'),
      rowKey: (city) => city.id,
      open: (city) => {
        this.#chosen = city.id;
        this.#showDetails();
      },
    });

    // A city filtered out of the list takes its reasons with it.
    this.element().addEventListener('filtered', () => {
      if (
        this.#chosen !== null &&
        this.#table
          .rowElement(this.#chosen)
          ?.classList.contains(filteredOutClass)
      ) {
        this.#closeDetails();
      }
    });

    this.#unwatch = watchPlayer(player, cityIds, (player) => {
      this.#cities = player.cities;

      this.update();
    });

    super.update(s('<div></div>', this.#table.element(), this.#details));

    this.update();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  table(): ReportTable<CityData> {
    return this.#table;
  }

  // The chosen city's reasons, as it is now, or nothing once it's gone. Only replaced when they've changed: the panel
  //  is a live region, so each replacement is read out again.
  #showDetails(): void {
    const city = this.#cities.find(({ id }) => id === this.#chosen) ?? null,
      showing = city ? reasonsShown(city) : null;

    // Gone, it isn't coming back as the panel's subject if it's lost and regained.
    if (city === null) {
      this.#chosen = null;
    }

    if (city !== null && showing === this.#showing) {
      return;
    }

    if (city !== null) {
      this.#markChosen(city.id);
    }

    this.#shown = city?.id ?? null;
    this.#showing = showing;
    this.#details.replaceChildren(
      ...(city ? [this.#closeButton, renderHappinessDetails(city)] : [])
    );
  }

  protected override escaped(): boolean {
    if (this.#chosen === null) {
      return false;
    }

    this.#closeDetails();

    return true;
  }

  #closeDetails(): void {
    const row = this.#chosen ? this.#table.rowElement(this.#chosen) : null,
      hadFocus = this.#details.contains(document.activeElement);

    this.#chosen = null;
    this.#showDetails();

    // Back to the table, rather than lost with the button that had it.
    if (hadFocus) {
      row?.focus();
    }
  }

  // The row last chosen, marked until another is, so the player keeps their place once the panel is put away.
  #markChosen(id: string): void {
    [this.#marked, id].forEach((key) => {
      if (key !== null) {
        this.#table
          .rowElement(key)
          ?.classList.toggle('ui-report-row-chosen', key === id);
      }
    });

    this.#marked = id;
  }

  override update() {
    this.#table.update(this.#cities);
    this.#showDetails();

    // The rows keep their elements, so their text is read again.
    this.reread();
  }
}

export default HappinessTable;
