// A city's screen's own view of its city on the 3D map (#2273): a camera that's the screen's alone, what it sees drawn on
//  a canvas in the screen, and a button kept over each of the city's squares there. The map's own camera has nothing to
//  do with it, wherever either's moved. The map's view draws it (`MapView3D`), with the scene they share.

import { CityOnMap, CitySquare } from '@civ-clone/ui-map/MapPortal';
import {
  ShadedTile,
  ZONE_SHADE,
  drawZoneShade,
  featherOf,
} from '@civ-clone/ui-map/lib/zoneShade';
import { Orbit, ScenePoint, clearOf, toScreen, zoomed } from './camera/orbit';
import { City as CityData } from '@civ-clone/ui-protocol/types';
import { WheelTurn } from '@civ-clone/ui-widgets/lib/mapGestures';
import { framed } from './camera/frame';
import { framedSquares } from './workedSquares';

/** What a view needs of the map it's a view of. */
export type CityViewDeps = {
  /** Whether the map's still there to be seen. */
  open(): boolean;
  /** The city, or what's shown of it, has changed: what's lit laid again, and the view drawn. */
  changed(): void;
  /** Only the camera, or the room there is for what it sees, has changed: the view drawn. */
  moved(): void;
  /** The screen has closed. */
  closed(): void;
  /** The map's own camera now, which a view starts turned as. */
  orbit(): Orbit;
  /** The height of the land at a point on the ground, no lower than the sea's surface. */
  heightAt(u: number, v: number): number;
  /** The corners of the square at (`x`, `y`) on the land, at its copy nearest the city at (`cityX`, `cityY`). */
  corners(x: number, y: number, cityX: number, cityY: number): ScenePoint[];
};

/** Draws the scene as `orbit` sees it, its focus raised to `height`, on `to`, `size` of the page's pixels big. */
export type DrawView = (
  orbit: Orbit,
  height: number,
  size: readonly [number, number],
  to: HTMLCanvasElement
) => void;

// `canvas` cleared, `width` by `height` (whole pixels, one at least): sized again only where it isn't already, which
//  would make it again.
const sized = (
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): HTMLCanvasElement => {
  const across = Math.max(1, Math.round(width)),
    down = Math.max(1, Math.round(height));

  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
  } else {
    const context = canvas.getContext('2d');

    context?.setTransform(1, 0, 0, 1, 0, 0);
    context?.clearRect(0, 0, across, down);
  }

  return canvas;
};

const WHOLE_VIEW = { left: -1, right: 1, bottom: -1, top: 1 } as const;

const percent = (value: number): string => `${Math.round(value * 1e4) / 100}%`;

// What a screen shows in its view: the city's square, those kept in view, by key (`x,y`), the element they're shown in,
//  and the squares' buttons.
type Shown = {
  square: readonly [number, number];
  own: readonly string[];
  opening: HTMLElement;
  squares: readonly CitySquare[];
};

export class CityView implements CityOnMap {
  readonly id: string;
  #deps: CityViewDeps;
  // What the city's drawn on, kept from one drawing of the screen to the next, so it never shows empty.
  #canvas = document.createElement('canvas');
  // The canvas the zones are drawn on before they're softened (`#shade`), kept likewise.
  #scratch: HTMLCanvasElement | null = null;
  #shown: Shown | null = null;
  // The map's camera as it was when the view was first placed, which it's always placed from, so it's the same each time
  //  for the same city in the same room; and the view's own, turned as that was, and the height it looks at. None yet.
  #from: Orbit | null = null;
  #orbit: Orbit | null = null;
  #look = 0;
  // How many steps the player's brought it nearer since the city was first shown, or drawn it back.
  #steps = 0;
  #wheel = new WheelTurn();
  // The room there is for it, in the page's pixels.
  #size: readonly [number, number] = [0, 0];
  // Whether the camera's to be placed again, and the view drawn again; and when it last was.
  #unplaced = true;
  #undrawn = true;
  #drawnAt = -Infinity;
  // Whether a frame's passed it over that drew something it may show, so it's to be drawn once it's due (`owe`).
  #owed = false;
  #closed = false;
  // Told as the screen's laid out, resized, or made too small for the view. Nothing's drawn for a window only moved.
  #watching =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.#deps.moved())
      : null;

  constructor(id: string, deps: CityViewDeps) {
    this.id = id;
    this.#deps = deps;
    this.#canvas.className = 'city-view';
    this.#canvas.setAttribute('aria-hidden', 'true');
  }

