import {
  City as CityData,
  CityImprovement,
  CityImprovementMaintenanceGold,
  Unit as UnitData,
  Yield,
} from '@civ-clone/ui-protocol/types';
import {
  mapTileset,
  scaleOfZoom,
  shownScale,
} from '@civ-clone/ui-assets/lib/tilesets';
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
  editQueue,
  getAutoLabel,
  getLabelForBuildable,
  getLabelForBuildableEntity,
  heldText,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import {
  growthTurns,
  renderFigures,
  renderPopulation,
  turnsText,
  yieldIcon,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { renderMap } from '@civ-clone/ui-city/components/lib/cityMapDrawing';
import {
  type CityOffers,
  renderMapSquares,
} from '@civ-clone/ui-city/components/lib/cityTileButtons';
import { renderYields } from '@civ-clone/ui-city/components/lib/cityYieldRows';
import { growthLimitText } from '@civ-clone/ui-client/components/lib/city';
import buildingIcon from '@civ-clone/ui-assets/components/lib/buildingIcon';
import SupportedUnit from '@civ-clone/ui-hud/components/SupportedUnit';
import Unit from '@civ-clone/ui-hud/components/Unit';
import button from '@civ-clone/ui-component-button/button';
import entryLink, {
  shownEntryLink,
  yieldEntryLink,
} from '@civ-clone/ui-reports/components/lib/entryLink';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import {
  BuildHold,
  queuedHold,
  turnsLeft,
} from '@civ-clone/ui-client/lib/cityTurns';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import instanceOf from '@civ-clone/ui-client/lib/instanceOf';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { openUnitSelection } from '@civ-clone/ui-client/lib/choices';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import {
  CitySectionColumn,
  drawCitySections,
} from '@civ-clone/ui-city/components/lib/citySections';
import { s } from '@dom111/element';
import { t } from 'i18next';
import tooltip from '@civ-clone/ui-component-tooltip/Tooltip';
import unitLabel from '@civ-clone/ui-client/lib/unitLabel';
import unitSummary from '@civ-clone/ui-hud/lib/unitSummary';

// The city screen under the new interface (#746): a window over the map, with a strip across the top for the city's
//  size, growth and citizens, and three columns below it (what the city makes and its units, #1224, its map, what it's
//  building and has built), with the way to the other cities in the window's footer.

const section = (heading: string, ...content: (Node | string)[]): HTMLElement =>
  s(
    `<section class="ui-city-section"><h3>${heading}</h3></section>`,
    ...content
  );

// The gold an improvement costs each turn, from the engine's upkeep yields for it.
const upkeepOf = (city: CityData, improvementId: string): number =>
  city.yields
    .filter(
      (
        cityYield: Yield | CityImprovementMaintenanceGold
      ): cityYield is CityImprovementMaintenanceGold =>
        cityYield._ === 'CityImprovementMaintenanceGold' &&
        (cityYield as CityImprovementMaintenanceGold).cityImprovement.id ===
          improvementId
    )
    .reduce((total, cityYield) => total + Math.abs(cityYield.value), 0);

// An amount of gold with its icon, the words for a screen reader.
const gold = (amount: number, label: string): HTMLElement => {
  const element = s(
      '<span class="ui-city-gold"><span class="visually-hidden"></span></span>'
    ),
    words = element.firstElementChild!;

  // Set as text, not markup: a translation is words.
  element.setAttribute('title', label);
  words.textContent = label;

  element.append(
    yieldIcon('Gold'),
    s(`<span aria-hidden="true">${localeProvider.number(amount)}</span>`)
  );

  return element;
};

// The size, the food towards the next, the garrison, and the citizens, whose specialists change on a click (#107).
const renderHeader = (
  city: CityData,
  { readOnly, changeSpecialist }: CityScreenContext
): HTMLElement => {
  const perTurn = reduceKnownYield(city.yields, 'Food'),
    garrison = city.tile.units.filter(
      (unit) => unit.player.id === city.player.id
    ).length;

  return s(
    '<header class="ui-city-header"></header>',
    s(
      '<div class="ui-city-growth"></div>',
      s(
        `<p class="ui-city-size">${t('City.Growth.size', {
          size: localeProvider.number(city.growth.size),
        })}<span class="ui-city-garrison">${t('CityWindow.garrison', {
          count: garrison,
        })}</span></p>`
      ),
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
        growthTurns(city),
        // Starving says more than the cap: the per-turn figure shows it.
        perTurn < 0 ? null : growthLimitText(city.growth)
      )
    ),
    s(
      '<div class="ui-city-citizens"></div>',
      renderPopulation(city, undefined, readOnly ? undefined : changeSpecialist)
    )
  );
};

