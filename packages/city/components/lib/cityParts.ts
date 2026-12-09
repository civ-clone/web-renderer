import { yieldRowNames } from '@civ-clone/ui-assets/lib/yieldKinds';
import {
  City as CityData,
  PlainObject,
  PlayerTile,
} from '@civ-clone/ui-protocol/types';
import MapPortal, { CitySquare } from '@civ-clone/ui-map/MapPortal';
import { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import { TOptions, t } from 'i18next';
import {
  netTileYields,
  squareYields,
  splitYield,
  yieldGroup,
} from '@civ-clone/ui-client/lib/yieldMap';
import Cities from '@civ-clone/ui-map/components/Map/Cities';
import Fog from '@civ-clone/ui-map/components/Map/Fog';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import Portal from '@civ-clone/ui-map/components/Portal';
import Transport from '@civ-clone/ui-client/Transport';
import Units from '@civ-clone/ui-map/components/Map/Units';
import Unworkable from '@civ-clone/ui-map/components/Map/Unworkable';
import World from '@civ-clone/ui-map/components/World';
import Yields from '@civ-clone/ui-map/components/Map/Yields';
import cityMapLayout from '@civ-clone/ui-map/lib/cityMapLayout';
import isAnarchy from '@civ-clone/ui-client/lib/government';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { s } from '@dom111/element';
import { tileBounds } from '@civ-clone/ui-map/lib/projection';
import { yieldIcon } from './cityYields';

// The parts of the city screen both its layouts draw (#746): the yields as bars, and the city's map.

// The yield rows the city screen draws, one a group. This is the screen's layout, not a rule: the groups themselves come
//  from the engine's class ancestry.
// The yields with a row of their own, in order: the built-in ones and a game's plugins' (#1820).
const yieldRows = (): string[] => yieldRowNames();

// The groups drawn elsewhere on the screen: the rows above, and the citizens, which show Happiness and Unhappiness.
const drawnYieldGroups = (): string[] => [
  ...yieldRows(),
  'Happiness',
  'Unhappiness',
];

const yieldName = (group: string): string =>
  t(`${group}.name`, {
    defaultValue: group,
    ns: 'yield',
  });

// A tick every one of a yield, as Civ1 draws an icon each, while they stay apart: every 5 or 10 for a large city.
const yieldTick = (scale: number): number =>
  scale <= 30 ? 1 : scale <= 150 ? 5 : 10;

/**
 * One yield as a row (#719): its icon, a bar of what the city makes, and the figures. The bar's first part is what the
 *  city uses of it (the food eaten, the shields supporting units, the trade lost to corruption, the gold for upkeep),
 *  then what's left over, or, past the end of what it makes, a red part for what it's short. Every row is drawn to
 *  `scale`, so the bars compare. `labelled` shows the yield's name after its icon, as the new layout does (#746).
 */
const renderYieldRow = (
  group: string,
  { used, deficit, free }: { used: number; deficit: number; free: number },
  scale: number,
  summary: string,
  labelled: boolean
): HTMLElement => {
  const row = s(
      `<div class="yield-row" data-yield="${group}"><span class="visually-hidden"></span></div>`
    ),
    percent = (value: number) => `${(value / scale) * 100}%`,
    bar = s(
      `<span class="bar" aria-hidden="true"><span class="used"></span><span class="free"></span><span class="deficit"></span></span>`
    ),
    [usedPart, freePart, deficitPart] = Array.from(bar.children) as [
      HTMLElement,
      HTMLElement,
      HTMLElement
    ];

  usedPart.style.width = percent(used);
  freePart.style.width = percent(free);
  deficitPart.style.width = percent(deficit);
  bar.style.setProperty('--tick', percent(Math.min(yieldTick(scale), scale)));

  // Set as text, not markup: a yield's name can be whatever the engine calls it.
  row.setAttribute('title', summary);
  row.firstElementChild!.textContent = summary;

  const icon = yieldIcon(group);

  icon.setAttribute('aria-hidden', 'true');

  row.append(icon);

  if (labelled) {
    const name = s('<span class="name" aria-hidden="true"></span>');

    name.textContent = yieldName(group);

    row.append(name);
  }

  row.append(
    bar,
    s(
      `<span class="figures" aria-hidden="true">${
        used + deficit > 0
          ? `<span class="total">${localeProvider.number(used + free)}</span>`
          : ''
      }<span class="net${
        deficit > 0 ? ' negative' : ''
      }">${localeProvider.number(
        // Signed beside a total, nothing left too (#1223): "4 +0", not "4 0", which reads as forty. A zero is always
        //  formatted as 0, so never -0 (#816).
        deficit > 0 ? -deficit : free,
        used + deficit > 0 ? { signDisplay: 'always' } : {}
      )}</span></span>`
    )
  );

  return row;
};

/** The city's yields as bars, one row a yield, then its pollution, and any yields the screen has no row for. */
export const renderYields = (
  city: CityData,
  { labelled = false }: { labelled?: boolean } = {}
): Node => {
  const drawn = drawnYieldGroups(),
    rows = yieldRows().map(
      (group) => [group, splitYield(group, city.yields)] as const
    ),
    pollution = Number.isFinite(city.pollution)
      ? Math.max(0, city.pollution!)
      : 0,
    // Wide enough for the most any row makes or uses, so the bars compare, and never nothing.
    scale = Math.max(
      1,
      pollution,
      ...rows.map(([, { used, deficit, free }]) => used + deficit + free)
    );

  return s(
    '<div class="yields-detail"></div>',
    ...rows.map(([group, split]) =>
      renderYieldRow(
        group,
        split,
        scale,
        t('City.Yield.summary', {
          context:
            split.deficit > 0 ? 'short' : split.used > 0 ? undefined : 'made',
          yield: yieldName(group),
          made: split.used + split.free,
          used: split.used + split.deficit,
          spare: split.free,
          short: split.deficit,
        }),
        labelled
      )
    ),
    // How much the city pollutes, from the engine's `pollution` data (#402), below the yields as one more row. Civ1
    //  draws it as smokestacks at the bottom of its info panel.
    ...(pollution > 0
      ? [
          renderYieldRow(
            'Pollution',
            { used: 0, deficit: 0, free: pollution },
            scale,
            t('City.pollution', { count: pollution }),
            labelled
          ),
        ]
      : []),
    ...(isAnarchy(city.player)
      ? [s(`<p class="anarchy">${t('City.anarchy')}</p>`)]
      : []),
    // Other, unknown yields
    ...Object.entries(
      city.yields
        .filter((cityYield) => !drawn.includes(yieldGroup(cityYield)))
        .reduce((yieldObject, cityYield) => {
          if (!(cityYield._ in yieldObject)) {
            yieldObject[cityYield._] = 0;
          }

          yieldObject[cityYield._] += cityYield.value;

          return yieldObject;
        }, {} as PlainObject)
    ).map(([key, value]) => {
      const other = s(
        '<div class="other-yield"><span></span><span></span></div>'
      );

      other.firstElementChild!.textContent = yieldName(key);
      other.lastElementChild!.textContent = localeProvider.number(
        Number(value)
      );

      return other;
    })
  );
};

// Set as an attribute, where i18next's HTML escaping would show a name with `&` or `'` in it escaped (#704).
const plain = (key: string, options: TOptions = {}): string =>
  t(key, { ...options, interpolation: { escapeValue: false } });

// What a square is to the city: its own, one another city works (`taken`), one it works, or one free to work.
const squareState = (
  tile: PlayerTile,
  city: CityData
): 'city' | 'taken' | 'worked' | 'free' =>
  tile.id === city.tile.id
    ? 'city'
    : tile.workedBy !== null && tile.workedBy.id !== city.id
    ? 'taken'
    : city.tilesWorked.some(({ id }) => id === tile.id)
    ? 'worked'
    : 'free';

// A square in words, for the button over it: what it is, whether the city works it, and what it yields.
const squareLabel = (tile: PlayerTile, city: CityData): string => {
  const { terrain } = tile,
    square = plain('SquareTooltip.list', {
      items: [
        plain(`${terrain._}.name`, { defaultValue: terrain._, ns: 'world' }),
        ...(terrain.features ?? []).map(({ _ }) =>
          plain(`Feature.${_}.name`, { defaultValue: _, ns: 'world' })
        ),
      ],
    }),
    // What it yields this city, where the rules say that differs from the square's own (M2c, Civ2).
    yields = netTileYields(squareYields(tile, city))
      // Food, Production, Trade, as the map draws them.
      .sort((a, b) => a._.charCodeAt(0) - b._.charCodeAt(0))
      .map(({ _, value }) =>
        plain('CitySquares.yield', {
          name: plain(`${_}.name`, { defaultValue: _, ns: 'yield' }),
          value,
        })
      ),
    state = squareState(tile, city);

  return plain(`CitySquares.${state}`, {
    square,
    yields: yields.length
      ? plain('SquareTooltip.list', { items: yields })
      : plain('CitySquares.no-yields'),
  });
};

// The square the keyboard was last on in each city's map, by the city's id: the map is drawn afresh on every update,
//  and Tab should come back to where it left, not to the city's own square each time.
const lastSquare = new Map<string, string>();

// Which way each arrow key goes on the map: which of the grid's directions that share an edge, in the order the
//  topology gives them. On the square grid those are `n e s w`, up, right, down and left. On a staggered isometric
//  grid they are `ne se sw nw`, a quarter turn further round, as the squares that share an edge are the diagonals
//  there: the corner moves `n e s w` keep to rows of one parity, so they would never reach half the city's squares (#97).
//  Only for a grid with four edge directions: a hexagonal grid's six need a mapping of their own (#94), and until then
//  the arrow keys do nothing on its city map.
const arrows: { [key: string]: number } = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
};

