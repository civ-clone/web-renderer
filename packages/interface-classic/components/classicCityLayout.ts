import {
  City as CityData,
  CityImprovement,
  CityImprovementMaintenanceGold,
  Specialist,
  SpendCost,
  Unit as UnitData,
  Yield,
} from '@civ-clone/ui-protocol/types';
import {
  CityLayout,
  CityScreenContext,
  describeBuy,
  renderBuildProgress,
  renderHeldNote,
  renderLockMarker,
  renderLockToggle,
  renderTradeRoutes,
} from '@civ-clone/ui-city/components/City';
import {
  getAutoLabel,
  getLabelForBuildable,
  getLabelForBuildableEntity,
  toggleAuto,
  toggleLock,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import {
  renderFigures,
  renderPopulation,
  turnsLeft,
  yieldImages,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { renderMap } from '@civ-clone/ui-city/components/lib/cityMapDrawing';
import { renderYields } from '@civ-clone/ui-city/components/lib/cityYieldRows';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import SupportedUnit from '@civ-clone/ui-hud/components/SupportedUnit';
import Transport from '@civ-clone/ui-client/Transport';
import Unit from '@civ-clone/ui-hud/components/Unit';
import UnitSelectionWindow from './UnitSelectionWindow';
import { h } from '@civ-clone/ui-widgets/lib/html';
import entryLink, {
  shownEntryLink,
  unlinked,
  yieldEntryLink,
} from '@civ-clone/ui-reports/components/lib/entryLink';
import tooltip from '@civ-clone/ui-component-tooltip/Tooltip';
import unitLabel from '@civ-clone/ui-client/lib/unitLabel';
import unitSummary from '@civ-clone/ui-hud/lib/unitSummary';
import { drawCitySections } from '@civ-clone/ui-city/components/lib/citySections';
import instanceOf from '@civ-clone/ui-client/lib/instanceOf';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { s } from '@dom111/element';
import { t } from 'i18next';

// The classic interface's city screen (#746, #861): the page the `cityScreen` slot is filled with.
// What it's building opens its Civilopedia entry (#2003): a unit's picture, or an improvement's or Wonder's name.
const buildEntry = (city: CityData, transport: Transport): Node | string => {
    const building = city.build.building;

    if (!building) {
      return t('City.Build.title', {
        item: getLabelForBuildable(building),
      }) as string;
    }

    const isUnit = instanceOf(building.item, 'Unit'),
      link = entryLink(
        transport,
        building.item._,
        ['unit', 'improvement', 'wonder'],
        isUnit
          ? ''
          : (t('City.Build.title', {
              item: getLabelForBuildable(building),
            }) as string),
        '',
        getLabelForBuildable(building)
      );

    if (isUnit) {
      link.append(
        new Unit({
          ...building.item,
          player: city.player,
          improvements: [],
          busy: null,
        }).element()
      );
      // A picture, named, where there's no entry to link to.
      if (link.tagName === 'BUTTON') {
        link.setAttribute('aria-label', getLabelForBuildable(building));
      } else {
        unlinked(link, getLabelForBuildable(building));
      }
    }

    return link;
  },
  // A unit's picture, with the top of its card in its tooltip (#2003), named for a screen reader, as the tooltip makes it
  //  one the keyboard reaches. Keyed, so one open over a unit moves to it when the screen is drawn again (#2002).
  unitWithSummary = (
    element: HTMLElement,
    unit: UnitData,
    // Which list it's in: a unit at home is in both, as two controls that do different things.
    list: 'present' | 'supported'
  ): HTMLElement => {
    element.setAttribute('aria-label', unitLabel(unit));

    // A picture, named, where it isn't a button.
    if (element.tagName !== 'BUTTON') {
      element.setAttribute('role', 'img');
    }

    return tooltip(
      element,
      () => ({
        title: '',
        body: unitSummary(unit),
        rows: [],
      }),
      { key: `city-unit ${list} ${unit.id}` }
    );
  },
  renderBuild = (
    city: CityData,
    transport: Transport,
    chooseProduction: () => void,
    completeProduction: (spendCost: SpendCost) => void,
    readOnly: boolean,
    toggleAutoProduction: () => void,
    toggleProductionLock: () => void
  ): HTMLElement =>
    s(
      `<div class="build"></div>`,
      s(
        `<header></header>`,
        buildEntry(city, transport),
        city.build.auto
          ? s(`<span class="auto">${t('City.Build.auto-marker')}</span>`)
          : '',
        // And one that's locked starts the same again (#1815).
        renderLockMarker(city)
      ),
      ...renderBuildProgress(city),
      // Just above the buttons, Buy among them, which points to it (#959).
      renderHeldNote(city),
      readOnly
        ? ''
        : s(
            '<div class="build-actions"></div>',
            h(
              s(
                `<button class="btn-secondary">${t(
                  city.build.building
                    ? 'City.Build.change'
                    : 'City.Build.choose'
                )}</button>`
              ),
              {
                click() {
                  chooseProduction();
                },
              }
            ),
            h(
              s(
                `<button class="btn-secondary auto">${getAutoLabel(
                  city.build
                )}</button>`
              ),
              {
                click() {
                  toggleAutoProduction();
                },
              }
            ),
            renderLockToggle(city, toggleProductionLock),
            ...city.build.spendCost.map((spendCost) =>
              h(
                describeBuy(
                  city,
                  s(
                    `<button class="btn-secondary buy" data-resource="${
                      spendCost.resource._
                    }">${t('City.Build.buy-with', {
                      spendCost,
                    })}</button>`
                  )
                ),
                {
                  click() {
                    completeProduction(spendCost);
                  },
                }
              )
            )
          )
    ),
  // The food stored towards the next size (#686).
  renderGrowth = (city: CityData): Node => {
    const perTurn = reduceKnownYield(city.yields, 'Food');

    return s(
      `<div class="growth"><header><span>${t(
        'City.Growth.title'
      )}</span><span class="size">${t('City.Growth.size', {
        size: localeProvider.number(city.growth.size),
      })}</span></header></div>`,
      progressBar({
        group: 'Food',
        stored: city.growth.progress.value,
        capacity: city.growth.cost.value,
        perTurn,
      }),
      renderFigures(
        'Food',
        city.growth,
        perTurn,
        turnsLeft(city.growth, city.yields, 'Food')
      )
    );
  },
  renderImprovements = (
    city: CityData,
    transport: Transport,
    sellImprovement: (
      improvement: CityImprovement,
      saleValue: SpendCost
    ) => void,
    readOnly: boolean
  ): Node => {
    return s(
      `<div class="improvements"></div>`,
      s(
        `<div></div>`,
        ...city.improvements.map((improvement) => {
          const [saleValue] = readOnly
            ? []
            : (improvement.saleValue ?? []).filter(
                (saleValue) => saleValue.resource._ === 'Gold'
              );

          return s(
            '<div class="improvement"></div>',
            s(
              '<span class="name"></span>',
              // Its name opens its Civilopedia entry (#1232).
              entryLink(
                transport,
                improvement._,
                ['improvement', 'wonder'],
                getLabelForBuildableEntity(improvement)
              ),
              ...city.yields
                .filter(
                  (
                    cityYield: Yield | CityImprovementMaintenanceGold
                  ): cityYield is CityImprovementMaintenanceGold =>
                    cityYield._ === 'CityImprovementMaintenanceGold' &&
                    (cityYield as CityImprovementMaintenanceGold)
                      .cityImprovement.id === improvement.id
                )
                .flatMap((cityYield) => yieldImages(cityYield, true))
            ),
            // Selling it (#31), from a button of its own (#684). The confirmation says what it fetches.
            saleValue
              ? h(
                  s(
                    `<button class="btn-danger sell">${t(
                      'City.SellImprovement.sell'
                    )}</button>`
                  ),
                  {
                    click() {
                      sellImprovement(improvement, saleValue);
                    },
                  }
                )
              : ''
          );
        })
      )
    );
  },
  renderGarrisonedUnits = (
    city: CityData,
    portal: MapPortal,
    transport: Transport,
    readOnly: boolean
  ): Node => {
    return h(
      s(
        `<div class="garrisoned-units"><header>${t(
          'City.GarrisonedUnits.title'
        )}</header></div>`,
        s(
          '<div class="units"></div>',
          // The city's own each a button, as the keyboard reaches each for its tooltip (#2007): its click is the box's.
          ...city.tile.units.map((unit) => {
            const drawn = new Unit(unit).element();

            if (readOnly || unit.player.id !== city.player.id) {
              return unitWithSummary(drawn, unit, 'present');
            }

            const button = s(
              '<button type="button" class="btn-bare"></button>',
              drawn
            );

            // Which unit was pressed, for the list to start on (#2012).
            button.dataset.unit = unit.id;

            return unitWithSummary(button, unit, 'present');
          })
        )
      ),
      {
        click(event: Event) {
          const pressed = (event.target as Element).closest<HTMLElement>(
              '[data-unit]'
            )?.dataset.unit,
            cityPlayerUnits = city.tile.units.filter(
              (unit: UnitData) => unit.player.id === city.player.id
            );

          if (readOnly || cityPlayerUnits.length === 0) {
            return;
          }

          // The unit chosen is made the active one, as it is from the map (#482).
          new UnitSelectionWindow(
            cityPlayerUnits,
            transport,
            (unit) => portal.emit('activate-unit', unit),
            pressed
          );
        },
      }
    );
  },
  // Each a button that closes the screen and makes it the active unit on the map (#2003), but on a rival's city.
  renderSupportedUnits = (
    city: CityData,
    showUnit: ((unit: UnitData) => void) | null
  ): Node => {
    return s(
      `<div class="supported-units"><header>${t(
        'City.SupportedUnits.title'
      )}</header></div>`,
      s(
        '<div class="units"></div>',
        ...city.units.map((unit) => {
          const drawn = new SupportedUnit(city, unit).element();

          if (showUnit === null) {
            return unitWithSummary(drawn, unit, 'supported');
          }

          const shown = h(
            s('<button type="button" class="btn-bare"></button>', drawn),
            { click: () => showUnit(unit) }
          );

          return unitWithSummary(shown, unit, 'supported');
        })
      )
    );
  },
  cityDetails = (
    city: CityData,
    portal: MapPortal,
    transport: Transport,
    chooseProduction: () => void,
    completeProduction: (spendCost: SpendCost) => void,
    sellImprovement: (
      improvement: CityImprovement,
      saleValue: SpendCost
    ) => void,
    changeSpecialist: (specialist: Specialist) => void,
    readOnly: boolean,
    cityActions: Node | string = '',
    // For a game's plugins' sections (#166).
    context: CityScreenContext | null = null
  ) => {
    return s(
      '<div class="city-screen"></div>',
      s(
        '<div class="top-row"></div>',
        s(
          '<div class="yield-details"></div>',
          renderPopulation(
            city,
            undefined,
            readOnly ? undefined : changeSpecialist
          ),
          renderYields(city, { link: yieldEntryLink(transport) }),
          renderSupportedUnits(
            city,
            readOnly || context === null ? null : context.showUnit
          )
        ),
        renderMap(portal, city, transport, readOnly),
        renderImprovements(city, transport, sellImprovement, readOnly)
      ),
      s(
        '<div class="bottom-row"></div>',
        renderGrowth(city),
        s(
          '<div class="tabbed-details"></div>',
          // TODO: add a tab bar
          s(
            '<div class="info"></div>',
            renderGarrisonedUnits(city, portal, transport, readOnly),
            renderTradeRoutes(city),
            ...(context ? renderPluginSections(city, context) : [])
          )
        ),
        renderBuild(
          city,
          transport,
          chooseProduction,
          completeProduction,
          readOnly,
          () => toggleAuto(city.build, transport),
          () => toggleLock(city.build, transport)
        )
      ),
      cityActions
    );
  },
  // A game's plugins' sections (#166), each with its heading as the garrison's has, under the city's details.
  renderPluginSections = (city: CityData, context: CityScreenContext): Node[] =>
    drawCitySections(
      city,
      context,
      null,
      shownEntryLink(context.transport)
    ).map(({ content, id, title }) => {
      const element = s(
        '<div class="city-plugin-section"><header></header></div>',
        content
      );

      element.querySelector('header')!.textContent = title;
      element.dataset.citySection = id;

      return element;
    }),
  // The player's other cities, either side of this one (#678), and renaming it (#676). With one city there is nowhere
  //  to step to, and the buttons do nothing: the list is read when one is pressed, as a city can be gained or lost
  //  while the screen is open.
  //  A rival's city, shown as it was sent, has only Exit, which leaves the screen as Escape does (#2003).
  renderCityActions = ({
    readOnly,
    step,
    rename,
    close,
    showOnMap,
  }: CityScreenContext): Node =>
    s(
      '<div class="city-actions"></div>',
      ...(readOnly ? [] : renderSteps(step, rename)),
      // The city on the map (#2272), a rival's too.
      h(
        s(
          `<button class="btn-secondary show-on-map">${t(
            'City.show-on-map'
          )}</button>`
        ),
        {
          click: () => showOnMap(),
        }
      ),
      h(s(`<button class="btn-secondary exit">${t('City.exit')}</button>`), {
        click: () => close(),
      })
    ),
  renderSteps = (step: (by: number) => void, rename: () => void): Node[] => [
    h(
      s(
        `<button class="btn-secondary previous">${t('City.previous')}</button>`
      ),
      {
        click: () => step(-1),
      }
    ),
    h(s(`<button class="btn-secondary rename">${t('City.rename')}</button>`), {
      click: () => rename(),
    }),
    h(s(`<button class="btn-secondary next">${t('City.next')}</button>`), {
      click: () => step(1),
    }),
  ];

/** The classic city screen: a page over the map, the yields and improvements beside the map, the meters below. */
export const classicCityLayout: CityLayout = {
  render: (city, context) =>
    cityDetails(
      city,
      context.portal,
      context.transport,
      context.chooseProduction,
      context.completeProduction,
      context.sellImprovement,
      context.changeSpecialist,
      context.readOnly,
      renderCityActions(context),
      context
    ),
  window: {
    canResize: true,
    canMaximise: true,
    classes: 'city-screen-window',
    size: 'maximised',
  },
};

export default classicCityLayout;
