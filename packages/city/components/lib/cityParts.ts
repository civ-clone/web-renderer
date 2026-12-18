import { isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import { yieldRowNames } from '@civ-clone/ui-assets/lib/yieldKinds';
import {
  City as CityData,
  PlainObject,
  PlayerTile,
} from '@civ-clone/ui-protocol/types';
import { withoutYieldMarks } from '@civ-clone/ui-protocol/yieldMark';
import MapPortal, { CitySquare } from '@civ-clone/ui-map/MapPortal';
import { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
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
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';
import Transport from '@civ-clone/ui-client/Transport';
import Units from '@civ-clone/ui-map/components/Map/Units';
import Unworkable from '@civ-clone/ui-map/components/Map/Unworkable';
import { mapTileset, nativeTileSize } from '@civ-clone/ui-assets/lib/tilesets';
import World from '@civ-clone/ui-client/lib/World';
import Yields from '@civ-clone/ui-map/components/Map/Yields';
import {
  type CityTileAction,
  type CityTileActionContext,
  cityMapExtra,
  cityMapUnusable,
  cityTileActionsFor,
} from './cityMapTiles';
import CityMapShade from '@civ-clone/ui-map/components/Map/CityMapShade';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import cityMapLayout from '@civ-clone/ui-map/lib/cityMapLayout';
import { hasTileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import tileHolders from '@civ-clone/ui-map/lib/tileHolders';
import { withOpacity } from '@civ-clone/ui-map/lib/territory';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';
import isAnarchy from '@civ-clone/ui-client/lib/government';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { s } from '@dom111/element';
import { tileBounds } from '@civ-clone/ui-map/lib/projection';
import { setYieldText } from './yieldText';
import { zoneShadeOf } from '@civ-clone/ui-map/lib/zoneShade';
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
  labelled: boolean,
  link: YieldLink | null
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

  const label: HTMLElement[] = [icon];

  if (labelled) {
    const name = s('<span class="name" aria-hidden="true"></span>');

    name.textContent = yieldName(group);

    label.push(name);
  }

  // Its icon and name are a link to its Civilopedia entry where the layout gives one (#2003): named for a screen reader,
  //  as what it holds is hidden from one.
  if (link !== null) {
    row.append(link(group, label, yieldName(group)));
  } else {
    row.append(...label);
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

/**
 * What makes a yield's icon and name a link to its Civilopedia entry (#2003), from a layout, which can reach the
 *  Civilopedia: `group` is the yield's group, as `yieldRowNames` names it, and `content` the icon and name to link.
 */
export type YieldLink = (
  group: string,
  content: HTMLElement[],
  // The yield's name, for a screen reader, as `content` is hidden from one.
  label: string
) => HTMLElement;

/**
 * The city's yields as bars, one row a yield, then its pollution, and any yields the screen has no row for. With
 *  `link`, each row's yield links to its Civilopedia entry (#2003).
 */
export const renderYields = (
  city: CityData,
  {
    labelled = false,
    link = null,
  }: { labelled?: boolean; link?: YieldLink | null } = {}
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
        labelled,
        link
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
            labelled,
            link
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

// What a square is to the city: its own, one another city works (`taken`), one it works, one a plugin says it can't
//  work (`unusable`, by where it is, #1976), or one free to work.
const squareState = (
  tile: PlayerTile,
  city: CityData,
  unusable: Map<string, string | null> = new Map()
): 'city' | 'taken' | 'worked' | 'unusable' | 'free' =>
  tile.id === city.tile.id
    ? 'city'
    : tile.workedBy !== null && tile.workedBy.id !== city.id
    ? 'taken'
    : city.tilesWorked.some(({ id }) => id === tile.id)
    ? 'worked'
    : unusable.has(`${tile.x},${tile.y}`)
    ? 'unusable'
    : 'free';

/**
 * Who holds a tile shown beyond the city's own (#1976), by the city whose territory takes it in: this city, another
 *  of its player's, a rival's, one of a rival's the player hasn't found (`Tile.holder` alone says so), or no one.
 */
export type TileHolder = 'city' | 'sibling' | 'rival' | 'rivalUnseen' | 'none';

const holderOf = ({ holder, tile }: BeyondTile, city: CityData): TileHolder =>
  holder === null
    ? tile.holder && tile.holder.id !== city.player.id
      ? 'rivalUnseen'
      : 'none'
    : holder.id === city.id
    ? 'city'
    : holder.player.id === city.player.id
    ? 'sibling'
    : 'rival';

// How strongly a tile beyond the city's own is tinted in its holder's colour (#1976): the city's own and a rival's
//  plainly, another of the player's cities' lightly, so the three can be told apart where two share a colour.
const HOLDER_TINT: { [holder in TileHolder]: number } = {
  city: 0.4,
  none: 0,
  rival: 0.4,
  rivalUnseen: 0.4,
  sibling: 0.15,
};

// What the tiles beyond the city's own are, by their ids: who holds each, the city holding it too where one does.
type BeyondTile = { holder: CityData | null; tile: PlayerTile };
type Beyond = Map<string, BeyondTile>;

const beyondOf = (city: CityData, tiles: PlayerTile[]): Beyond => {
  const holders =
    tiles.length === 0
      ? new Map<string, CityData>()
      : tileHolders(city.player.world, tiles);

  return new Map(
    tiles.map((tile) => [
      tile.id,
      { holder: holders.get(`${tile.x},${tile.y}`) ?? null, tile },
    ])
  );
};

// A tile beyond the city's own in words (#1976): what it is, who holds it, and what it yields.
const beyondLabel = (beyond: BeyondTile, city: CityData): string =>
  plainText('CitySquares.beyond', {
    tile: tileName(beyond.tile),
    held: plainText(`CitySquares.held.${holderOf(beyond, city)}`, {
      city: beyond.holder?.name ?? '',
    }),
    yields: yieldWords(beyond.tile, city),
  });

// What a tile is, in words: its terrain and its features.
const tileName = ({ terrain }: PlayerTile): string =>
  plainText('SquareTooltip.list', {
    items: [
      plainText(`${terrain._}.name`, { defaultValue: terrain._, ns: 'world' }),
      ...(terrain.features ?? []).map(({ _ }) =>
        plainText(`Feature.${_}.name`, { defaultValue: _, ns: 'world' })
      ),
    ],
  });

// What a tile yields the city, in words.
const yieldWords = (tile: PlayerTile, city: CityData): string => {
  // What it yields this city, where the rules say that differs from the tile's own (M2c, Civ2).
  const yields = netTileYields(squareYields(tile, city))
    // Food, Production, Trade, as the map draws them.
    .sort((a, b) => a._.charCodeAt(0) - b._.charCodeAt(0))
    .map(({ _, value }) =>
      plainText('CitySquares.yield', {
        name: plainText(`${_}.name`, { defaultValue: _, ns: 'yield' }),
        value,
      })
    );

  return yields.length
    ? plainText('SquareTooltip.list', { items: yields })
    : plainText('CitySquares.no-yields');
};

// An action a plugin offers for a tile (#1976), in words, for its tooltip and label: what it does and costs, and why
//  it can't be done now where it can't. Without the yields its words mark (`yieldMark`), which an attribute can't
//  draw as icons, so a screen reader isn't given their tag characters.
const actionWords = ({ enabled, label, reason }: CityTileAction): string =>
  withoutYieldMarks(
    enabled || reason === undefined
      ? label
      : plainText('CitySquares.action-disabled', { label, reason })
  );

// A square in words, for the button over it: what it is, whether the city works it, and what it yields.
const squareLabel = (
  tile: PlayerTile,
  city: CityData,
  unusable: Map<string, string | null> = new Map()
): string => {
  const { terrain } = tile,
    square = plainText('SquareTooltip.list', {
      items: [
        plainText(`${terrain._}.name`, {
          defaultValue: terrain._,
          ns: 'world',
        }),
        ...(terrain.features ?? []).map(({ _ }) =>
          plainText(`Feature.${_}.name`, { defaultValue: _, ns: 'world' })
        ),
      ],
    }),
    // What it yields this city, where the rules say that differs from the square's own (M2c, Civ2).
    yields = netTileYields(squareYields(tile, city))
      // Food, Production, Trade, as the map draws them.
      .sort((a, b) => a._.charCodeAt(0) - b._.charCodeAt(0))
      .map(({ _, value }) =>
        plainText('CitySquares.yield', {
          name: plainText(`${_}.name`, { defaultValue: _, ns: 'yield' }),
          value,
        })
      ),
    state = squareState(tile, city, unusable),
    // Why a plugin says the city can't work it, where it says.
    reason =
      state === 'unusable' ? unusable.get(`${tile.x},${tile.y}`) ?? null : null;

  return plainText(`CitySquares.${state}${reason === null ? '' : '-because'}`, {
    reason,
    square,
    yields: yields.length
      ? plainText('SquareTooltip.list', { items: yields })
      : plainText('CitySquares.no-yields'),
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
  toggle: (tile: PlayerTile) => void,
  beyond: Beyond,
  context: CityTileActionContext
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
    },
    'square',
    beyond,
    context
  );
};

// What a plugin offers to do with `tile` (#1976): the first that can be done now, else the first. None with no
//  `context`, as on a screen that only shows the city.
const offeredAction = (
  tile: PlayerTile,
  city: CityData,
  context: CityTileActionContext | null
): CityTileAction | null => {
  const actions =
    context === null ? [] : cityTileActionsFor(tile, city, context);

  return actions.find(({ enabled }) => enabled) ?? actions[0] ?? null;
};

// `action`'s mark, to put on its tile, where it has one that shows anything: as text, its marked yields drawn as
//  icons. One that's only spaces, or the invisible characters of a mark for a yield the page doesn't know, is none.
const markOf = (action: CityTileAction | null): HTMLElement | null => {
  if (action?.mark === undefined) {
    return null;
  }

  const mark = s('<span class="city-square-mark" aria-hidden="true"></span>');

  setYieldText(mark, action.mark);

  return mark.querySelector('.yield-in-text') !== null ||
    (mark.textContent ?? '')
      .replace(/[\u{E0000}-\u{E007F}\u2060]/gu, '')
      .trim() !== ''
    ? mark
    : null;
};

/**
 * How dark each tile of the city's map is drawn (#1976), by its id (`zoneShadeOf`): one a plugin marks an action on
 *  (`markOf`, as its button is marked) lightly, wherever it is, one of the city's own tiles, or of `outside` beyond
 *  them; any other of its own not at all, but for one a plugin says it can't work (`cityMapUnusable`); and any other,
 *  that one or one of `outside`, darker. With no `context`, on a screen that only shows the city, none is marked.
 */
export const cityMapZones = (
  city: CityData,
  outside: PlayerTile[],
  context: CityTileActionContext | null
): Map<string, number> => {
  const unusable = cityMapUnusable(city),
    zoneOf = (tile: PlayerTile, own: boolean): [string, number] => [
      tile.id,
      zoneShadeOf(own, markOf(offeredAction(tile, city, context)) !== null),
    ];

  return new Map([
    // One a plugin says the city can't work is shaded as those beyond are, as its button says it can't be worked:
    //  not one it works, or another city does.
    ...city.tiles.map((tile) =>
      zoneOf(tile, squareState(tile, city, unusable) !== 'unusable')
    ),
    ...outside.map((tile) => zoneOf(tile, false)),
  ]);
};

// The buttons themselves, one for each of `placed` that's one of the city's squares, which `place` puts where its
//  square is drawn. The arrow keys move over `topology`'s grid, each button where `placed` has it there (the city
//  map's small world); or, with no grid given, to the nearest button that way on the screen, wherever each has been
//  put, as on a map that can be turned (#1444), and whatever the grid, a hexagonal one too. `name` is what the
//  keyboard's place among them is kept by, apart from another set of buttons for the same city.
//  The tiles beyond the city's own (#1976) in `placed` have buttons too, in `beyond`, which work nothing: a click on
//  one, or on one of the city's own, does what a plugin offers for it (`cityTileActions`), with `context`, where one
//  does.
const squareButtons = <Placed extends { id: string; x: number; y: number }>(
  city: CityData,
  placed: Placed[],
  topology: Topology | null,
  toggle: (tile: PlayerTile) => void,
  place: (button: HTMLButtonElement, at: Placed) => void,
  name = 'square',
  beyond: Beyond = new Map(),
  context: CityTileActionContext | null = null
): HTMLElement => {
  const squares = s('<div class="city-squares" role="group"></div>'),
    // The city's own tiles a plugin says it can't work (#1976).
    unusable = cityMapUnusable(city),
    buttons = new Map<string, HTMLButtonElement>(),
    at = ({ x, y }: { x: number; y: number }): string => `${x},${y}`;

  placed.forEach((localTile) => {
    const outside = beyond.get(localTile.id) ?? null,
      tile = city.tiles.find(({ id }) => id === localTile.id) ?? outside?.tile;

    if (!tile) {
      return;
    }

    const button = s<HTMLButtonElement>(
      '<button type="button" class="btn-bare city-square"></button>'
    );

    place(button, localTile);

    button.dataset.x = String(localTile.x);
    button.dataset.y = String(localTile.y);
    // Where the tile is in the world, as the small world's places move when the map grows on one side.
    button.dataset.worldX = String(tile.x);
    button.dataset.worldY = String(tile.y);
    // Which square it is, for the keyboard to be put back on once the city is drawn again: its label says what the
    //  square is doing, and two squares can read alike. By where it is in the world, as the small world's places move
    //  when the map grows on one side (a tile bought there, #1976).
    button.dataset.focusKey = `${name}:${at(tile)}`;
    // One stop for Tab: the city's own square, until another has had the focus.
    button.setAttribute('tabindex', '-1');
    button.dataset.own = String(tile.id === city.tile.id);
    // What the square is to the city, as its label says in words: for a stylesheet to mark one it can't work where
    //  the map under the buttons doesn't (the 3D map, #1692).
    button.dataset.state =
      outside === null ? squareState(tile, city, unusable) : 'beyond';

    // What a plugin offers to do with the tile (#1976), said in its tooltip, and done by a click in place of working
    //  the tile. Asked again on the click, so a plugin added or taken away since the map was drawn is the one that
    //  answers. One beyond the city's own with none does nothing.
    const offered = (): CityTileAction | null =>
        offeredAction(tile, city, context),
      action = offered(),
      // Without the yields a plugin's reason for one it can't work may mark, as `actionWords`.
      label = withoutYieldMarks(
        outside === null
          ? squareLabel(tile, city, unusable)
          : beyondLabel(outside, city)
      ),
      // One of its own a plugin says it can't work (#1976): a click doesn't work it.
      workable = button.dataset.state !== 'unusable';

    if (outside !== null) {
      button.dataset.holder = holderOf(outside, city);
    }

    // A tile beyond the city's own, or one it can't work, that a click does nothing for, now: still reached by the
    //  keyboard, to be read out.
    if ((outside !== null || !workable) && action?.enabled !== true) {
      button.setAttribute('aria-disabled', 'true');
    }

    if (action === null) {
      button.setAttribute('aria-label', label);

      // Why it can't be worked, under the pointer too.
      if (!workable) {
        button.title = label;
      }
    } else {
      const words = actionWords(action);

      button.dataset.action = action.enabled ? 'enabled' : 'disabled';
      button.title = words;

      // Its mark on the tile, where it has one: what the label says, seen without pointing at it.
      const mark = markOf(action);

      if (mark !== null) {
        button.dataset.marked = '';
        button.append(mark);
      }

      button.setAttribute(
        'aria-label',
        plainText('CitySquares.with-action', { tile: label, action: words })
      );
    }

    // An action that can't be done now leaves one of the city's own tiles to be worked or freed, as it would be with
    //  none.
    button.addEventListener('click', () => {
      const now = offered();

      if (now?.enabled === true) {
        now.run();

        return;
      }

      if (outside === null && workable) {
        toggle(tile);
      }
    });

    buttons.set(at(localTile), button);
    squares.append(button);
  });

  // Said of the map as a whole: what a click does, a plugin's actions too where any tile has one (#1976).
  const all = [...buttons.values()];

  squares.setAttribute(
    'aria-label',
    plainText(
      all.some(({ dataset }) => dataset.action !== undefined)
        ? 'CitySquares.label-with-actions'
        : 'CitySquares.label'
    )
  );

  // One stop for Tab: the square the keyboard was last on here, else the city's own, else (a city whose own square
  //  isn't among those the engine sent) the first.
  const remembered = lastSquare.get(city.id);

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

      // A tile beyond the city's own only where it can be seen: the opening the map shows the city through clips
      //  those past its edges, as they often are (#1976). The city's own are reached wherever they are, as they were.
      const { left, top, right, bottom } = squares.getBoundingClientRect();

      buttons.forEach((button) => {
        if (button === from || button.hidden) {
          return;
        }

        const [x, y] = middle(button);

        if (
          button.dataset.state === 'beyond' &&
          right > left &&
          bottom > top &&
          (x < left || x > right || y < top || y > bottom)
        ) {
          return;
        }

        const [dx, dy] = [x - fromX, y - fromY],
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
  const squares: CitySquare[] = [],
    // The tiles a plugin has the city's map show beyond its own (#1976), as the player knows them: the map draws
    //  them as it does any, with a button for what the plugin offers.
    extra = cityMapExtra(city),
    known =
      extra.length === 0
        ? new Map<string, PlayerTile>()
        : new Map(
            (city.player.world.tiles ?? []).map((tile) => [
              `${tile.x},${tile.y}`,
              tile,
            ])
          ),
    outside = extra.flatMap(({ x, y }): PlayerTile[] => {
      const tile = known.get(`${x},${y}`);

      return tile === undefined || !isSeen(tile) ? [] : [tile];
    }),
    marks = cityMapZones(city, outside, { transport }),
    // Shaded in zones only where the screen shows tiles beyond the city's own, or a plugin marks one of its own.
    zones =
      outside.length === 0 && ![...marks.values()].some((shade) => shade > 0)
        ? null
        : marks;

  return {
    element: squareButtons(
      city,
      [...city.tiles, ...outside],
      null,
      workSquare(city, transport),
      (button, { id, x, y }) =>
        squares.push({
          x,
          y,
          button,
          // Shaded in zones as on the city's own map.
          ...(zones === null ? {} : { shade: zones.get(id) ?? 0 }),
        }),
      'map-square',
      beyondOf(city, outside),
      { transport }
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
      beyond: localBeyond,
      center,
      context,
      height: localHeight,
      tiles: localTiles,
      tilesWorked: localTilesWorked,
      width: localWidth,
    } = cityMapLayout(city, cityMapExtra(city)),
    // Every tile drawn: the city's, and any a plugin has the map show beyond them (#1976).
    drawn = [...localTiles, ...localBeyond],
    // The tiles beyond, as the player's world has them, and how dark each tile drawn is shaded.
    outside =
      localBeyond.length === 0
        ? []
        : ((byId) => localBeyond.map(({ id }) => byId.get(id)!))(
            new Map(city.player.world.tiles.map((tile) => [tile.id, tile]))
          ),
    zones = cityMapZones(city, outside, readOnly ? null : { transport }),
    // Only where there are tiles beyond the city's own, or a plugin marks one of its own, is there shading to draw,
    //  so a game with no plugin asking draws the map as it always has.
    shaded =
      localBeyond.length > 0 || [...zones.values()].some((shade) => shade > 0),
    portalCanvas = s<HTMLCanvasElement>('<canvas></canvas>'),
    cityPortal = makePortal(
      new World(
        {
          ...city.player.world,
          width: localWidth,
          height: localHeight,
          tiles: drawn,
        },
        // The squares round the city's, as their neighbours only: they aren't drawn (#685).
        context
      ),
      transport,
      portalCanvas,
      {
        playerId: city.player.id,
        scale,
        // The art for the world's grid, as the map is drawn with.
        tileSize: nativeTileSize(mapTileset(city.player.world.topologyId)),
      },
      Landscape,
      Fog,
      ...(shaded ? [CityMapShade] : []),
      Cities,
      Units,
      Yields,
      // What a game's plugins mark the tiles with, in a game that has any: over the yields, as on the map, and as
      //  there, a mark drawn as a sprite has its icon only while the player has them shown (`tileIcons`).
      ...(hasTileMarks() ? [TileMarks] : []),
      Unworkable
    );

  // The canvas shows the city's squares, so it is as big as they are in
  // pixels.
  const { width, height } = tileBounds(cityPortal.projection(), [
    center,
    ...drawn,
  ]);

  portalCanvas.height = height;
  portalCanvas.width = width;

  cityPortal.setCenter(center.x, center.y);

  // Every layer is there, but for a test's portal (`makePortal`), which can leave them out to draw none.
  const layer = <T>(found: T | null, name: string): T | null => {
    if (found === null && makePortal === newPortal) {
      throw new Error(`The city map's portal has no ${name} layer.`);
    }

    return found;
  };

  const unworkable = layer(cityPortal.getLayer(Unworkable), 'Unworkable'),
    shade = shaded
      ? layer(cityPortal.getLayer(CityMapShade), 'CityMapShade')
      : null,
    draw = (): void => {
      cityPortal.build(drawn);
      layer(cityPortal.getLayer(Units), 'Units')?.render(
        drawn.filter((tile) =>
          tile.units.some((unit) => unit.player.id !== city.player.id)
        )
      );
      layer(cityPortal.getLayer(Yields), 'Yields')?.render(localTilesWorked);
      unworkable?.render(localTiles);
      shade?.render(drawn);
      cityPortal.render();
    };

  unworkable?.setCity(city);

  // The tiles beyond the city's own (#1976), each someone holds tinted as its holder's, and the map shaded in zones:
  //  the city's own tiles, those beyond that a plugin marks, and the rest.
  let beyond: Beyond = new Map();

  if (shaded) {
    beyond = beyondOf(city, outside);

    const tints = new Map<string, string>();

    localBeyond.forEach((local) => {
      const held = beyond.get(local.id)!,
        player = held.holder?.player ?? held.tile.holder ?? null;

      if (player !== null) {
        tints.set(
          `${local.x},${local.y}`,
          withOpacity(
            playerColours(player)[0]!,
            HOLDER_TINT[holderOf(held, city)]
          )
        );
      }
    });

    shade?.setShade(
      new Map(
        drawn.flatMap(({ id, x, y }): [string, number][] =>
          zones.has(id) ? [[`${x},${y}`, zones.get(id)!]] : []
        )
      ),
      tints
    );
  }

  draw();

  // A game's plugins' art that was still loading is drawn once it's here, as it is on the map (`GameSession`).
  const drawnWith = spritesGeneration();

  void assetStore.pluginArtReady.then((): void => {
    if (spritesGeneration() !== drawnWith) {
      draw();
    }
  });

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
        : renderSquares(city, cityPortal, drawn, portalCanvas, toggle, beyond, {
            transport,
          })
    )
  );
};
