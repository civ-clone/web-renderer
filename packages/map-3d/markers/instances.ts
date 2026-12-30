// Units' meshes on the 3D map (`drawMarker.ts`: a unit's figures, stand and wall, the ring at its feet; a city's walls
//  were too, till they were laid with the land), drawn as instances (#1204, #1424): every one of the same shape in the
//  same material is drawn in one draw call, where each was a draw call of its own, as the camera sees them and again
//  for the sun's shadows. Each is still a mesh in its marker, placed, copied, walked, blinked and faded as before, but
//  on a layer of its own (`MARKER_LAYER`) that the camera doesn't draw. The stage gathers them as it draws
//  (`gatherCopies`), and draws those the camera sees, or that cast a shadow the sun's shadow map covers
//  (`MarkerInstances#draw`).
//
// A unit's figures that play a clip are skinned, each posed its own way, so they stay on the camera's layer and are
//  drawn as they were. So is one whose material can't be drawn this way: see-through, or more than one.

import {
  Camera,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  Object3D,
  Sphere,
  Sprite,
} from 'three';
import { isBadge } from './badges';

/** The layer marker meshes drawn as instances are on: not the camera's. */
export const MARKER_LAYER = 2;

/** `mesh` drawn as an instance (`MarkerInstances`), on its layer alone. */
export const instanced = <T extends Object3D>(mesh: T): T => {
  mesh.layers.set(MARKER_LAYER);

  return mesh;
};

// Marks a material whose meshes are drawn however small they are on the screen (`drawnFromAfar`).
const FROM_AFAR = 'fromAfar';

/**
 * `material`, whose meshes are gathered to draw however small a marker's models are on the screen (`gatherCopies`): for
 *  what isn't a model, and is still needed from far off.
 */
export const drawnFromAfar = <T extends Material>(material: T): T => {
  material.userData[FROM_AFAR] = true;

  return material;
};

/** Whether `mesh` is drawn however small it is on the screen (`drawnFromAfar`). */
export const isFromAfar = (mesh: Mesh): boolean =>
  !Array.isArray(mesh.material) && mesh.material.userData[FROM_AFAR] === true;

/** What a frame draws of the markers: their badges (`badges.ts`), and their meshes drawn as instances. */
export type Drawn = { sprites: Sprite[]; meshes: Mesh[] };

/**
 * What's shown in `root` to draw together: the sprites on `BADGE_LAYER` and the meshes on `MARKER_LAYER`, each in a
 *  part shown, its material shown, in the order they're found.
 */
export const gatherDrawn = (root: Object3D): Drawn => {
  const sprites: Sprite[] = [],
    meshes: Mesh[] = [];

  root.traverseVisible((object) => {
    if (isBadge(object)) {
      sprites.push(object);

      return;
    }

    const mesh = object as Mesh;

    if (
      mesh.isMesh &&
      !(mesh as InstancedMesh).isInstancedMesh &&
      mesh.layers.isEnabled(MARKER_LAYER) &&
      [mesh.material].flat().some((material) => material.visible)
    ) {
      meshes.push(mesh);
    }
  });

  return { sprites, meshes };
};

// What of a copy could be gathered, each with what it's in, itself first, up to the copy: found once, as walking all of
//  every copy each frame was a sixth of a frame's work far out on a late game.
type Part<T> = { object: T; within: Object3D[] };
type Parts = {
  sprites: Part<Sprite>[];
  meshes: Part<Mesh>[];
  /** Those of the meshes drawn however small (`isFromAfar`). */
  fromAfar: Part<Mesh>[];
};