  show(
    city: CityData,
    opening: HTMLElement,
    squares: readonly CitySquare[]
  ): boolean {
    if (this.#closed || !this.#deps.open()) {
      return false;
    }

    const { x, y } = city.tile,
      before = this.#shown;

    if (before?.square[0] !== x || before.square[1] !== y) {
      this.#steps = 0;
    }

    if (before?.opening !== opening) {
      before?.opening.removeEventListener('wheel', this.#wheeled);
      this.#watching?.disconnect();
      this.#watching?.observe(opening);
      // Not passive, as it keeps the page from scrolling.
      opening.addEventListener('wheel', this.#wheeled, { passive: false });
      opening.prepend(this.#canvas);
    }

    this.#shown = {
      square: [x, y],
      own: framedSquares(city, squares),
      opening,
      squares,
    };
    this.stale();
    this.#deps.changed();

    return true;
  }

  release(): void {
    if (this.#closed) {
      return;
    }

    this.#closed = true;
    this.#watching?.disconnect();
    this.#shown?.opening.removeEventListener('wheel', this.#wheeled);
    this.#shown = null;
    this.#canvas.remove();
    this.#deps.closed();
  }

  /** What it sees may have changed, or the land it's over: its camera's placed and it's drawn again. */
  stale(): void {
    this.#unplaced = true;
    this.#undrawn = true;
  }

  /** The city's square. */
  square(): readonly [number, number] {
    return this.#shown?.square ?? [0, 0];
  }

  /** Its camera, once it's placed (`placed`). */
  orbit(): Orbit {
    return this.#orbit ?? this.#deps.orbit();
  }

  /**
   * Its camera placed, so the city and every square it may work are in the room there is now, as large as they'll go,
   *  and as much nearer or further as the player's brought it since; and the squares' buttons over them. Whether there's
   *  any room, as there isn't where the screen's laid out too small for a view and draws the city's own map, or it isn't
   *  in the page.
   */
  placed(): boolean {
    const shown = this.#shown;

    if (shown === null || !shown.opening.isConnected) {
      return false;
    }

    const { width, height } = shown.opening.getBoundingClientRect();

    if (!(width > 1) || !(height > 1)) {
      // Drawn as soon as there's room again.
      this.#size = [0, 0];

      return false;
    }

    if (width !== this.#size[0] || height !== this.#size[1]) {
      this.#size = [width, height];
      this.stale();
    }

    if (this.#unplaced) {
      this.#unplaced = false;
      this.#place(shown.square, shown.own);
      this.#placeButtons(shown);
    }

    return true;
  }

  /** Whether it's to be drawn `now`: it's changed, or it was last drawn `every` milliseconds ago or more. */
  due(now: number, every: number): boolean {
    return this.#undrawn || now - this.#drawnAt >= every;
  }

  /** Passed over in a frame that drew what it may show too, as a unit that's walked, or art that's come. */
  owe(): void {
    this.#owed = true;
  }

  /** When it's to be drawn for what it was passed over for (`owe`), drawn every `every` milliseconds; or never. */
  owedAt(every: number): number | null {
    return this.#owed ? this.#drawnAt + every : null;
  }

  /** Drawn `now`, by `draw`. */
  drawn(now: number, draw: DrawView): void {
    this.#undrawn = false;
    this.#owed = false;
    this.#drawnAt = now;
    draw(this.orbit(), this.#look, this.#size, this.#canvas);
  }

  #place([x, y]: readonly [number, number], own: readonly string[]): void {
    const [width, height] = this.#size,
      orbit = framed(
        (this.#from ??= this.#deps.orbit()),
        own.flatMap((key) => {
          const [u, v] = key.split(',').map(Number) as [number, number];

          return this.#deps.corners(u, v, x, y);
        }),
        WHOLE_VIEW,
        width / height,
        ([u, v]) => this.#deps.heightAt(u, v)
      );

    // No more steps than make a difference, as near as it goes or as far, so a turn back the other way is seen at once.
    while (
      this.#steps !== 0 &&
      zoomed(orbit, this.#steps - Math.sign(this.#steps)).distance ===
        zoomed(orbit, this.#steps).distance
    ) {
      this.#steps -= Math.sign(this.#steps);
    }

    const near = this.#steps === 0 ? orbit : zoomed(orbit, this.#steps),
      ground = ([u, v]: readonly [number, number]): number =>
        this.#deps.heightAt(u, v);

    this.#look = ground(orbit.focus);
    // Over the land under it, so close in and tilted low it's not inside a hill behind the city.
    this.#orbit = {
      ...near,
      pitch: clearOf(near, this.#look, (u, v) => ground([u, v])),
    };
  }

  // The wheel over the city, where it lands on its squares' buttons: the camera brought nearer or drawn back about the
  //  middle of the view, by the map's own steps, and nothing scrolled.
  #wheeled = (event: Event): void => {
    // No room for the view: the screen draws the city's own map, and the wheel's the page's.
    if (!(this.#size[0] > 0)) {
      return;
    }

    event.preventDefault();

    const steps = this.#wheel.turned(event as WheelEvent, null);

    if (
      steps === 0 ||
      this.#orbit === null ||
      // As near as it goes already, or as far.
      zoomed(this.#orbit, steps).distance === this.#orbit.distance
    ) {
      return;
    }

    this.#steps += steps;
    this.stale();
    this.#deps.moved();
  };

  // Each square's button put over it as the camera shows it, and clipped to its outline there, so a click or a touch on
  //  a square lands on its button, and the keyboard's ring is drawn round the square itself (#854).
  #placeButtons({ square: [cityX, cityY], opening, squares }: Shown): void {
    const orbit = this.orbit(),
      [width, height] = this.#size,
      // The tiles in zones (#1976), as the city's own map shades them, where the screen shows any beyond the city's
      //  own: each tile's outline where the camera shows it, in the view's pixels.
      zoned: ShadedTile[] = [],
      widths: number[] = [];

    squares.forEach(({ x, y, button, shade }) => {
      const corners = this.#deps
        .corners(x, y, cityX, cityY)
        .map((corner) => toScreen(orbit, this.#look, corner, width / height));

      // Behind the camera: nowhere to press.
      if (corners.some((corner) => corner === null)) {
        button.hidden = true;

        return;
      }

      const points = (corners as [number, number][]).map(
          ([across, up]): [number, number] => [
            ((across + 1) / 2) * width,
            ((1 - up) / 2) * height,
          ]
        ),
        left = Math.min(...points.map(([across]) => across)),
        top = Math.min(...points.map(([, down]) => down)),
        wide = Math.max(...points.map(([across]) => across)) - left || 1,
        tall = Math.max(...points.map(([, down]) => down)) - top || 1,
        // Each corner as a share of the button's box, and the ring's inner edge, an eighth of the way in to its middle.
        outline = points.map(([across, down]): [number, number] => [
          (across - left) / wide,
          (down - top) / tall,
        ]),
        middle = outline
          .reduce(
            ([sumX, sumY], [across, down]) => [sumX + across, sumY + down],
            [0, 0]
          )
          .map((sum) => sum / outline.length) as [number, number],
        path = (ring: [number, number][]): string[] =>
          ring.map(([across, down]) => `${percent(across)} ${percent(down)}`),
        outer = path(outline),
        inner = path(
          outline.map(([across, down]): [number, number] => [
            across + (middle[0] - across) / 8,
            down + (middle[1] - down) / 8,
          ])
        );

      button.hidden = false;

      if (shade !== undefined) {
        zoned.push({ outline: points, shade });
        widths.push(wide);
      }

      Object.assign(button.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${wide}px`,
        height: `${tall}px`,
        clipPath: `polygon(${outer.join(', ')})`,
      });
      button.style.setProperty(
        '--focus-ring',
        `polygon(evenodd, ${[...outer, outer[0]].join(', ')}, ${[
          ...inner,
          inner[0],
        ].join(', ')})`
      );
      button.classList.add('outlined');
    });

    this.#shade(opening, zoned, widths);
  }

  // The zones of the city's tiles (`drawZoneShade`), and the world round them as dark as those beyond the city's own,
  //  drawn on a canvas over the city's, under its buttons, a pixel of it to each of the page's, as it's blurred anyway,
  //  whatever the screen's own. None where the screen shows no tiles beyond the city's own.
  #shade(opening: HTMLElement, zoned: ShadedTile[], widths: number[]): void {
    let canvas = opening.querySelector<HTMLCanvasElement>(
      ':scope > canvas.city-map-zones'
    );

    if (zoned.length === 0) {
      canvas?.remove();

      return;
    }

    if (canvas === null) {
      canvas = document.createElement('canvas');
      canvas.className = 'city-map-zones';
      canvas.setAttribute('aria-hidden', 'true');
      this.#canvas.after(canvas);
    }

    const context = canvas.getContext('2d');

    if (context === null) {
      return;
    }

    sized(canvas, ...this.#size);
    // The world round the tiles, which the view shows too, as dark as the tiles beyond the city's own.
    drawZoneShade(
      context,
      zoned,
      featherOf(widths.reduce((sum, wide) => sum + wide, 0) / widths.length),
      (width, height) =>
        sized(
          (this.#scratch ??= document.createElement('canvas')),
          width,
          height
        ),
      ZONE_SHADE.beyond
    );
  }
}

export default CityView;
