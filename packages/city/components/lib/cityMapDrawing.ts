import { City as CityData, PlayerTile } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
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
  type CityTileActionContext,
  cityMapExtra,
} from '@civ-clone/ui-client/lib/cityMapTiles';
import CityMapShade from '@civ-clone/ui-map/components/Map/CityMapShade';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import cityMapLayout from '@civ-clone/ui-map/lib/cityMapLayout';
import { hasTileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { withOpacity } from '@civ-clone/ui-map/lib/territory';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';
import { s } from '@dom111/element';
import { tileBounds } from '@civ-clone/ui-map/lib/projection';
import {
  type Beyond,
  type CityOffers,
  beyondOf,
  cityMapZones,
  HOLDER_TINT,
  holderOf,
  squareButtons,
  workSquare,
} from './cityTileButtons';

// The city's map, drawn as the 2D map draws it, with its tiles' buttons over it (#746).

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
  context: CityTileActionContext,
  offers: CityOffers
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
    context,
    offers
  );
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
  scale: number = cityMapScale(portal),
  offers: CityOffers = new Map()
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
    zones = cityMapZones(
      city,
      outside,
      readOnly ? null : { transport },
      offers
    ),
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

  // A game's plugins' art that was still loading is drawn once it's here, as it is on the map (`GameSession`): but
  //  not on a map since replaced, or whose screen has closed (#2135).
  const drawnWith = spritesGeneration();

  void assetStore.pluginArtReady.then((): void => {
    if (portalCanvas.isConnected && spritesGeneration() !== drawnWith) {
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
        : renderSquares(
            city,
            cityPortal,
            drawn,
            portalCanvas,
            toggle,
            beyond,
            { transport },
            offers
          )
    )
  );
};
