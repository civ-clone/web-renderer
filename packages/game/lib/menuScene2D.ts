// The world behind the menu drawn flat, with the map's own layers. The canvas holds the whole world and a screen more,
//  drawn once and then only where it changes; the camera slides and scales that picture, so moving it costs next to
//  nothing.

import { HEIGHT, PlanSceneFactory, View, WIDTH, ground } from './menuScene';
import Cities from '@civ-clone/ui-map/components/Map/Cities';
import Fog from '@civ-clone/ui-map/components/Map/Fog';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import { Map as MapLayer } from '@civ-clone/ui-map/components/Map';
import Portal from '@civ-clone/ui-map/components/Portal';
import TileQueue from '@civ-clone/ui-map/lib/TileQueue';
import Units from '@civ-clone/ui-map/components/Map/Units';
import World from '@civ-clone/ui-client/lib/World';
import { ensureMapArt } from '@civ-clone/ui-assets/lib/installPacks';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';

const GRID = 'hex-odd-r',
  // The picture's scale at a camera's distance of 1: at 9 it's shown about 1.8 times the art's size.
  ZOOM = 16,
  // The furthest off the camera is, which the picture's size allows for.
  FURTHEST = 12;

const wrap = (value: number, span: number): number =>
  ((value % span) + span) % span;

/** Resolves once the grid's art is ready to draw with. */
export const scene2D = async (): Promise<PlanSceneFactory> => {
  await ensureMapArt(GRID);

  return ({ holder, transport, world: worldData, playerId }) => {
    const canvas = document.createElement('canvas'),
      world = new World(worldData),
      styled = mapTileset(GRID).cities.mode === 'styles',
      portal = new Portal(
        world,
        transport,
        canvas,
        { scale: 1, playerId },
        Landscape,
        Fog as typeof MapLayer,
        ...((styled ? [Cities, Units] : [Units, Cities]) as (typeof MapLayer)[])
      ),
      queue = new TileQueue(),
      // As big as the window can grow, or be turned, to: the picture isn't remade for a new size.
      cover = Math.max(
        window.innerWidth,
        window.innerHeight,
        window.screen.width,
        window.screen.height
      ),
      // The world's size in the picture's pixels, after which it repeats.
      period = portal.projection().wrapPeriod(),
      across = period.x!,
      down = period.y!,
      furthest = ZOOM / FURTHEST;
    let dirty = true;

    canvas.width = Math.ceil(across + cover / furthest);
    canvas.height = Math.ceil(down + cover / furthest);
    canvas.style.cssText =
      'transform-origin: 0 0; image-rendering: pixelated; will-change: transform;';
    holder.append(canvas);

    // Where the first tile is in the world, and on the canvas.
    const [firstX, firstY] = portal.projection().tileToPixel(0, 0),
      {
        x: boxX,
        y: boxY,
        width: boxWidth,
        height: boxHeight,
      } = portal.boxOf({
        x: 0,
        y: 0,
      }),
      [fromU, fromV] = ground({ x: 0, y: 0 }),
      originX = firstX - boxX,
      originY = firstY - boxY;

    return {
      turns: false,
      furthest: FURTHEST,
      queueTile: (tile) => void queue.queue(tile),
      setTiles: (tiles, changed) => world.setTiles(tiles, changed),
      releaseTiles: () => {
        queue.release();
        dirty = true;
      },
      mapEvent: () => {},
      show: ({ focus: [u, v], distance }: View): void => {
        const zoom = ZOOM / distance,
          { innerWidth: width, innerHeight: height } = window,
          halfX = width / 2 / zoom,
          halfY = height / 2 / zoom,
          x = firstX + boxWidth / 2 + (u - fromU) * (across / WIDTH) - originX,
          y =
            firstY +
            boxHeight / 2 +
            (v - fromV) * (down / ((HEIGHT * Math.sqrt(3)) / 2)) -
            originY,
          // The copy of that place with a screen's worth of picture round it.
          atX = wrap(x - halfX, across) + halfX,
          atY = wrap(y - halfY, down) + halfY;

        canvas.style.transform = `translate(${width / 2 - atX * zoom}px, ${
          height / 2 - atY * zoom
        }px) scale(${zoom})`;
      },
      draw: (): void => {
        if (!dirty) {
          return;
        }

        dirty = false;
        portal.build(queue.take());
        portal.render();
      },
      inView: ({ distance }) =>
        (Math.min(window.innerWidth, window.innerHeight) /
          2 /
          (ZOOM / distance) /
          boxWidth) *
        1.2,
      dispose: (): void => {
        portal.dispose();
        canvas.remove();
      },
    };
  };
};

export default scene2D;