/**
 * A button over each of the city's squares (#854), so one can be worked or freed without a pointer: Tab reaches the
 *  map (one stop, on the city's own square to begin with), the arrow keys move from square to square, and Enter or
 *  Space does what a click does. Each says what it is, whether it's worked and what it yields. They are placed over
 *  the canvas by where the portal draws each square, as fractions of the canvas, so they follow it at any size; a
 *  click on a square lands on its button, and does the same. Where a square isn't its whole box, as a diamond on a
 *  staggered isometric grid isn't, its button is clipped to the square's outline (#97): `clip-path` clips where the
 *  button can be clicked as well as what it draws, so a click in a box's corner, which is a neighbour's diamond,
 *  lands on the neighbour's button, whichever comes later in the page, with nothing stacked over anything.
 */
const renderSquares = (
  city: CityData,
  cityPortal: Portal,
  localTiles: PlayerTile[],
  canvas: HTMLCanvasElement,
  toggle: (tile: PlayerTile) => void
): HTMLElement => {
  const outline = cityPortal.projection().outline?.(),
    corners = (outline ?? []).map(([x, y]) => `${x * 100}% ${y * 100}%`),
    clipPath = outline === undefined ? null : `polygon(${corners.join(', ')})`,
    // The focus ring for a clipped button: its outline, less the outline drawn `--ring` in towards the middle, each
    //  corner moved in across by 2.24 times that and down by 1.12, which is `--ring` in from each side of a diamond
    //  twice as wide as it is tall, the one outline there is (#97).
    inward = (fraction: number, factor: number): string =>
      fraction < 0.5
        ? ` + var(--ring) * ${factor}`
        : fraction > 0.5
        ? ` - var(--ring) * ${factor}`
        : '',
    inner = (outline ?? []).map(
      ([x, y]) =>
        `calc(${x * 100}%${inward(x, 2.24)}) calc(${y * 100}%${inward(
          y,
          1.12
        )})`
    ),
    // Each contour ends on its own first corner, so neither is left open where the two are joined.
    ring =
      outline === undefined
        ? null
        : `polygon(evenodd, ${[...corners, corners[0]].join(', ')}, ${[
            ...inner,
            inner[0],
          ].join(', ')})`;

  return squareButtons(
    city,
    localTiles,
    cityPortal.world().topology(),
    toggle,
    (button, localTile) => {
      const box = cityPortal.boxOf(localTile),
        percent = (part: number, whole: number): string =>
          `${(part / whole) * 100}%`;

      button.style.left = percent(box.x, canvas.width);
      button.style.top = percent(box.y, canvas.height);
      button.style.width = percent(box.width, canvas.width);
      button.style.height = percent(box.height, canvas.height);

      if (clipPath !== null && ring !== null) {
        button.style.clipPath = clipPath;
        button.style.setProperty('--focus-ring', ring);
        button.classList.add('outlined');
      }
    }
  );
};

