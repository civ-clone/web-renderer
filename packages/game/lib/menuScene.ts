// How the world behind the menu (`menuWorld`) is drawn: flat, in the map's pixel art, or on the 3D map. 3D is used only
//  where its models are already in the browser's cache, so the menu never fetches them for a backdrop.

import { MapEvent } from '@civ-clone/ui-protocol/mapEvents';
import { Tile } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import type { World as WorldData } from '@civ-clone/ui-protocol/types';
import hostedModelSets from '@civ-clone/ui-models-hosted';
import { hasWebGL2, loadMap3DScript } from './map3d';
import scene2D from './menuScene2D';
import scene3D from './menuScene3D';

// The world: an even height, as the hex grid needs to wrap both ways.
export const WIDTH = 40,
  HEIGHT = 26;

export type Point = [number, number];

/** Where the camera looks on the ground (a tile 1 across), which way it faces, and how far off it is. */
export type View = { focus: Point; yaw: number; distance: number };

export type MenuScene = {
  // Whether its camera turns.
  turns: boolean;
  // How far off its camera draws out to.
  furthest: number;
  queueTile(tile: Tile): void;
  setTiles(tiles: Tile[], changed: boolean): void;
  releaseTiles(): void;
  mapEvent(event: MapEvent): void;
  // Puts the camera at `view`.
  show(view: View): void;
  // Draws what's changed, once a frame.
  draw(): void;
  // How far from where it looks is seen, in tiles.
  inView(view: View): number;
  dispose(): void;
};

export type PlanSceneFactory = (deps: {
  holder: HTMLElement;
  transport: Transport;
  world: WorldData;
  playerId: () => string;
}) => MenuScene;

/** Where the hex grid's tile is on the ground, as the 3D map lays it (`layouts/hexOddR.ts`). */
export const ground = ({ x, y }: { x: number; y: number }): Point => [
  x + 0.5 + (y & 1) * 0.5,
  1 / Math.sqrt(3) + (y * Math.sqrt(3)) / 2,
];

// Which was shown last, so the next visit has the other.
const LAST = 'menuBackdrop';

// Whether `url` is in the browser's cache, asked without fetching it, or nothing.
const cached = async (url: string): Promise<Response | null> => {
  try {
    const response = await fetch(url, {
      cache: 'only-if-cached',
      mode: 'same-origin',
    });

    return response.ok ? response : null;
  } catch {
    return null;
  }
};

// Whether all the 3D map's models are cached: each set's manifest, and every file they name. Not its script, which is
//  small beside them, and has a new address with each build.
const has3DCached = async (): Promise<boolean> => {
  if (!hasWebGL2()) {
    return false;
  }

  const sets = await Promise.all(
    hostedModelSets.map(async ({ manifest }): Promise<boolean> => {
      const response = await cached(manifest);

      if (response === null) {
        return false;
      }

      const at = new URL(manifest, document.baseURI),
        files = new Set(
          (await response.text()).match(/[^"\\]+\.(glb|png|webp|jpg)(?=")/g) ??
            []
        );

      return (
        await Promise.all(
          [...files].map((file) => cached(new URL(file, at).href))
        )
      ).every((found) => found !== null);
    })
  );

  return sets.every(Boolean);
};

/**
 * Gives a scene for each world in turn. Flat, and 3D every other time where that costs no download; `?menubattle=2d`
 *  or `?menubattle=3d` asks for one.
 */
export const planScenes = async (): Promise<() => PlanSceneFactory> => {
  const asked = new URLSearchParams(window.location.search).get('menubattle'),
    create3D =
      asked === '3d' || (asked !== '2d' && (await has3DCached()))
        ? await loadMap3DScript().catch(() => null)
        : null,
    flat = await scene2D();

  return (): PlanSceneFactory => {
    const use3D =
      create3D !== null &&
      (asked === '3d' || window.localStorage.getItem(LAST) !== '3d');

    window.localStorage.setItem(LAST, use3D ? '3d' : '2d');

    return use3D ? scene3D(create3D) : flat;
  };
};
