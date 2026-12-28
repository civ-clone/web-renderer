import {
  City as CityData,
  CityGoods,
  CityImprovement,
  Specialist,
  SpendCost,
  Unit as UnitData,
} from '@civ-clone/ui-protocol/types';
import { emit, s } from '@dom111/element';
import {
  getLabelForBuildableEntity,
  heldPurchaseText,
  heldText,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import { buildHold } from '@civ-clone/ui-client/lib/cityTurns';
import { renderFigures, turnsLeft, yieldImages } from './lib/cityYields';
import Window, {
  WindowOptions,
  closeWindowsToTheMap,
} from '@civ-clone/ui-component-window/Window';
import CityScreenModel, {
  CityQuestion,
  CityShown,
} from '@civ-clone/ui-client/game/CityScreenModel';
import { openCityBuild } from '@civ-clone/ui-client/lib/choices';
import showUnit from '@civ-clone/ui-client/lib/showUnit';
import { ask, askText } from '@civ-clone/ui-client/lib/messages';
import MapPortal, { CityOnMap } from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import button from '@civ-clone/ui-component-button/button';
import {
  canToggleLock,
  cityKeyCommand,
} from '@civ-clone/ui-client/lib/cityKeys';
import goodsName from '@civ-clone/ui-client/lib/goodsName';
import keepFocus from './lib/keepFocus';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import type { CityScreen } from '@civ-clone/ui-client/lib/openCity';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { mapTilesetOption } from '@civ-clone/ui-assets/lib/tilesets';
import { hasTileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { onTileIconsChanged } from '@civ-clone/ui-client/lib/tileIcons';

// The id of the note that a city's build can't be completed yet (#959), which its Buy buttons are described by.
const heldNoteId = (city: CityData): string => `city-held-${city.id}`,
  // The shields built up towards the item (#687). With no item chosen they are still there, kept for whatever is chosen
  //  next, so they are said on their own. A build a rule holds (#959) says what it waits for in place of its turns once
  //  paid for; before, `renderHeldNote` says so, which each layout puts just above its buttons.
  renderBuildProgress = (city: CityData): Node[] => {
    const progress = city.build.progress.value;

    if (city.build.building) {
      const perTurn = reduceKnownYield(city.yields, 'Production'),
        hold = buildHold(city.build);

      return [
        progressBar({
          group: 'Production',
          stored: progress,
          capacity: city.build.cost.value,
          perTurn,
        }),
        renderFigures(
          'Production',
          city.build,
          perTurn,
          turnsLeft(city.build, city.yields, 'Production'),
          // A build that turns the shields into gold (Capitalization, M2c) says how much, as the engine says.
          typeof city.build.goldPerTurn === 'number'
            ? t('City.Build.gold-per-turn', { count: city.build.goldPerTurn })
            : hold?.now
            ? heldText(hold)
            : null
        ),
      ];
    }

    if (progress <= 0) {
      return [];
    }

    return [
      s(
        `<p class="figures kept">${t('City.Build.stored', {
          count: progress,
        })}</p>`
      ),
    ];
  },
  // A Buy button for a build a rule holds back points to the note that says so (#959): it is said with the button, and
  //  not only seen beside it.
  describeBuy = <T extends HTMLElement>(city: CityData, buy: T): T => {
    const hold = buildHold(city.build);

    if (hold && !hold.now) {
      buy.setAttribute('aria-describedby', heldNoteId(city));
    }

    return buy;
  },
  // That a build a rule holds back can't be completed yet, while it still has something to pay (#959): placed by each
  //  layout directly above its buttons, so it sits beside Buy, which points to it. Nothing for any other build.
  renderHeldNote = (city: CityData): HTMLElement | '' => {
    const hold = city.build.building ? buildHold(city.build) : null;

    if (hold === null || hold.now) {
      return '';
    }

    const note = s(`<p class="held-note" id="${heldNoteId(city)}"></p>`);

    note.textContent = heldText(hold);

    return note;
  },
  // The production lock (#1815), beside Auto in each layout: a toggle with the lock's picture, named for a screen reader
  //  and in its tooltip, pressed while the city's production is locked.
  renderLockToggle = (
    city: CityData,
    toggle: () => void
  ): HTMLButtonElement | '' => {
    if (!canToggleLock(city)) {
      return '';
    }

    const locked = city.build.locked === true,
      element = button(`${glyph('unlock')}${glyph('lock')}`, {
        variant: 'icon',
        className: 'lock',
        hotkey: 'l',
        title: t(locked ? 'City.Build.lock-title-on' : 'City.Build.lock-title'),
      });

    element.setAttribute('aria-label', t('City.Build.lock'));
    element.setAttribute('aria-pressed', String(locked));
    element.addEventListener('click', () => toggle());

    return element;
  },
  // That the city's production is locked (#1815), beside its name, as Auto's marker is: the lock's picture, named.
  renderLockMarker = (city: CityData): HTMLElement | '' => {
    if (city.build.locked !== true) {
      return '';
    }

    const marker = s(
      `<span class="lock-marker" role="img">${glyph('lock')}</span>`
    );

    marker.setAttribute('aria-label', t('City.Build.lock-marker'));
    marker.title = t('City.Build.lock-marker');

    return marker;
  },
  // What the city supplies or demands, on a line (Civ2, #1087): goods already carried, or a demand already met, in
  //  brackets, with the words for it to point at and for a screen reader.
  renderGoods = (kind: 'supply' | 'demand', listed: CityGoods[]): Node => {
    const list = s('<span class="goods-list"></span>'),
      line = s(
        `<p class="trade-goods trade-${kind}"><span class="name">${t(
          kind === 'supply' ? 'City.trade-supplies' : 'City.trade-demands'
        )}</span></p>`,
        list
      );

    list.append(
      ...listed.flatMap(({ goods, taken }, index): (Node | string)[] => {
        const name = goodsName(goods),
          item = s(`<span class="goods${taken ? ' taken' : ''}"></span>`),
          separated = index === 0 ? [item] : [', ', item];

        if (!taken) {
          item.textContent = name;

          return separated;
        }

        const shown = s('<span aria-hidden="true"></span>'),
          said = s('<span class="visually-hidden"></span>');

        shown.textContent = plainText('City.trade-taken', { goods: name });
        said.textContent = plainText(`City.trade-${kind}-taken`, {
          goods: name,
        });
        item.title = said.textContent;
        item.append(shown, said);

        return separated;
      })
    );

    return line;
  },
  // What the city supplies and demands, under rules where cities do (Civ2's, #1087), then the routes it holds, and what
  //  each adds to its trade (#57).
  renderTradeRoutes = (city: CityData): Node | string =>
    city.tradeRoutes?.length || city.tradeGoods
      ? s(
          `<div class="trade-routes"><header>${t(
            city.tradeGoods ? 'City.trade' : 'City.trade-routes'
          )}</header></div>`,
          ...(city.tradeGoods
            ? [
                renderGoods('supply', city.tradeGoods.supplies),
                renderGoods('demand', city.tradeGoods.demands),
              ]
            : []),
          ...(city.tradeRoutes ?? []).map((route) => {
            // Already escaped by `Generic.city-name`, so not again (as `TopCitiesReport` does).
            const name = t('Generic.city-name', {
                civilization: route.civilization,
                name: route.name,
              }),
              // What the route carries, under rules that keep it (Civ2's, M2d part 2).
              goods = route.goods ? escape(goodsName(route.goods)) : null,
              { food } = route;

            // One Trade icon a point, as the city's own yields are drawn (#683), with the words for a screen reader; or
            //  Food, for a route that sends some away.
            return s(
              `<p class="trade-route"><span class="visually-hidden">${plainText(
                'City.trade-route',
                {
                  city: name,
                  context:
                    food !== undefined
                      ? 'food'
                      : goods === null
                      ? undefined
                      : 'goods',
                  food,
                  goods,
                  trade: route.trade,
                }
              )}</span><span class="name" aria-hidden="true">${name}${
                goods === null ? '' : ` (${goods})`
              }${food !== undefined && food < 0 ? ' \u2212' : ''}</span></p>`,
              ...(food === undefined
                ? yieldImages({ _: 'Trade', value: route.trade })
                : yieldImages({ _: 'Food', value: food }, true))
            );
          })
        )
      : '',
  // What the player is asked before gold is spent, or gained.
  questionText = (question: CityQuestion): string => {
    if (question.kind === 'sellImprovement') {
      return plainText('City.SellImprovement.body', {
        item: getLabelForBuildableEntity(question.improvement),
        saleValue: question.saleValue,
      });
    }

    const { hold, spendCost, treasury } = question,
      item = getLabelForBuildableEntity(question.item);

    return plainText('City.CompleteProduction.body', {
      item,
      spendCost,
      treasury,
      // A build a rule holds back says so before the gold is spent (#959), in a sentence about the item.
      ...(hold ? { context: 'held', held: heldPurchaseText(hold, item) } : {}),
    });
  };

/** What a layout of the city screen is given to draw it with: the screen's own actions, for its buttons and clicks. */
export interface CityScreenContext {
  portal: MapPortal;
  // For a layout that shows the city on the map, in a view of the screen's own (#2273), rather than drawing the city's
  //  map itself, where the map can draw one, as the 3D map can: none on the 2D map, nor for a rival's city, which the
  //  map may not have as it was sent.
  onMap: CityOnMap | null;
  transport: Transport;
  // A rival's city, as a Diplomat investigates it (#58): shown, with nothing to change.
  readOnly: boolean;
  chooseProduction(): void;
  completeProduction(spendCost: SpendCost): void;
  sellImprovement(improvement: CityImprovement, saleValue: SpendCost): void;
  changeSpecialist(specialist: Specialist): void;
  toggleAuto(): void;
  // The production lock on or off (#1815).
  toggleLock(): void;
  step(by: number): void;
  rename(): void;
  // Keeps a window a section opens, a question say, to close with the screen. Gives it back.
  closesWithScreen<Open extends Opened>(opened: Open): Open;
  // The screen closed, as Escape closes it (#2003).
  close(): void;
  // The screen closed and `unit`, one the city supports, brought into view on the map, and made the active unit there,
  //  as a click on it there does, if it can still move this turn (#2003). Nothing on a rival's city.
  showUnit(unit: UnitData): void;
  // The screen closed, with any report or city screen it was opened over, and the map centred on the city it shows now
  //  (#2272). A rival's city too, as it changes nothing.
  showOnMap(): void;
}

/**
 * How the city's window is laid out: its contents, drawn afresh for each update, and the window itself. What it does (its
 *  keys, and all `CityScreenModel` does) is the same whatever the layout (#746).
 */
export interface CityLayout {
  render(city: CityData, context: CityScreenContext): Node;
  window: WindowOptions;
}

// Civ1's limit (`F23_0000_0000_CityNameDialog`). The worker holds to it too: this only stops a longer name being typed.
const cityNameMaxLength = 12;

/** A city's screen in a window, for `CityScreenModel`: an interface that wants one gives it a layout (`cityWindow`). */
export class City extends Window {
  #context: CityScreenContext;
  #layout: CityLayout;
  #model: CityScreenModel;
  // The map's art chosen again while the screen is open (#1118): its map and units are drawn again with it.
  #stopFollowingArt: () => void;
  // Or the icons of what plugins mark the tiles with shown or hidden (#2160), which its map is drawn with.
  #stopFollowingTileIcons: () => void;

  /**
   * With `readOnly`, as for a rival's city a Diplomat has investigated (#58), the screen shows the city as it was sent
   * and changes nothing: no production, worked tiles, specialists or buying, and no updates. `layout` is how it's drawn
   * (#746), as there is no default (#861).
   */
  constructor(
    city: CityData,
    portal: MapPortal,
    transport: Transport,
    { readOnly = false, layout }: { readOnly?: boolean; layout: CityLayout }
  ) {
    const model = new CityScreenModel(
        city,
        transport,
        {
          show: (city, why) => this.#show(city, why),
          lost: () => this.close(),
          chooseBuild: (build, available) =>
            openCityBuild(build, available, transport, () =>
              this.element().focus()
            ),
          confirm: (question, yes) =>
            ask({
              title: plainText('ConfirmationWindow.Generic.title'),
              text: questionText(question),
              onYes: yes,
            }),
          askName: (name, given) =>
            askText({
              title: plainText('City.Rename.title'),
              label: plainText('City.Rename.label'),
              value: name,
              maxLength: cityNameMaxLength,
              onGiven: given,
              name: 'city-name',
            }),
        },
        { readOnly }
      ),
      context: CityScreenContext = {
        portal,
        onMap: readOnly ? null : portal.cityView?.() ?? null,
        transport,
        readOnly,
        chooseProduction: () => void model.chooseProduction(),
        completeProduction: (spendCost) => model.completeProduction(spendCost),
        sellImprovement: (improvement, saleValue) =>
          model.sellImprovement(improvement, saleValue),
        changeSpecialist: (specialist) => model.changeSpecialist(specialist),
        toggleAuto: () => model.toggleAuto(),
        toggleLock: () => model.toggleLock(),
        step: (by) => model.step(by),
        rename: () => model.rename(),
        closesWithScreen: (opened) => model.keep(opened),
        close: () => this.close(),
        showUnit: (unit) => {
          if (readOnly) {
            return;
          }

          this.close();
          showUnit(unit, portal, transport);
        },
        showOnMap: () => {
          // The city shown now, which Previous and Next change without opening the screen again.
          const { x, y } = model.city().tile;

          this.close();
          closeWindowsToTheMap();
          portal.setCenter(x, y);
        },
      };

    super(
      // The title is HTML, and a name the player typed (#676) is text.
      escape(cityName(city)),
      layout.render(city, context),
      layout.window
    );

    this.#context = context;
    this.#layout = layout;
    this.#model = model;

    model.follow();

    this.#stopFollowingArt = options.onChange((key): void => {
      if (
        key ===
        mapTilesetOption(model.city().player?.world?.topologyId ?? 'square')
      ) {
        this.#redraw();
      }
    });

    this.#stopFollowingTileIcons = onTileIconsChanged((): void => {
      if (hasTileMarks()) {
        this.#redraw();
      }
    });

    this.on('keydown', (event) => this.#keydown(event, readOnly));
  }

  #draw(city: CityData): void {
    this.update(this.#layout.render(city, this.#context));
  }

  // Drawn again as it is, the keyboard staying on the control it was on.
  #redraw(): void {
    const restoreFocus = keepFocus(this.element());

    this.#draw(this.#model.city());
    restoreFocus();
  }

  #keydown(event: KeyboardEvent, readOnly: boolean): void {
    const on = (selector: string): boolean =>
        event.target instanceof HTMLElement &&
        event.target.closest(selector) !== null,
      model = this.#model,
      command = cityKeyCommand(
        {
          key: event.key,
          modified: event.ctrlKey || event.altKey || event.metaKey,
          onControl: on('button, [role="button"], input, select'),
          inField: on('input, select, textarea'),
        },
        model.city(),
        readOnly
      );

    if (command === null) {
      return;
    }

    if (command === 'close') {
      this.close();

      return;
    }

    if (command === 'buy') {
      const [buy] = this.queryAll('button.buy');

      if (buy === undefined) {
        return;
      }

      emit(buy, new MouseEvent('click'));
    } else if (command === 'chooseProduction') {
      void model.chooseProduction();
    } else if (command === 'toggleAuto') {
      model.toggleAuto();
    } else if (command === 'toggleLock') {
      model.toggleLock();
    } else if (command === 'previous' || command === 'next') {
      model.step(command === 'previous' ? -1 : 1);
    } else {
      model.changeSpecialist(command.changeSpecialist);
    }

    event.preventDefault();
    event.stopPropagation();
  }

  #show(city: CityData, why: CityShown): void {
    // Read before the redraw, which takes away whatever had the focus inside the screen.
    const focusedWindow =
        document.activeElement?.closest('dialog.window') ?? null,
      // The control the keyboard is on, to put it back on its like in what is drawn next (#852).
      restoreFocus = keepFocus(this.element());

    // A name changed (#676) shows at once.
    this.setTitle(escape(cityName(city)));
    this.#draw(city);

    // Filled again for the next city, rather than closed and opened (#678): the buttons it was pressed with have gone
    //  with the redraw.
    if (why === 'stepped') {
      this.element().focus();

      return;
    }

    // Back to the screen if the redraw took it from inside it. Not from a window open over the screen, a
    //  production picker or a confirmation, where the next Enter is meant for that window (#484); and for a
    //  change to the player's gold alone, which can come at any time, not from anywhere else either (#503).
    if (
      !restoreFocus() &&
      (focusedWindow === this.element() ||
        (focusedWindow === null && why !== 'gold'))
    ) {
      this.element().focus();
    }
  }

  override close(): void {
    // The screen's own view of the map goes with it (#2273).
    this.#context.onMap?.release();
    this.#model.close();
    this.#stopFollowingArt();
    this.#stopFollowingTileIcons();

    super.close();
  }
}

/** An interface's `cityScreen` that's a window with this layout. */
export const cityWindow =
  (layout: CityLayout): CityScreen =>
  (city, portal, transport, { readOnly }) =>
    new City(city, portal, transport, { readOnly, layout });

// Drawn by the new layout too (#746).
export {
  describeBuy,
  renderBuildProgress,
  renderHeldNote,
  renderLockMarker,
  renderLockToggle,
  renderTradeRoutes,
};

export default City;