// The buttons themselves, one for each of `placed` that's one of the city's squares, which `place` puts where its
//  square is drawn. The arrow keys move over `topology`'s grid, each button where `placed` has it there (the city
//  map's small world); or, with no grid given, to the nearest button that way on the screen, wherever each has been
//  put, as on a map that can be turned (#1444), and whatever the grid, a hexagonal one too. `name` is what the
//  keyboard's place among them is kept by, apart from another set of buttons for the same city.
const squareButtons = <Placed extends { id: string; x: number; y: number }>(
  city: CityData,
  placed: Placed[],
  topology: Topology | null,
  toggle: (tile: PlayerTile) => void,
  place: (button: HTMLButtonElement, at: Placed) => void,
  name = 'square'
): HTMLElement => {
  const squares = s('<div class="city-squares" role="group"></div>'),
    buttons = new Map<string, HTMLButtonElement>(),
    at = ({ x, y }: { x: number; y: number }): string => `${x},${y}`;

  squares.setAttribute('aria-label', plain('CitySquares.label'));

  placed.forEach((localTile) => {
    const tile = city.tiles.find(({ id }) => id === localTile.id);

    if (!tile) {
      return;
    }

    const button = s<HTMLButtonElement>(
      '<button type="button" class="btn-bare city-square"></button>'
    );

    place(button, localTile);

    button.dataset.x = String(localTile.x);
    button.dataset.y = String(localTile.y);
    // Which square it is, for the keyboard to be put back on once the city is drawn again: its label says what the
    //  square is doing, and two squares can read alike.
    button.dataset.focusKey = `${name}:${at(localTile)}`;
    // One stop for Tab: the city's own square, until another has had the focus.
    button.setAttribute('tabindex', '-1');
    button.dataset.own = String(tile.id === city.tile.id);
    // What the square is to the city, as its label says in words: for a stylesheet to mark one it can't work where
    //  the map under the buttons doesn't (the 3D map, #1692).
    button.dataset.state = squareState(tile, city);
    button.setAttribute('aria-label', squareLabel(tile, city));
    button.addEventListener('click', () => toggle(tile));

    buttons.set(at(localTile), button);
    squares.append(button);
  });

  // One stop for Tab: the square the keyboard was last on here, else the city's own, else (a city whose own square
  //  isn't among those the engine sent) the first.
  const all = [...buttons.values()],
    remembered = lastSquare.get(city.id);

  (
    all.find((button) => button.dataset.focusKey === remembered) ??
    all.find((button) => button.dataset.own === 'true') ??
    all[0]
  )?.setAttribute('tabindex', '0');

  // A pointer's press works the square without taking the keyboard there: Enter is still the screen's, and the
  //  arrow keys still the previous and next city, as they were when the press landed on the canvas.
  squares.addEventListener('mousedown', (event) => event.preventDefault());

  // The square the keyboard is on is the one Tab comes back to.
  squares.addEventListener('focusin', (event) => {
    const key = (event.target as HTMLElement).dataset.focusKey;

    if (key === undefined) {
      return;
    }

    lastSquare.set(city.id, key);

    buttons.forEach((button) =>
      button.setAttribute('tabindex', button === event.target ? '0' : '-1')
    );
  });

  squares.addEventListener('keydown', (event) => {
    const arrow = arrows[event.key],
      direction =
        arrow === undefined ||
        topology === null ||
        topology.edgeDirections().length !== 4
          ? undefined
          : topology.edgeDirections()[arrow],
      from = event.target as HTMLElement;

    // A key held down presses once: each press draws the city again and puts the keyboard back here, so a repeat
    //  would work the square and free it, over and over.
    if (event.repeat && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();

      return;
    }

    // With Shift too: left to the screen, it would be the next city.
    if (
      arrow === undefined ||
      (topology !== null && direction === undefined) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      from.dataset.x === undefined
    ) {
      return;
    }

    // The map's own, here: not the previous or next city, nor a scroll of the window.
    event.preventDefault();
    event.stopPropagation();

    // By where the buttons are on the screen: the nearest whose middle is that way from this one's, no further to
    //  either side than it is along.
    if (topology === null || direction === undefined) {
      const middle = (button: HTMLElement): [number, number] => {
          const { left, top, width, height } = button.getBoundingClientRect();

          return [left + width / 2, top + height / 2];
        },
        [fromX, fromY] = middle(from),
        [alongX, alongY] = (
          [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
          ] as const
        )[arrow]!;
      let next: HTMLButtonElement | null = null,
        nearest = Infinity;

      buttons.forEach((button) => {
        if (button === from || button.hidden) {
          return;
        }

        const [x, y] = middle(button),
          [dx, dy] = [x - fromX, y - fromY],
          along = dx * alongX + dy * alongY,
          aside = Math.abs(dx * alongY - dy * alongX),
          far = Math.hypot(dx, dy);

        if (along > 0 && aside <= along && far < nearest) {
          next = button;
          nearest = far;
        }
      });

      (next as HTMLButtonElement | null)?.focus();

      return;
    }

    // The next of the city's squares that way, over any that aren't its own. A step is the topology's from the row
    //  it starts on, which on a staggered grid depends on whether that row is shifted. The small world's squares are
    //  never across its edges, so the steps aren't wrapped.
    let x = Number(from.dataset.x),
      y = Number(from.dataset.y);

    for (let steps = 0; steps < buttons.size; steps++) {
      const [dx, dy] = topology.offset(direction, x, y);

      x += dx;
      y += dy;

      const next = buttons.get(at({ x, y }));

      if (next) {
        next.focus();

        return;
      }
    }
  });

  return squares;
};

