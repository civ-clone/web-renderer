// The world behind the menu on the 3D map, as a backdrop (`MapView3DDeps['backdrop']`).

import { CreateMapView3D } from '@civ-clone/ui-map/MapView3DFactory';
import {
  MAP3D_QUALITY_OPTION,
  qualityFor,
} from '@civ-clone/ui-client/lib/map3dOptions';
import { MapEvent } from '@civ-clone/ui-protocol/mapEvents';
import { PlanSceneFactory, View } from './menuScene';
import World from '@civ-clone/ui-client/lib/World';
import hostedModelSets from '@civ-clone/ui-models-hosted';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';

// How long a unit's step takes to walk, and how far off the haze hides everything.
const STEP = 1100,
  HAZE = 40,
  // What's in view, for each tile the camera is off.
  IN_VIEW = 0.7,
  // How far off the camera draws out to: looking down more steeply the further it is (`orbit`).
  FURTHEST = 17;

// How far down it looks: lower the nearer it is.
const orbit = ({ focus, yaw, distance }: View) => ({
  focus,
  yaw,
  distance,
  pitch: ((28 + distance) * Math.PI) / 180,
});

export const scene3D =
  (createMapView3D: CreateMapView3D): PlanSceneFactory =>
  ({ holder, transport, world, playerId }) => {
    const canvas = document.createElement('canvas');

    canvas.style.cssText = 'width: 100%; height: 100%;';
    holder.append(canvas);

    const map = createMapView3D({
      activateUnit: () => {},
      art: { id: () => 'menu', scale: () => 1, zoom: () => 1 },
      backdrop: {
        walk: { step: STEP, ramp: 300, most: 6000 },
        haze: HAZE,
      },
      cameraDistance: { get: () => null, set: () => {} },
      cityOpener: { opens: () => false, open: () => {} },
      coveredBy: [],
      lockVerticalEdges: false,
      mapCanvas: canvas,
      minimapCanvas: null,
      // Those whose units walk first: the ancient set's figures don't yet.
      models: [...hostedModelSets]
        .sort(
          (a, b) =>
            Number(a.manifest.includes('0ad')) -
            Number(b.manifest.includes('0ad'))
        )
        .map(({ manifest }) => ({ url: manifest })),
      playerId,
      // As much as the player has the 3D map draw, never timed here.
      quality: {
        get: () => qualityFor(options.get(MAP3D_QUALITY_OPTION, 'high')),
        onChange: () => () => {},
      },
      squares: {
        click: () => {},
        prompt: () => ({ close: () => {} }),
        menu: () => {},
        menuOnRightClick: () => false,
        menuOpen: () => false,
        tooltip: () => false,
        endTooltip: () => {},
      },
      transport,
      unitSize: { get: () => 0.75, onChange: () => () => {} },
      unitStatus: () => null,
      world: new World(world),
    }) as ReturnType<CreateMapView3D> & {
      mapEvent(event: MapEvent): void;
      setOrbit(orbit: View & { pitch: number }): void;
    };

    return {
      turns: true,
      furthest: FURTHEST,
      queueTile: (tile) => map.queueTile(tile),
      setTiles: (tiles, changed) => map.world.setTiles(tiles, changed),
      releaseTiles: () => map.releaseTiles(),
      mapEvent: (event) => map.mapEvent(event),
      show: (view) => map.setOrbit(orbit(view)),
      draw: () => {},
      inView: ({ distance }) => distance * IN_VIEW,
      dispose: () => {
        map.dispose();
        canvas.remove();
      },
    };
  };

export default scene3D;
