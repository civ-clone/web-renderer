import {
  Glide,
  MapPress,
  Pinch,
  WheelTurn,
} from '@civ-clone/ui-widgets/lib/mapGestures';
import { Coordinate, Tile, Unit } from '@civ-clone/ui-protocol/types';
import {
  TooltipContent,
  hideTooltip,
  showTooltipOver,
  tooltipOpenOver,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import {
  ZOOM_STEP,
  mapTileset,
  zoomFor,
  zoomOption,
} from '@civ-clone/ui-assets/lib/tilesets';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import {
  clickSquare,
  pickPrompt,
  tooltipAbout,
  tooltipContent,
} from './lib/mapSquares';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import Portal from '@civ-clone/ui-map/components/Portal';
import { Rect } from '@civ-clone/ui-map/lib/viewport';
import prefersReducedMotion from '@civ-clone/ui-map/lib/reducedMotion';
import mapMenus from '@civ-clone/ui-client/lib/mapMenus';
import { t } from 'i18next';

// What a press, the wheel and a pinch do to the map is shared with the 3D map (`@civ-clone/ui-widgets/lib/mapGestures`).

// How long the mouse rests on a city's banner, or a square, before its tooltip opens, as the shared tooltip's (#742).
const HOVER_TOOLTIP_DELAY = 400;

// Safari's `GestureEvent` (#1138), which isn't in the DOM's types: a trackpad's pinch, `scale` times the size it was
//  when it began, and where on the page it is (on a Mac: iOS's has no `clientX` or `clientY`).
type GestureEvent = UIEvent & {
  scale: number;
  clientX?: number;
  clientY?: number;
};

// The zoom the wheel or the keys have asked for, waiting for the next frame (#1101), the set it's for, and where on the
//  canvas to keep still.
type PendingZoom = {
  zoom: number;
  tileset: TilesetDescriptor;
  anchor?: Coordinate;
};

// What the mouse rests on that has a tooltip: one of your cities' banners (#747), or a square (#748). The key says which
//  (a city by its id, as its data is replaced as it changes), `tile` is the square it's about, `box` where on the canvas
//  the tooltip opens over.
type HoverSubject = {
  key: string;
  tile: Coordinate;
  box: Rect;
  content: () => TooltipContent;
};

// The subject the mouse rests on, where the mouse is last seen on the canvas and in the window, and the wait before its
//  tooltip opens.
type Hover = {
  key: string;
  tile: Coordinate;
  offsetX: number;
  offsetY: number;
  clientX: number;
  clientY: number;
  timer: number | null;
};

// A square being chosen for a long-range order (M2b): which squares it takes, what is done with the one clicked, and the
//  window that says so, whose closing gives up.
type Picking = {
  accept: (tile: Tile) => boolean;
  onPick: (tile: Tile) => void;
  window: { close(): void } | null;
};

export class GamePortal extends Portal {
  #activeUnit: Unit | null = null;
  #picking: Picking | null = null;
  #press = new MapPress({
    hold: (event) => this.#heldAt(event),
    // The map follows the pointer, so the view moves the opposite way: as far on the canvas as the pointer moved on the
    //  page, which is further when the canvas is shown smaller (#1063).
    drag: ({ dx, dy }) => this.scrollBy(...this.toCanvas(dx, dy)),
    click: (event) => this.#click(event),
    // The map stops where it was let go for a player who has asked for less motion (#856).
    flick: (velocity) => {
      if (!prefersReducedMotion()) {
        this.glide(velocity);
      }
    },
  });
  // A map let go while moving carries on, as a drag moves it.
  #glide = new Glide((dx: number, dy: number): void =>
    this.scrollBy(...this.toCanvas(dx, dy))
  );
  #hover: Hover | null = null;
  #pendingZoom: PendingZoom | null = null;
  #wheelTurn = new WheelTurn();
  // A pinch in Safari over the map (#1138), measured in the set the map is drawn with.
  #gesture = new Pinch<TilesetDescriptor>();
  #zoomFrame: number | null = null;
  #waiting = false;

  /**
   * Takes the next click on a square `accept` allows for `onPick` (a long-range order's target, M2b), instead of what a
   *  click does: a window says what for (`prompt`), and closing it, or Escape, gives up. A click on any other square
   *  does nothing. The map's cursor is a crosshair meanwhile. Choosing again gives up the last.
   */
  pickTile(
    accept: (tile: Tile) => boolean,
    onPick: (tile: Tile) => void,
    prompt: string
  ): void {
    this.#endPicking();

    const picking: Picking = { accept, onPick, window: null };

    this.#picking = picking;
    this.canvas().classList.add('picking-tile');

    picking.window = pickPrompt(prompt, () => {
      if (this.#picking === picking) {
        this.#picking = null;
        this.canvas().classList.remove('picking-tile');
      }
    });
  }

  /** Whether a square is being chosen for a long-range order. */
  picking(): boolean {
    return this.#picking !== null;
  }

  /** Gives up choosing a square, if one is being chosen: the window goes, and a click is a click again. */
  endPicking(): void {
    this.#endPicking();
  }

  #endPicking(): void {
    const picking = this.#picking;

    if (picking === null) {
      return;
    }

    this.#picking = null;
    this.canvas().classList.remove('picking-tile');
    picking.window?.close();
  }

  protected override bindEvents(): void {
    // A tooltip goes with anything that moves the map under it, a press, a key, or the mouse leaving.
    this.on('focus-changed', () => this.endHover());
    this.listen('pointerleave', () => this.endHover());

    this.listen('pointerup', (event) => {
      // Only the primary pointer drives the map: a second finger landing or
      // lifting mid-gesture must not end the first finger's drag, or count as
      // a click of its own.
      if (event.isPrimary) {
        this.#press.end(event);
      }
    });

    // A right-click opens the same menu at once, without the hold, in place of the browser's own, where the interface's
    //  does (#808).
    this.listen('contextmenu', (event) => {
      const menus = mapMenus.current();

      if (!menus.unitMenuOnRightClick) {
        return;
      }

      event.preventDefault();

      // One a long press has already opened: a touch's `contextmenu` arrives after the hold that opened it.
      if (menus.isOpen()) {
        return;
      }

      const tile = this.tileAt(...this.toCanvas(event.offsetX, event.offsetY));

      // Nothing to offer: the press is left as it was, a tap or a drag.
      if (tile === null || this.#activeUnit === null) {
        return;
      }

      this.#press.drop();
      this.endHover();
      this.#endPicking();

      menus.unitMenu(
        this,
        event.clientX,
        event.clientY,
        this.#activeUnit,
        tile,
        this.transport(),
        false
      );
    });

    // The wheel, or a trackpad's pinch, zooms the map about the pointer (#1101). Not passive: over the map, it's the
    //  map's, and neither scrolls the page nor, with Ctrl as a pinch sends it, zooms the page.
    this.listen('wheel', (event: WheelEvent) => this.#wheel(event), {
      passive: false,
    });

    // Safari's trackpad pinch comes as gestures instead (#1138), which would zoom the page.
    this.listen(
      'gesturestart',
      (event: Event) => this.#pinch(event as GestureEvent, 'start'),
      { passive: false }
    );
    this.listen(
      'gesturechange',
      (event: Event) => this.#pinch(event as GestureEvent, 'change'),
      { passive: false }
    );
    this.listen(
      'gestureend',
      (event: Event) => this.#pinch(event as GestureEvent, 'end'),
      { passive: false }
    );

    // Prevent dragging address bar down by accident
    this.listen('touchstart', (event) => event.preventDefault());

    this.listen('pointerdown', (event) => {
      event.preventDefault();

      this.endHover();

      if (!event.isPrimary) {
        return;
      }

      // A right-click that opens the unit's menu (#808) is the menu's, not a press on the map: some browsers send its
      //  `contextmenu` only once the button is up, which would otherwise be a click on the square first.
      if (event.button === 2 && mapMenus.current().unitMenuOnRightClick) {
        // Not under the menu it's about to open.
        this.stopGlide();

        return;
      }

      // Catching a gliding map stops it where it is, as it would a real one.
      this.stopGlide();

      this.#press.begin(event);

      // The press is the map's until it is let go, wherever that is: over the
      // sidebar, off the window or on a window opened under the pointer.
      // Released there without it, the map kept following the mouse with no
      // button held (#490).
      this.canvas().setPointerCapture(event.pointerId);
    });

    this.listen('pointermove', (event) => {
      if (this.#press.pressed()) {
        this.#press.move(event);

        return;
      }

      // No tooltip over an open menu (#808).
      if (mapMenus.current().isOpen()) {
        this.endHover();

        return;
      }

      this.hover(event);
    });

    this.listen('pointercancel', (event) => {
      if (event.isPrimary) {
        this.#press.cancel(event);
      }
    });
  }

  // A press let go where it began.
  #click(event: PointerEvent): void {
    const realTarget = document.elementFromPoint(event.clientX, event.clientY);

    if (realTarget?.matches('.unit-actions *')) {
      return;
    }

    const [x, y] = this.toCanvas(event.offsetX, event.offsetY),
      tile = this.tileAt(x, y),
      // A city's banner hangs past its tile, over its neighbours (#747).
      bannerCity = this.cityAt(x, y);

    if (tile !== null) {
      this.emit('tile-clicked', tile.x, tile.y);
    }

    // Choosing a tile for a long-range order (M2b): the click is for that, and only a tile it takes is taken.
    if (this.#picking !== null) {
      const picking = this.#picking;

      if (tile !== null && picking.accept(tile)) {
        this.#endPicking();
        picking.onPick(tile);
      }

      return;
    }

    // What a click does, as on the 3D map.
    clickSquare(this, tile, bannerCity);
  }

  // What a press does if it's held still: the active unit's menu for the tile under it, where there are both.
  #heldAt(event: PointerEvent): (() => boolean) | null {
    const tile = this.tileAt(...this.toCanvas(event.offsetX, event.offsetY)),
      { x, y } = event;

    if (tile === null || this.#activeUnit === null) {
      return null;
    }

    return () => {
      // A long press now, not a drag: moving would slide the map out from under the menu.
      this.#press.drop();

      // The unit's menu is another way to give it orders: choosing a tile for one ends (M2b).
      this.#endPicking();

      // The interface's menu over the press (#808, #860).
      mapMenus
        .current()
        .unitMenu(
          this,
          x,
          y,
          this.#activeUnit as Unit,
          tile,
          this.transport(),
          true
        );

      return true;
    };
  }

  /**
   * Zooms the map `steps` tenths in, or out where it's less than none (#1101), within its set's range (`zoomFor`), and
   *  keeps the zoom as the Options slider does (`zoomOption`). About `anchor`, in the page's px from the canvas's top
   *  left corner, which stays over the same spot, or else the middle.
   *
   * Applied on the next frame: a fast wheel or a key held down asks many times a frame, and a new whole scale redraws
   *  every layer, so what's asked within one frame adds up and is drawn once.
   */
  zoomBy(steps: number, anchor?: Coordinate): void {
    const tileset = mapTileset(this.world().topologyId()),
      from = this.#zoomAsked(tileset),
      zoom = zoomFor(tileset, from + steps * ZOOM_STEP);

    if (zoom === from) {
      return;
    }

    this.#pendingZoom = { zoom, tileset, anchor };

    if (this.#zoomFrame !== null) {
      return;
    }

    this.#zoomFrame = window.requestAnimationFrame(() => {
      const pending = this.#pendingZoom;

      this.#zoomFrame = null;
      this.#pendingZoom = null;

      // Nothing waiting, or it was asked for in the art the map was drawn with before it changed.
      if (
        pending === null ||
        pending.tileset !== mapTileset(this.world().topologyId())
      ) {
        return;
      }

      options.set(zoomOption(pending.tileset), pending.zoom);
      this.setZoom(pending.zoom, pending.anchor);
    });
  }

  /**
   * The zoom the map will be at on the next frame: what's waiting for it, or else its zoom now. Asked for since the
   *  map's art changed (#1118), what's waiting is the other set's, and is forgotten.
   */
  #zoomAsked(tileset: TilesetDescriptor): number {
    return this.#pendingZoom?.tileset === tileset
      ? this.#pendingZoom.zoom
      : this.zoom();
  }

  /**
   * Safari's trackpad pinch over the map (#1138): the zoom follows the fingers, the size it began at times how far
   *  they've spread, in tenths, about where they are.
   */
  #pinch(event: GestureEvent, phase: 'start' | 'change' | 'end'): void {
    event.preventDefault();

    if (phase === 'end') {
      this.#gesture.end();

      return;
    }

    const tileset = mapTileset(this.world().topologyId()),
      asked = this.#zoomAsked(tileset);

    if (phase === 'start') {
      // Held still where the fingers are, which a glide would carry off. On a touch screen, the pinch is the first
      //  finger's too: it no longer drags the map, or clicks, or opens a unit's menu as it's held.
      this.stopGlide();
      this.#press.drop();
      this.#gesture.start(event.timeStamp, asked, tileset);

      return;
    }

    // Nothing for a pinch that didn't begin over the map; measured afresh if the map's art changed mid-pinch (#1118).
    const steps = this.#gesture.change(
      event,
      asked,
      tileset,
      (zoom: number): number => zoomFor(tileset, zoom),
      ZOOM_STEP
    );

    if (steps === 0) {
      return;
    }

    const box = this.canvas().getBoundingClientRect();

    // About the fingers, where Safari says where they are, or else the middle.
    this.zoomBy(
      steps,
      Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
        ? { x: event.clientX! - box.left, y: event.clientY! - box.top }
        : undefined
    );
  }

  /**
   * The wheel turned over the map (#1101): towards the player zooms out, away zooms in, a tenth for each notch or each
   *  so many px turned (`WheelTurn`, shared with the 3D map), about the pointer.
   */
  #wheel(event: WheelEvent): void {
    event.preventDefault();

    // Safari pinching, should it send the wheel with Ctrl as well: the gesture zooms already.
    const steps = this.#wheelTurn.turned(event, this.#gesture.at());

    if (steps === 0) {
      return;
    }

    // Held still where the pointer is, which a glide would carry off.
    this.stopGlide();

    this.zoomBy(steps, { x: event.offsetX, y: event.offsetY });
  }

  /** While the other players move, the map's tooltips don't open, and any open one goes (#748). */
  setWaiting(waiting: boolean): void {
    this.#waiting = waiting;

    if (waiting) {
      this.endHover();
    }
  }

  // What has a tooltip under the canvas pixel at `x`, `y`: one of your cities, by its banner or its tile, with what
  //  it's building, or else the tile, with what it is, where the interface has it and its option is on: your city has its
  //  tile's then too. A banner with nothing more to say (a rival's) is about its city's tile.
  #subjectAt(x: number, y: number): HoverSubject | null {
    const banner = this.bannerAt(x, y),
      square = banner === null ? this.squareAt(x, y) : null,
      box = banner?.box ?? square?.box,
      subject = tooltipAbout(
        banner === null
          ? square?.tile ?? null
          : this.world().get(banner.city.tile.x, banner.city.tile.y),
        banner?.city ?? null
      );

    if (subject === null || box === undefined) {
      return null;
    }

    const content = (): TooltipContent =>
      tooltipContent(subject, this.playerId(), this.world());

    if (subject.about === 'city') {
      const { city } = subject;

      return {
        // Over its tile, the tile's own key: a city founded there, or lost, changes what it says and not where it is.
        key:
          banner === null
            ? `square ${city.tile.x},${city.tile.y}`
            : `city ${city.id}`,
        tile: city.tile,
        box,
        content,
      };
    }

    const { tile } = subject;

    return {
      // Over a rival's banner it opens over the banner, so moving onto the square is a new hover, over the square.
      key: `square ${tile.x},${tile.y}${banner === null ? '' : ' banner'}`,
      tile,
      box,
      content,
    };
  }

  // A mouse resting on a banner or a square opens its tooltip. Not on touch, where a long press is the unit menu's, only
  //  while no button is held, as a press means the map, not while the map glides on under it, and not while the other
  //  players move.
  private hover(event: PointerEvent): void {
    const subject =
        event.pointerType === 'mouse' &&
        event.buttons === 0 &&
        !this.#glide.gliding() &&
        !this.#waiting
          ? this.#subjectAt(...this.toCanvas(event.offsetX, event.offsetY))
          : null,
      current = this.#hover;

    // Still the same: wait on, or leave it open. Unless something else has closed it since (a list scrolling), which
    //  resting here opens again.
    if (
      subject !== null &&
      current !== null &&
      subject.key === current.key &&
      (current.timer !== null || tooltipOpenOver(this.canvas()))
    ) {
      Object.assign(current, {
        offsetX: event.offsetX,
        offsetY: event.offsetY,
        clientX: event.clientX,
        clientY: event.clientY,
      });

      return;
    }

    this.endHover();

    if (subject === null) {
      return;
    }

    const hover: Hover = {
      key: subject.key,
      tile: subject.tile,
      offsetX: event.offsetX,
      offsetY: event.offsetY,
      clientX: event.clientX,
      clientY: event.clientY,
      timer: null,
    };

    hover.timer = window.setTimeout(() => {
      hover.timer = null;

      this.showHover(hover);
    }, HOVER_TOOLTIP_DELAY);

    this.#hover = hover;

    // A key, while it waits or once it's open: it may move the map, or open a window over it.
    document.addEventListener('keydown', this.endHover, true);
  }

  // Opens the tooltip for what's under the mouse now, or ends the hover: a window may have opened over the map while it
  //  waited, and what it's about may have changed, or moved.
  private showHover(hover: Hover): void {
    const now =
      document.elementFromPoint(hover.clientX, hover.clientY) === this.canvas()
        ? this.#subjectAt(...this.toCanvas(hover.offsetX, hover.offsetY))
        : null;

    if (now === null || now.key !== hover.key) {
      this.endHover();

      return;
    }

    const canvas = this.canvas().getBoundingClientRect(),
      { content } = now,
      // The canvas's px to the page's, as it may be shown smaller (#1063).
      box = this.toPage(now.box);

    hover.tile = now.tile;

    showTooltipOver(
      this.canvas(),
      () => ({
        left: canvas.left + box.x,
        top: canvas.top + box.y,
        bottom: canvas.top + box.y + box.height,
      }),
      content
    );
  }

  // The square an open tooltip is about has changed: it says what's there now, and moves with its banner, or goes.
  override build(updatedTiles: Tile[]): void {
    super.build(updatedTiles);

    const hover = this.#hover;

    if (
      hover !== null &&
      hover.timer === null &&
      tooltipOpenOver(this.canvas()) &&
      updatedTiles.some(({ x, y }) => x === hover.tile.x && y === hover.tile.y)
    ) {
      this.showHover(hover);
    }
  }

  private endHover = (): void => {
    if (this.#hover?.timer) {
      window.clearTimeout(this.#hover.timer);
    }

    this.#hover = null;

    document.removeEventListener('keydown', this.endHover, true);

    if (tooltipOpenOver(this.canvas())) {
      hideTooltip();
    }
  };

  /** Carry on moving the map at `velocity` px per ms, slowing as it goes. */
  private glide(velocity: { x: number; y: number }): void {
    this.#glide.start(velocity);
  }

  private stopGlide(): void {
    this.#glide.stop();
  }

  /** Stops hearing the canvas, and anything waiting to happen on it: the map is gone (#1202). */
  override dispose(): void {
    super.dispose();

    // A press held as it goes would open the unit's menu, as its being let go is no longer heard.
    this.#press.drop();
    this.endHover();
    this.stopGlide();

    if (this.#zoomFrame !== null) {
      window.cancelAnimationFrame(this.#zoomFrame);
      this.#zoomFrame = null;
    }
  }

  setActiveUnit(unit: Unit | null = null) {
    this.#activeUnit = unit;
  }

  override setCenter(x: number, y: number): void {
    // Anything that asks for a particular tile — a unit becoming active, a
    // click on the minimap — wins over a glide that was heading elsewhere.
    this.stopGlide();

    super.setCenter(x, y);
  }
}

export default GamePortal;