const isWonder = (improvement: CityImprovement): boolean =>
  instanceOf(improvement, 'Wonder');

// A list of improvements, each with its upkeep, and Sell where it can be sold (#31, #684), its name a link to its
//  Civilopedia entry (#1232).
const renderImprovementList = (
  city: CityData,
  improvements: CityImprovement[],
  { readOnly, sellImprovement, transport }: CityScreenContext
): HTMLElement =>
  s(
    '<ul class="ui-city-improvements"></ul>',
    ...improvements.map((improvement) => {
      const [saleValue] = readOnly
          ? []
          : (improvement.saleValue ?? []).filter(
              (saleValue) => saleValue.resource._ === 'Gold'
            ),
        upkeep = upkeepOf(city, improvement.id);

      return s(
        '<li class="ui-city-improvement"></li>',
        buildingIcon(improvement._, isWonder(improvement)),
        // Its name opens its Civilopedia entry (#1232).
        entryLink(
          transport,
          improvement._,
          ['improvement', 'wonder'],
          getLabelForBuildableEntity(improvement),
          'name'
        ),
        upkeep > 0
          ? gold(upkeep, t('CityWindow.upkeep', { count: upkeep }))
          : '',
        saleValue
          ? h(
              button(t('City.SellImprovement.sell'), {
                variant: 'danger',
                className: 'sell',
              }),
              {
                click: () => sellImprovement(improvement, saleValue),
              }
            )
          : ''
      );
    })
  );

// The upkeep a list of improvements comes to, where it comes to any.
const renderUpkeepTotal = (
  city: CityData,
  improvements: CityImprovement[]
): HTMLElement | '' => {
  const total = improvements.reduce(
    (sum, improvement) => sum + upkeepOf(city, improvement.id),
    0
  );

  return total > 0
    ? s(
        `<p class="ui-city-upkeep-total"><span>${t(
          'CityWindow.upkeep-total'
        )}</span></p>`,
        gold(total, t('CityWindow.upkeep', { count: total }))
      )
    : '';
};

// The city's improvements, then the upkeep they come to. Its Wonders are among them, as the engine sends them, and
//  have their own section below (#746).
const renderImprovements = (
  city: CityData,
  context: CityScreenContext
): HTMLElement => {
  const improvements = city.improvements.filter(
    (improvement) => !isWonder(improvement)
  );

  if (improvements.length === 0) {
    return section(
      t('CityWindow.improvements'),
      s(`<p class="ui-city-empty">${t('CityWindow.no-improvements')}</p>`)
    );
  }

  return section(
    t('CityWindow.improvements'),
    renderImprovementList(city, improvements, context),
    renderUpkeepTotal(city, improvements)
  );
};

// The city's Wonders, where it has any (#746), and their upkeep under rules that charge any.
const renderWonders = (
  city: CityData,
  context: CityScreenContext
): HTMLElement | '' => {
  const wonders = city.improvements.filter(isWonder);

  return wonders.length === 0
    ? ''
    : section(
        t('CityWindow.wonders'),
        renderImprovementList(city, wonders, context),
        renderUpkeepTotal(city, wonders)
      );
};

// A span of text, set as text: an item's name may have an apostrophe in it.
const textSpan = (className: string, text: string): HTMLElement => {
  const span = s(`<span class="${className}"></span>`);

  span.textContent = text;

  return span;
};

// A queued item's name, with what would hold it beneath (#970), or the name alone.
const heldBeneath = (name: HTMLElement, hold: BuildHold | null): HTMLElement =>
  hold === null
    ? name
    : s(
        '<span class="ui-city-queued-text"></span>',
        name,
        textSpan('held', heldText(hold))
      );