const partsOf = new WeakMap<Object3D, Parts>(),
  partsIn = (copy: Object3D): Parts => {
    const had = partsOf.get(copy);

    if (had !== undefined) {
      return had;
    }

    const parts: Parts = { sprites: [], meshes: [], fromAfar: [] };

    copy.traverse((object) => {
      const within: Object3D[] = [];

      for (
        let at: Object3D | null = object;
        at !== null && at !== copy;
        at = at.parent
      ) {
        within.push(at);
      }

      if (object instanceof Sprite) {
        parts.sprites.push({ object, within });
      } else if (
        (object as Mesh).isMesh &&
        !(object as InstancedMesh).isInstancedMesh
      ) {
        const part = { object: object as Mesh, within };

        parts.meshes.push(part);

        if (isFromAfar(part.object)) {
          parts.fromAfar.push(part);
        }
      }
    });
    partsOf.set(copy, parts);

    return parts;
  },
  shown = ({ within }: Part<Object3D>): boolean => {
    for (let index = 0; index < within.length; index++) {
      if (!within[index]!.visible) {
        return false;
      }
    }

    return true;
  };

/**
 * What's shown in `root`'s children to draw together, as `gatherDrawn` finds it, in the same order, without walking
 *  each of them every time: what a child's made of is looked for once, the first time it's gathered, so it's for
 *  children that nothing's added to or taken from after (a marker's copies are made whole, and made again to change).
 *  Whether each is shown, on its layer, in a material shown, is asked every time. A child that `models`
 *  returns false for has only its badges gathered, and what's drawn from however far off (`drawnFromAfar`), not its
 *  other meshes.
 */
export const gatherCopies = (
  root: Object3D,
  models: (copy: Object3D) => boolean = () => true
): Drawn => {
  const sprites: Sprite[] = [],
    meshes: Mesh[] = [];

  if (!root.visible) {
    return { sprites, meshes };
  }

  root.children.forEach((copy) => {
    if (!copy.visible) {
      return;
    }

    const parts = partsIn(copy);

    parts.sprites.forEach((part) => {
      if (shown(part) && isBadge(part.object)) {
        sprites.push(part.object);
      }
    });

    (models(copy) ? parts.meshes : parts.fromAfar).forEach((part) => {
      const mesh = part.object;

      if (
        shown(part) &&
        mesh.layers.isEnabled(MARKER_LAYER) &&
        [mesh.material].flat().some((material) => material.visible)
      ) {
        meshes.push(mesh);
      }
    });
  });

  return { sprites, meshes };
};

