import { isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import { City as CityData, PlayerTile } from '@civ-clone/ui-protocol/types';
import { withoutYieldMarks } from '@civ-clone/ui-protocol/yieldMark';
import { CitySquare } from '@civ-clone/ui-map/MapPortal';
import { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { netTileYields, squareYields } from '@civ-clone/ui-client/lib/yieldMap';
import Transport from '@civ-clone/ui-client/Transport';
import {
  type CityTileAction,
  type CityTileActionContext,
  cityMapExtra,
  cityMapUnusable,
  cityTileActionsFor,
} from '@civ-clone/ui-client/lib/cityMapTiles';
import tileHolders from '@civ-clone/ui-map/lib/tileHolders';
import { s } from '@dom111/element';
import { setYieldText } from './yieldText';
import { zoneShadeOf } from '@civ-clone/ui-map/lib/zoneShade';

// The city's tiles as buttons (#854), with what each is to the city and how dark it's shaded (#1976), for any map they're
//  put over: nothing here draws one (#2185).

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

export const holderOf = (
  { holder, tile }: BeyondTile,
  city: CityData
): TileHolder =>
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
export const HOLDER_TINT: { [holder in TileHolder]: number } = {
  city: 0.4,
  none: 0,
  rival: 0.4,
  rivalUnseen: 0.4,
  sibling: 0.15,
};

// What the tiles beyond the city's own are, by their ids: who holds each, the city holding it too where one does.
type BeyondTile = { holder: CityData | null; tile: PlayerTile };
export type Beyond = Map<string, BeyondTile>;

export const beyondOf = (city: CityData, tiles: PlayerTile[]): Beyond => {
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
 * What's offered for each tile of a city's map, by its id, with its mark: kept for one drawing of the screen, so each is
 *  asked for and drawn once however many of its shading and buttons want it (#2018). Filled as they ask; a new one for
 *  the next drawing. A click asks again (`squareButtons`).
 */
export type CityOffers = Map<
  string,
  { action: CityTileAction | null; mark: HTMLElement | null }
>;

const offerFor = (
  tile: PlayerTile,
  city: CityData,
  context: CityTileActionContext | null,
  offers: CityOffers
): { action: CityTileAction | null; mark: HTMLElement | null } => {
  if (context === null) {
    return { action: null, mark: null };
  }

  let offer = offers.get(tile.id);

  if (offer === undefined) {
    const action = offeredAction(tile, city, context);

    offer = { action, mark: markOf(action) };
    offers.set(tile.id, offer);
  }

  return offer;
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
  context: CityTileActionContext | null,
  offers: CityOffers = new Map()
): Map<string, number> => {
  const unusable = cityMapUnusable(city),
    zoneOf = (tile: PlayerTile, own: boolean): [string, number] => [
      tile.id,
      zoneShadeOf(own, offerFor(tile, city, context, offers).mark !== null),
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
export const squareButtons = <
  Placed extends { id: string; x: number; y: number }
>(
  city: CityData,
  placed: Placed[],
  topology: Topology | null,
  toggle: (tile: PlayerTile) => void,
  place: (button: HTMLButtonElement, at: Placed) => void,
  name = 'square',
  beyond: Beyond = new Map(),
  context: CityTileActionContext | null = null,
  offers: CityOffers = new Map()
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
      { action, mark } = offerFor(tile, city, context, offers),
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
      if (mark !== null) {
        button.dataset.marked = '';
        // The element itself, not a copy: its icons arrive later, in the one they were made for. Where another button
        //  of this drawing has it already, one made afresh.
        button.append(mark.parentNode === null ? mark : markOf(action)!);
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
export const workSquare =
  (city: CityData, transport: Transport) =>
  (tile: PlayerTile): void =>
    transport.send('action', {
      name: 'ChangeWorkedTile',
      id: city.id,
      tile: tile.id,
    });

/**
 * The city's squares as buttons alone, with no map drawn under them, for a screen that shows the city on the map
 *  itself (#1444): the same buttons as the city's own map has (`squareButtons`), each with the square it's for, for
 *  the map to put where it draws that square, the arrow keys moving between them as they lie on the screen.
 */
export const renderMapSquares = (
  city: CityData,
  transport: Transport,
  offers: CityOffers = new Map()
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
    marks = cityMapZones(city, outside, { transport }, offers),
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
      { transport },
      offers
    ),
    squares,
  };
};