// What the city builds after its current item (#774), each with the turns it takes at the city's production now, from
//  nothing, as it starts once the one before it is done. Its own can be moved up or down, or removed. One a rule would
//  hold says so under its name (#970), in the build menu's words: as the city is now, which is all the engine says, so
//  "can't be completed until…", never that it will wait.
const renderQueue = (
  city: CityData,
  { readOnly, transport }: CityScreenContext
): HTMLElement | '' => {
  const queue = city.build.queue ?? [],
    // The queue as the player sees it, sent with each edit, so a second click sent before the update changes nothing.
    queued = queue.map((buildItem) => buildItem.item._),
    iconButton = (
      name: 'chevron-up' | 'chevron-down' | 'close',
      label: string,
      edit: Parameters<typeof editQueue>[2]
    ): HTMLButtonElement => {
      const element = button(glyph(name), { variant: 'icon' });

      element.setAttribute('aria-label', label);
      element.title = label;

      // Gone at a press, with no question asked: the keyboard is never moved onto it (#852).
      if (edit.op === 'remove') {
        element.dataset.destructive = '';
      }

      return h(element, {
        click: () => editQueue(city.build, transport, edit),
      });
    };

  if (queue.length === 0) {
    return '';
  }

  return s(
    `<ol class="ui-city-queue" aria-label="${t('CityWindow.queue')}"></ol>`,
    ...queue.map((buildItem, index) => {
      const item = getLabelForBuildable(buildItem),
        turns = turnsLeft(
          {
            ...city.build,
            cost: buildItem.cost,
            progress: { ...city.build.progress, value: 0 },
          },
          city.yields,
          'Production'
        );

      // Named by what it is, so the keyboard stays on an item as it moves (#852).
      return s(
        `<li class="ui-city-queued" data-key="${buildItem.item._}"></li>`,
        instanceOf(buildItem.item, 'CityImprovement') ||
          instanceOf(buildItem.item, 'Wonder')
          ? buildingIcon(buildItem.item._, instanceOf(buildItem.item, 'Wonder'))
          : '',
        heldBeneath(
          textSpan('name', t('CityWindow.then', { item })),
          queuedHold(city.build, index)
        ),
        s(`<span class="turns">${turnsText(turns)}</span>`),
        ...(readOnly
          ? []
          : [
              index > 0
                ? iconButton('chevron-up', t('CityWindow.queue-up', { item }), {
                    op: 'move',
                    index,
                    to: index - 1,
                    queued,
                  })
                : '',
              index < queue.length - 1
                ? iconButton(
                    'chevron-down',
                    t('CityWindow.queue-down', { item }),
                    { op: 'move', index, to: index + 1, queued }
                  )
                : '',
              iconButton('close', t('CityWindow.queue-remove', { item }), {
                op: 'remove',
                index,
                queued,
              }),
            ])
      );
    })
  );
};

