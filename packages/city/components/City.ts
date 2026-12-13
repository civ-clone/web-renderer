import {
  City as CityData,
  CityImprovement,
  Player,
  Specialist,
  SpendCost,
  Unit as UnitData,
} from '@civ-clone/ui-protocol/types';
import { emit, s } from '@dom111/element';
import {
  getLabelForBuildableEntity,
  heldPurchaseText,
  heldText,
  toggleAuto,
  toggleLock,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import { buildHold } from '@civ-clone/ui-client/lib/cityTurns';
import { renderFigures, turnsLeft, yieldImages } from './lib/cityYields';
import Window, { WindowOptions } from '@civ-clone/ui-component-window/Window';
import CityBuildAvailable from '@civ-clone/ui-protocol/Requests/CityBuildAvailable';
import { openCityBuild, openUnitSelection } from './choices';
import CityNameWindow from './CityNameWindow';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import MapPortal, { CityOnMap } from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import button from '@civ-clone/ui-component-button/button';
import instanceOf from '@civ-clone/ui-client/lib/instanceOf';
import keepFocus from './lib/keepFocus';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { specialistForKey } from '@civ-clone/ui-client/lib/specialists';
import { t } from 'i18next';
import watchCity from './lib/watchCity';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { mapTilesetOption } from '@civ-clone/ui-assets/lib/tilesets';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';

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
        `<p class="figures">${t('City.Build.stored', { count: progress })}</p>`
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
  // Whether the city's production lock can be toggled (#1815): while it builds a unit, the only kind of item it can
  //  build again (read from the item's kind, as sent), or while it's locked, so a lock can always be undone.
  canToggleLock = (city: CityData): boolean =>
    city.build.locked === true ||
    instanceOf(city.build.building?.item ?? null, 'Unit'),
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
  // The routes this city holds, and what each adds to its trade (#57).
  renderTradeRoutes = (city: CityData): Node | string =>
    city.tradeRoutes?.length
      ? s(
          `<div class="trade-routes"><header>${t(
            'City.trade-routes'
          )}</header></div>`,
          ...city.tradeRoutes.map((route) => {
            // Already escaped by `Generic.city-name`, so not again (as `TopCitiesReport` does).
            const name = t('Generic.city-name', {
                civilization: route.civilization,
                name: route.name,
              }),
              // What the route carries, under rules that keep it (Civ2's, M2d part 2).
              goods = route.goods
                ? escape(
                    t(`TradeRoute.goods.${route.goods}`, {
                      defaultValue: route.goods,
                    })
                  )
                : null;

            // One Trade icon a point, as the city's own yields are drawn (#683), with the words for a screen reader.
            return s(
              `<p class="trade-route"><span class="visually-hidden">${t(
                'City.trade-route',
                {
                  city: name,
                  context: goods === null ? undefined : 'goods',
                  goods,
                  trade: route.trade,
                  interpolation: { escapeValue: false },
                }
              )}</span><span class="name" aria-hidden="true">${name}${
                goods === null ? '' : ` (${goods})`
              }</span></p>`,
              ...yieldImages({ _: 'Trade', value: route.trade })
            );
          })
        )
      : '',
  // The step through the player's cities, in the order the engine lists them, wrapping at either end (#678).
  steppedCity = (cities: CityData[], city: CityData, by: number): CityData => {
    const index = cities.findIndex(({ id }) => id === city.id);

    if (index === -1 || cities.length < 2) {
      return city;
    }

    return cities[(index + by + cities.length) % cities.length]!;
  },
  // Enter or X closes the screen, but Enter on a focused button presses that button instead (#484).
  closesScreen = (event: KeyboardEvent): boolean =>
    ['Enter', 'x', 'X'].includes(event.key) &&
    !(
      event.key === 'Enter' &&
      event.target instanceof HTMLElement &&
      event.target.closest('button, [role="button"], input, select') !== null
    ),
  getTreasuryForYield = (player: Player, yieldName: string) =>
    player.treasuries.filter((treasury) => treasury.yield._ === yieldName)[0];

/** What a layout of the city screen is given to draw it with: the screen's own actions, for its buttons and clicks. */
export interface CityScreenContext {
  portal: MapPortal;
  // For a layout that opens the screen onto the map rather than drawing the city's map itself (#1444), where the map
  //  can show a city through one, as the 3D map can: none on the 2D map, nor for a rival's city, which the map may
  //  not have as it was sent.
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
  // The screen closed, as Escape closes it (#2003).
  close(): void;
  // The screen closed and `unit`, one the city supports, brought into view on the map, and made the active unit there,
  //  as a click on it there does, if it can still move this turn (#2003). Nothing on a rival's city.
  showUnit(unit: UnitData): void;
}

/**
 * How the city screen is laid out: its contents, drawn afresh for each update, and its window. The screen's behaviour
 *  (its keys, following the city, stepping through the player's cities, buying, selling and renaming) is the same
 *  whatever the layout (#746).
 */
export interface CityLayout {
  render(city: CityData, context: CityScreenContext): Node;
  window: WindowOptions;
}

export class City extends Window {
  #city: CityData;
  // Whether the city screen is waiting for what the city can build, to open the production picker (#484).
  #choosingProduction = false;
  #context: CityScreenContext;
  #layout: CityLayout;
  #portal: MapPortal;
  #readOnly: boolean;
  // Whether a specialist has been changed and the city not yet updated with it. Changing one replaces it, so a second
  //  change sent before then would name a specialist the city no longer has, and be lost (#484).
  #specialistChanging = false;
  #transport: Transport;
  // None for a rival's city, which isn't kept up to date.
  #unwatch: (() => void) | null = null;
  // The map's art chosen again while the screen is open (#1118): its map and units are drawn again with it.
  #stopFollowingArt: () => void;

  /**
   * With `readOnly`, as for a rival's city a Diplomat has investigated (#58), the screen shows the city as it was sent
   * and changes nothing: no production, worked tiles, specialists or buying, and no updates. `layout` is how it's drawn
   * (#746): the interface's own, from its `cityScreen` slot (`openCity`), as there is no default (#861).
   */
  constructor(
    city: CityData,
    portal: MapPortal,
    transport: Transport,
    { readOnly = false, layout }: { readOnly?: boolean; layout: CityLayout }
  ) {
    const context: CityScreenContext = {
      portal,
      onMap: readOnly ? null : portal.holdCity?.() ?? null,
      transport,
      readOnly,
      chooseProduction: () => this.changeProduction(),
      completeProduction: (spendCost) => this.completeProduction(spendCost),
      sellImprovement: (improvement, saleValue) =>
        this.sellImprovement(improvement, saleValue),
      changeSpecialist: (specialist) => this.#changeSpecialist(specialist),
      toggleAuto: () => toggleAuto(this.#city.build, transport),
      toggleLock: () => toggleLock(this.#city.build, transport),
      step: (by) => this.step(by),
      rename: () => this.rename(),
      close: () => this.close(),
      showUnit: (unit) => {
        if (readOnly) {
          return;
        }

        this.close();

        // Brought into view, and made the active unit only where it can still move this turn: woken first, as a click
        //  on it on the map does, if it's sleeping or fortified (#482). One with no moves left is only looked at. Moves
        //  left is the worker client's own test of a unit that can still act (`ActionsState`), as the engine's list of
        //  them (the player's `ActiveUnit`/`InactiveUnit` actions) doesn't reach the city screen.
        portal.setCenter(unit.tile.x, unit.tile.y);

        if (unit.moves.value > 0) {
          openUnitSelection([unit], transport, (chosen) =>
            portal.emit('activate-unit', chosen)
          );
        }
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
    this.#city = city;
    this.#portal = portal;
    this.#readOnly = readOnly;
    this.#transport = transport;

    if (!readOnly) {
      this.#watch();
    }

    this.#stopFollowingArt = options.onChange((key): void => {
      if (
        key ===
        mapTilesetOption(this.#city.player?.world?.topologyId ?? 'square')
      ) {
        const restoreFocus = keepFocus(this.element());

        this.update(this.#details(this.#city));
        restoreFocus();
      }
    });

    this.on('keydown', (event) => {
      if (readOnly) {
        if (closesScreen(event)) {
          this.close();
        }

        return;
      }

      if (['c', 'C'].includes(event.key)) {
        this.changeProduction();

        event.preventDefault();
        event.stopPropagation();
      }

      // Auto on or off (#194).
      if (['a', 'A'].includes(event.key)) {
        toggleAuto(this.#city.build, this.#transport);

        event.preventDefault();
        event.stopPropagation();
      }

      // The production lock on or off (#1815), for the unit the city is building.
      if (['l', 'L'].includes(event.key) && canToggleLock(this.#city)) {
        toggleLock(this.#city.build, this.#transport);

        event.preventDefault();
        event.stopPropagation();
      }

      if (['b', 'B'].includes(event.key)) {
        const buyButtons = this.queryAll('button.buy');

        if (!buyButtons.length) {
          return;
        }

        // TODO: handle this scenario properly
        // if (buyButtons.length > 1) {
        //
        // }

        emit(buyButtons[0]!, new MouseEvent('click'));

        event.preventDefault();
        event.stopPropagation();
      }

      // The previous or next city (#678). Not inside a field, where they move the caret.
      if (
        ['ArrowLeft', 'ArrowRight'].includes(event.key) &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !(
          event.target instanceof HTMLElement &&
          event.target.closest('input, select, textarea') !== null
        )
      ) {
        this.step(event.key === 'ArrowLeft' ? -1 : 1);

        event.preventDefault();
        event.stopPropagation();

        return;
      }

      if (!event.ctrlKey && !event.altKey && !event.metaKey) {
        const specialist = specialistForKey(
          event.key,
          this.#city.specialists ?? []
        );

        if (specialist) {
          this.#changeSpecialist(specialist);

          event.preventDefault();
          event.stopPropagation();
        }
      }

      if (closesScreen(event)) {
        this.close();
      }
    });
  }

  #details(city: CityData): Node {
    return this.#layout.render(city, this.#context);
  }

  // The player's cities as the page holds them now, which a step goes through (#678).
  #cities(): CityData[] {
    return this.#city.player.cities ?? [this.#city];
  }

  #watch(): void {
    this.#unwatch = watchCity(this.#city, {
      update: (updatedCity, _data, goldOnly) => {
        // Read before the redraw, which takes away whatever had the focus inside the screen.
        const focusedWindow =
            document.activeElement?.closest('dialog.window') ?? null,
          // The control the keyboard is on, to put it back on its like in what is drawn next (#852).
          restoreFocus = keepFocus(this.element());

        this.#city = updatedCity;

        // A name changed (#676) shows at once.
        this.setTitle(escape(cityName(updatedCity)));
        this.update(this.#details(updatedCity));

        // The specialists drawn now are the city's latest, so they can be changed again.
        this.#specialistChanging = false;

        // Back to the screen if the redraw took it from inside it. Not from a window open over the screen, a
        //  production picker or a confirmation, where the next Enter is meant for that window (#484); and for a
        //  change to the player's gold alone, which can come at any time, not from anywhere else either (#503).
        if (
          !restoreFocus() &&
          (focusedWindow === this.element() ||
            (focusedWindow === null && !goldOnly))
        ) {
          this.element().focus();
        }
      },
      // Captured or destroyed.
      close: () => this.close(),
    });
  }

  /**
   * Shows the player's city `by` places along from this one, wrapping at either end (#678). The screen is filled
   * again for it rather than closed and opened, and starts afresh: watching that city, with no specialist change or
   * production picker of the last one's outstanding.
   */
  step(by: number): void {
    if (this.#readOnly) {
      return;
    }

    const city = steppedCity(this.#cities(), this.#city, by);

    if (city === this.#city || city.id === this.#city.id) {
      return;
    }

    this.#unwatch?.();

    this.#city = city;
    this.#choosingProduction = false;
    this.#specialistChanging = false;

    this.setTitle(escape(cityName(city)));
    this.update(this.#details(city));
    this.#watch();

    // The buttons it was pressed with have gone with the redraw.
    this.element().focus();
  }

  // The "City name" box, and the name it gives sent to the worker, which decides whether it stands (#676).
  rename(): void {
    if (this.#readOnly) {
      return;
    }

    const city = this.#city,
      shown = cityName(city);

    // The name as shown, which a translation may have changed: left as it is, it is not a new name.
    new CityNameWindow(shown, (name) => {
      if (name === shown) {
        return;
      }

      this.#transport.send('action', {
        name: 'RenameCity',
        id: city.id,
        cityName: name,
      });
    });
  }

  async changeProduction(): Promise<void> {
    // Asked again before the first answer came: one picker is enough (#484).
    if (this.#choosingProduction) {
      return;
    }

    this.#choosingProduction = true;

    const cityBuild = this.#city.build;

    let available;

    try {
      available = await this.#transport.request(
        new CityBuildAvailable(cityBuild.id)
      );
    } catch (error) {
      // Not answered: the player has been told, and can ask again (#580).
      unlessRequestFailed(error);

      return;
    } finally {
      // Not once the screen has stepped on, which has cleared it already, and may be asking for the next city (#678).
      if (this.#city.build.id === cityBuild.id) {
        this.#choosingProduction = false;
      }
    }

    // Closed while waiting: the picker would open over the map (#484). Or moved on to another city (#678), which the
    //  list isn't for.
    if (!this.element().isConnected || this.#city.build.id !== cityBuild.id) {
      return;
    }

    openCityBuild(this.#city.build, available, this.#transport, () =>
      this.element().focus()
    );
  }

  #changeSpecialist(specialist: Specialist): void {
    if (this.#specialistChanging) {
      return;
    }

    this.#specialistChanging = true;

    this.#transport.send('action', {
      name: 'ChangeSpecialist',
      id: specialist.id,
    });
  }

  override close(): void {
    // The map goes back to where it was, if the screen was opened onto it (#1444).
    this.#context.onMap?.release();
    this.#unwatch?.();
    this.#stopFollowingArt();

    super.close();
  }

  completeProduction(spendCost: SpendCost): void {
    // The city the confirmation is for, whichever the screen has stepped to by the time it's answered (#678).
    const city = this.#city,
      cityBuild = city.build;

    if (!cityBuild.building) {
      return;
    }

    // The engine only asks for a yield the player keeps a treasury of.
    const treasury = getTreasuryForYield(city.player, spendCost.resource._)!;

    // A build a rule holds back says so before the gold is spent (#959), in a sentence about the item.
    const hold = buildHold(cityBuild),
      item = getLabelForBuildableEntity(cityBuild.building.item);

    new ConfirmationWindow(
      t('ConfirmationWindow.Generic.title'),
      t('City.CompleteProduction.body', {
        item,
        spendCost,
        treasury,
        ...(hold
          ? { context: 'held', held: heldPurchaseText(hold, item) }
          : {}),
      }),
      () =>
        this.#transport.send('action', {
          name: 'CompleteProduction',
          id: cityBuild.id,
          treasury: treasury.id,
        })
    );
  }

  sellImprovement(improvement: CityImprovement, saleValue: SpendCost): void {
    // As for buying: the city it was opened for (#678).
    const city = this.#city,
      // As above: a yield the player keeps a treasury of.
      treasury = getTreasuryForYield(city.player, saleValue.resource._)!;

    new ConfirmationWindow(
      t('ConfirmationWindow.Generic.title'),
      t('City.SellImprovement.body', {
        item: getLabelForBuildableEntity(improvement),
        saleValue,
      }),
      () =>
        this.#transport.send('action', {
          name: 'SellImprovement',
          id: city.id,
          improvement: improvement.id,
          treasury: treasury.id,
        })
    );
  }
}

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