// Works the square, or frees it, as the engine decides which.
const workSquare =
  (city: CityData, transport: Transport) =>
  (tile: PlayerTile): void =>
    transport.send('action', {
      name: 'ChangeWorkedTile',
      id: city.id,
      tile: tile.id,
    });

/**
 * The city's squares as buttons alone, with no map drawn under them, for a screen that shows the city on the map
 *  itself (#1444): the same buttons as the city's own map has (`renderSquares`), each with the square it's for, for
 *  the map to put where it draws that square, the arrow keys moving between them as they lie on the screen.
 */
export const renderMapSquares = (
  city: CityData,
  transport: Transport
): { element: HTMLElement; squares: CitySquare[] } => {
  const squares: CitySquare[] = [];

  return {
    element: squareButtons(
      city,
      city.tiles,
      null,
      workSquare(city, transport),
      (button, { x, y }) => squares.push({ x, y, button }),
      'map-square'
    ),
    squares,
  };
};

/** Makes the city map's portal: a `Portal`, unless a test draws it with a tileset of its own. */
export type CityPortalFactory = (
  ...args: ConstructorParameters<typeof Portal>
) => Portal;

const newPortal: CityPortalFactory = (...args) => new Portal(...args);

/**
 * The whole scale the city's map is drawn at where its canvas is shown at its own size, as the classic city screen
 *  shows it (#1102): the map's zoom, down to a whole scale, rather than the whole scale at or above it the map is drawn
 *  at, so a zoom between two doesn't make the city's map the larger.
 */