// What the city is building: its picture, name, progress and figures, and the buttons for it (#687).
const renderProduction = (
  city: CityData,
  context: CityScreenContext
): HTMLElement => {
  const {
    readOnly,
    chooseProduction,
    completeProduction,
    toggleAuto,
    toggleLock,
    transport,
  } = context;

  const building = city.build.building,
    name = building
      ? (t('City.Build.title', {
          item: getLabelForBuildable(building),
        }) as string)
      : t('CityWindow.nothing');

  return s(
    `<section class="ui-city-production${
      building ? '' : ' nothing'
    }"></section>`,
    s(
      '<header></header>',
      building && instanceOf(building.item, 'Unit')
        ? new Unit({
            ...building.item,
            player: city.player,
            improvements: [],
            busy: null,
          }).element()
        : building &&
          (instanceOf(building.item, 'CityImprovement') ||
            instanceOf(building.item, 'Wonder'))
        ? buildingIcon(building.item._, instanceOf(building.item, 'Wonder'))
        : '',
      // What it's building opens its Civilopedia entry (#2003).
      building
        ? s(
            '<h3></h3>',
            entryLink(
              transport,
              building.item._,
              ['unit', 'improvement', 'wonder'],
              name,
              '',
              getLabelForBuildable(building)
            )
          )
        : s(`<h3>${name}</h3>`),
      // A city on Auto chooses its own improvements (#194).
      city.build.auto
        ? s(`<span class="auto-marker">${t('City.Build.auto-marker')}</span>`)
        : '',
      // And one that's locked starts the same again (#1815).
      renderLockMarker(city)
    ),
    ...renderBuildProgress(city),
    renderQueue(city, context),
    // Beside Buy, which points to it: after the queue, so the queue doesn't come between them (#959).
    renderHeldNote(city),
    readOnly
      ? ''
      : s(
          '<div class="ui-city-production-actions"></div>',
          h(
            button(t(building ? 'City.Build.change' : 'City.Build.choose'), {
              variant: building ? 'secondary' : 'primary',
              hotkey: 'c',
            }),
            { click: () => chooseProduction() }
          ),
          // The price on the button, as the Buy confirmation says it (#713).
          ...city.build.spendCost.map((spendCost) =>
            h(
              describeBuy(
                city,
                button(
                  t('CityWindow.buy', {
                    cost: spendCost.value,
                    resource: t(`${spendCost.resource._}.name`, {
                      defaultValue: spendCost.resource._,
                      ns: 'yield',
                    }),
                  }),
                  { className: 'buy', hotkey: 'b' }
                )
              ),
              { click: () => completeProduction(spendCost) }
            )
          ),
          h(
            button(getAutoLabel(city.build), {
              variant: 'quiet',
              className: 'auto',
              hotkey: 'a',
            }),
            { click: () => toggleAuto() }
          ),
          renderLockToggle(city, toggleLock)
        )
  );
};

// A unit's picture, with the top of its card in its tooltip (#2003). One of the player's own units in the city is a
//  button that makes it the active unit, woken if it's fortified or sentried (#482); one the city supports, a button
//  that closes the screen and makes it the active unit on the map (#2003).
const portrait = (
  content: Node,
  unit: UnitData,
  activate: ((unit: UnitData) => void) | null,
  // Which list it's in: a unit at home is in both, as two controls that do different things.
  list: 'present' | 'supported'
): HTMLElement => {
  const label = unitLabel(unit),
    element =
      activate === null
        ? s('<span class="ui-city-unit"></span>', content)
        : h(
            s(
              '<button type="button" class="ui-city-unit btn-bare"></button>',
              content
            ),
            { click: () => activate(unit) }
          );

  element.setAttribute('aria-label', label);

  // A picture, named, where it isn't a button: the tooltip makes it one the keyboard reaches.
  if (activate === null) {
    element.setAttribute('role', 'img');
  }

  // Keyed, so one open over a unit moves to the same unit in the same list when the screen is drawn again (#2002).
  return tooltip(
    element,
    () => ({
      title: '',
      body: unitSummary(unit),
      rows: [],
    }),
    { key: `city-unit ${list} ${unit.id}` }
  );
};

// The units in the city and those it supports.
const renderUnits = (
  city: CityData,
  { portal, transport, readOnly, showUnit }: CityScreenContext
): HTMLElement => {
  const activate = (unit: UnitData) =>
    openUnitSelection([unit], transport, (chosen) =>
      portal.emit('activate-unit', chosen)
    );

  return s(
    '<div class="ui-city-units-strip"></div>',
    section(
      t('CityWindow.in-city', { count: city.tile.units.length }),
      s(
        '<div class="ui-city-units"></div>',
        ...city.tile.units.map((unit) =>
          portrait(
            new Unit(unit).element(),
            unit,
            readOnly || unit.player.id !== city.player.id ? null : activate,
            'present'
          )
        )
      )
    ),
    section(
      t('CityWindow.supported', { count: city.units.length }),
      s(
        '<div class="ui-city-units"></div>',
        ...city.units.map((unit) =>
          portrait(
            new SupportedUnit(city, unit).element(),
            unit,
            readOnly ? null : showUnit,
            'supported'
          )
        )
      )
    )
  );
};