/** Whether `mesh` can be drawn as an instance of others like it: not skinned, in one material, solid. */
export const batchable = (mesh: Mesh): boolean =>
  !(mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh &&
  !Array.isArray(mesh.material) &&
  !(mesh.material as Material).transparent;

/**
 * What `mesh` is drawn as an instance with: the same shape, in the same material, casting and taking shadows the same,
 *  in the same order. `casts` is whether it casts now, where that isn't as it's set to (`MarkerInstances.draw`).
 */
export const batchKey = (mesh: Mesh, casts = mesh.castShadow): string =>
  [
    mesh.geometry.id,
    (mesh.material as Material).id,
    casts,
    mesh.receiveShadow,
    mesh.renderOrder,
  ].join(' ');

const sphere = new Sphere(),
  viewing = new Matrix4();

// How many of a batch there's room for at first, doubling as more are drawn; and how long, in ms, one's kept, hidden,
//  with none drawn in it, before it's let go of as it's next drawn: so a unit blinking out and in (half a second
//  each), or a walker leaving and coming back, doesn't make it afresh each time, however often frames come.
const ROOM = 16,
  KEEP = 3000;

/** The markers' meshes, drawn as instances: add `group` to the scene, and `draw` them as each frame's drawn. */
export class MarkerInstances {
  readonly group = new Group();
  #batches = new Map<string, InstancedMesh>();
  // When each batch had none drawn in it from, in ms.
  #idle = new Map<string, number>();
  #seen = new Frustum();
  #shadowed = new Frustum();

  /** The batches kept now, by their key (`batchKey`): those with none drawn in them hidden. */
  get batches(): ReadonlyMap<string, InstancedMesh> {
    return this.#batches;
  }

  /**
   * Draws `meshes` (`gatherCopies`) as instances: those `camera` sees, or that cast a shadow `shadow` (the sun's shadow
   *  camera, aimed) covers, each with others like it (`batchKey`). One that can't be drawn so (`batchable`) is put on
   *  the camera's layer too, to be drawn as a mesh of its own. A batch with none drawn in it is hidden, and let go of
   *  once it's had none for `KEEP` ms, `now` being the time. The world's matrices as they are: the caller works them
   *  out first. `casts` says whether a mesh casts its shadow now, where that isn't simply as it's set to: those that
   *  don't are drawn in a batch of their own. How many are drawn as instances.
   */
  draw(
    meshes: readonly Mesh[],
    camera: Camera,
    shadow: Camera | null,
    now: number = performance.now(),
    casts: (mesh: Mesh) => boolean = (mesh) => mesh.castShadow
  ): number {
    this.#seen.setFromProjectionMatrix(
      viewing.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      )
    );

    if (shadow !== null) {
      this.#shadowed.setFromProjectionMatrix(
        viewing.multiplyMatrices(
          shadow.projectionMatrix,
          shadow.matrixWorldInverse
        )
      );
    }

    const groups = new Map<string, Mesh[]>(),
      casting = new Map<string, boolean>();
    let drawn = 0;

    meshes.forEach((mesh) => {
      if (!batchable(mesh)) {
        mesh.layers.enable(0);

        return;
      }

      mesh.layers.disable(0);

      const shades = casts(mesh);

      if (mesh.frustumCulled) {
        const { geometry } = mesh;

        if (geometry.boundingSphere === null) {
          geometry.computeBoundingSphere();
        }

        sphere.copy(geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);

        if (
          !this.#seen.intersectsSphere(sphere) &&
          !(
            shadow !== null &&
            shades &&
            this.#shadowed.intersectsSphere(sphere)
          )
        ) {
          return;
        }
      }

      const key = batchKey(mesh, shades),
        group = groups.get(key);

      if (group === undefined) {
        groups.set(key, [mesh]);
        casting.set(key, shades);
      } else {
        group.push(mesh);
      }
    });

    // Those with none drawn now hidden, and let go of once they've had none for a while: the meshes' shapes and
    //  materials are the markers' own.
    this.#batches.forEach((batch, key) => {
      if (groups.has(key)) {
        this.#idle.delete(key);
        batch.visible = true;

        return;
      }

      const since = this.#idle.get(key) ?? now;

      batch.visible = false;
      batch.count = 0;

      if (now - since > KEEP) {
        this.group.remove(batch);
        batch.dispose();
        this.#batches.delete(key);
        this.#idle.delete(key);
      } else {
        this.#idle.set(key, since);
      }
    });

    groups.forEach((group, key) => {
      const batch = this.#batch(
          key,
          group[0]!,
          group.length,
          casting.get(key) === true
        ),
        { array } = batch.instanceMatrix;

      group.forEach((mesh, index) => {
        array.set(mesh.matrixWorld.elements, index * 16);
      });

      batch.count = group.length;
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0, group.length * 16);
      batch.instanceMatrix.needsUpdate = true;
      // Round where they are now, for three.js to cull it by, as the camera and the sun's shadows see it.
      batch.computeBoundingSphere();
      drawn += group.length;
    });

    return drawn;
  }

  dispose(): void {
    this.#batches.forEach((batch) => batch.dispose());
    this.#batches.clear();
    this.#idle.clear();
    this.group.clear();
  }

  // The batch drawn with `key`, like `like`, with room for `count`: made afresh, twice as big, where there isn't.
  #batch(
    key: string,
    like: Mesh,
    count: number,
    casts: boolean
  ): InstancedMesh {
    const before = this.#batches.get(key);

    if (before !== undefined && before.instanceMatrix.count >= count) {
      return before;
    }

    let room = before?.instanceMatrix.count ?? ROOM;

    while (room < count) {
      room *= 2;
    }

    if (before !== undefined) {
      this.group.remove(before);
      before.dispose();
    }

    const batch = new InstancedMesh(
      like.geometry,
      like.material as Material,
      room
    );

    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    batch.castShadow = casts;
    batch.receiveShadow = like.receiveShadow;
    batch.renderOrder = like.renderOrder;
    batch.name = key;
    this.#batches.set(key, batch);
    this.group.add(batch);

    return batch;
  }
}

export default MarkerInstances;