export const cityMapScale = (portal: MapPortal): number =>
  Math.max(1, Math.floor(portal.zoom()));

/**
 * The city's squares, the worked ones with their yields, a click on one working it or not (#9). Drawn at `scale`, the
 *  city map's own (`cityMapScale`) unless the layout sizes it itself.
 */
export const renderMap = (
  portal: MapPortal,
  city: CityData,
  transport: Transport,
  readOnly: boolean,
  makePortal: CityPortalFactory = newPortal,
  scale: number = cityMapScale(portal)
): Node => {
  // Remap the city's tiles into a small local coordinate space so each layer
  // canvas is sized to the city's squares rather than the full world (a full
  // `World` here allocated ~10 world-sized canvases per open/update).
  const {
      center,
      context,
      height: localHeight,
      tiles: localTiles,
      tilesWorked: localTilesWorked,
      width: localWidth,
    } = cityMapLayout(city),
    portalCanvas = s<HTMLCanvasElement>('<canvas></canvas>'),
    cityPortal = makePortal(
      new World(
        {
          ...city.player.world,
          width: localWidth,
          height: localHeight,
          tiles: localTiles,
        },
        // The squares round the city's, as their neighbours only: they aren't drawn (#685).
        context
      ),
      transport,
      portalCanvas,
      {
        playerId: city.player.id,
        scale,
        tileSize: portal.nativeTileSize(),
      },
      Landscape,
      Fog,
      Cities,
      Units,
      Yields,
      Unworkable
    );

  // The canvas shows the city's squares, so it is as big as they are in
  // pixels.
  const { width, height } = tileBounds(cityPortal.projection(), [
    center,
    ...localTiles,
  ]);

  portalCanvas.height = height;
  portalCanvas.width = width;

  cityPortal.setCenter(center.x, center.y);
  cityPortal.build(localTiles);

  // Every layer is there, but for a test's portal (`makePortal`), which can leave them out to draw none.
  const layer = <T>(found: T | null, name: string): T | null => {
    if (found === null && makePortal === newPortal) {
      throw new Error(`The city map's portal has no ${name} layer.`);
    }

    return found;
  };

  layer(cityPortal.getLayer(Units), 'Units')?.render(
    localTiles.filter((tile) =>
      tile.units.some((unit) => unit.player.id !== city.player.id)
    )
  );
  layer(cityPortal.getLayer(Yields), 'Yields')?.render(localTilesWorked);

  const unworkable = layer(cityPortal.getLayer(Unworkable), 'Unworkable');

  unworkable?.setCity(city);
  unworkable?.render(localTiles);

  cityPortal.render();

  const toggle = workSquare(city, transport);

  // A click on a square lands on its button (#854), which does what the click on the canvas used to.
  return s(
    '<div class="city-map"></div>',
    // The canvas and the buttons over it, in one box the size of the canvas.
    s(
      '<div class="city-map-frame"></div>',
      portalCanvas,
      readOnly
        ? ''
        : renderSquares(city, cityPortal, localTiles, portalCanvas, toggle)
    )
  );
};