// The other cities and renaming this one (#676, #678), the city on the map (#2272), and Exit (#2003), as the window's
//  own buttons: the chrome puts them in its footer. A rival's city, shown as it was sent, has only the map and Exit.
const renderCityButtons = ({
  readOnly,
  step,
  rename,
  close,
  showOnMap,
}: CityScreenContext): HTMLElement =>
  s(
    '<footer></footer>',
    ...(readOnly
      ? []
      : [
          h(
            button(t('City.previous'), {
              className: 'previous',
              hotkey: 'ArrowLeft',
            }),
            {
              click: () => step(-1),
            }
          ),
          h(button(t('City.rename'), { className: 'rename' }), {
            click: () => rename(),
          }),
          h(
            button(t('City.next'), { className: 'next', hotkey: 'ArrowRight' }),
            {
              click: () => step(1),
            }
          ),
        ]),
    h(button(t('City.show-on-map'), { className: 'show-on-map' }), {
      click: () => showOnMap(),
    }),
    h(button(t('City.exit'), { className: 'exit' }), {
      click: () => close(),
    })
  );

// The city's map at the map's zoom, so its squares are the size they are on the map (#1224), and never smaller than
//  twice its size, or a larger pack's own size (Civ2's, #97), however far the map is zoomed out. Its canvas is drawn
//  at the map's scale, the sharpest at its size. No wider than its column, which the stylesheet keeps.
const renderCityMap = (
  city: CityData,
  { portal, transport, readOnly }: CityScreenContext,
  offers: CityOffers
): Node => {
  const scale = scaleOfZoom(portal.zoom()),
    map = renderMap(
      portal,
      city,
      transport,
      readOnly,
      undefined,
      scale,
      offers
    ),
    canvas = (map as HTMLElement).querySelector('canvas'),
    tileset = mapTileset(city.player.world.topologyId);

  if (canvas !== null) {
    canvas.style.width = `${
      (canvas.width / scale) * Math.max(portal.zoom(), shownScale(2, tileset))
    }px`;
  }

  return map;
};

// The middle column: the city's map, or, where the map can draw the screen a view of its own (the 3D map, #2273), the
//  opening it's drawn in, with a button over each of the city's squares (`renderMapSquares`), which the map keeps over
//  the squares as it draws them. The city's own map is drawn as well, for where the screen is laid out without the
//  opening (the stylesheet shows one or the other): the map draws the city in the opening while there's room for it.
const renderCentre = (city: CityData, context: CityScreenContext): Node[] => {
  // What plugins offer for the tiles, asked once for both.
  const offers: CityOffers = new Map(),
    map = renderCityMap(city, context, offers);

  if (context.onMap === null) {
    return [map];
  }

  const { element, squares } = renderMapSquares(
      city,
      context.transport,
      offers
    ),
    opening = s('<div class="ui-city-opening"></div>', element);

  // The map can't show it, as one that's gone can't.
  if (!context.onMap.show(city, opening, squares)) {
    return [map];
  }

  return [opening, map];
};

// A game's plugins' sections (#166), after the screen's own in their column.
const renderPluginSections = (
  city: CityData,
  context: CityScreenContext,
  column: CitySectionColumn
): HTMLElement[] =>
  drawCitySections(
    city,
    context,
    column,
    shownEntryLink(context.transport)
  ).map(({ content, id, title }) => {
    const element = section(escape(title), content);

    element.dataset.citySection = id;

    return element;
  });

/** The new city screen (#746), for `City`'s `layout`. */
export const cityLayout: CityLayout = {
  render: (city, context) =>
    s(
      '<div class="ui-city"></div>',
      renderHeader(city, context),
      s(
        '<div class="ui-city-columns"></div>',
        s(
          '<div class="ui-city-left"></div>',
          section(
            t('CityWindow.yields'),
            renderYields(city, {
              labelled: true,
              link: yieldEntryLink(context.transport),
            })
          ),
          renderTradeRoutes(city),
          renderUnits(city, context),
          ...renderPluginSections(city, context, 'yields')
        ),
        s('<div class="ui-city-centre"></div>', ...renderCentre(city, context)),
        s(
          '<div class="ui-city-right"></div>',
          renderProduction(city, context),
          renderImprovements(city, context),
          renderWonders(city, context),
          ...renderPluginSections(city, context, 'production')
        )
      ),
      renderCityButtons(context)
    ),
  window: {
    canMaximise: true,
    classes: ['ui-city-window'],
    size: { width: '90vw', height: '90vh' },
  },
};

export default cityLayout;
