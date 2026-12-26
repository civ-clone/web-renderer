// A puff of battle smoke on a backdrop (`MapView3DDeps['backdrop']`): in place of the solid blobs (`markers/puff.ts`),
//  the billowing particles that rise from a burning city (`plume.ts`), bursting out from where a unit fell or a shot
//  left or landed.

import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { DataTexture, MeshBasicMaterial, Object3D } from 'three';
import { PuffUniforms, smokeMaterial } from './plume';
import type { WindUniforms } from './wind';

// How many particles a puff is, and how high its furthest rises, at its size of 1.
const PARTICLES = 18,
  SCALE = 0.42;

// A share, 0 to 1, from a whole number: the same each time.
const share = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;

  return x - Math.floor(x);
};

/**
 * The puffs' shapes a stage has made, its own to dispose of: a renderer listens to each geometry it draws, so one kept
 *  past its stage would keep the renderer with it.
 */
export type PuffShapes = Map<number, BufferGeometry>;

// A puff's quads, each leaning its own way out from the middle, one of a few shapes by `seed`.
const geometryOf = (geometries: PuffShapes, seed: number): BufferGeometry => {
  const shape = Math.abs(Math.round(seed)) % 12;
  let geometry = geometries.get(shape);

  if (geometry === undefined) {
    const positions = new Float32Array(PARTICLES * 6 * 3),
      colours = new Float32Array(PARTICLES * 6 * 4);

    for (let quad = 0; quad < PARTICLES; quad++) {
      const n = shape * PARTICLES + quad + 1,
        angle = share(n) * Math.PI * 2,
        out = share(n + 500),
        at = [
          Math.cos(angle) * out * 0.06,
          0.04 + share(n + 900) * 0.07,
          Math.sin(angle) * out * 0.06,
        ],
        // How big, which way it leans (east, south), and how often it'd rise, which a puff's own time takes over.
        colour = [
          SCALE * (0.6 + 0.6 * share(n + 1300)),
          Math.cos(angle) * out * 0.8,
          Math.sin(angle) * out * 0.8,
          1,
        ];

      for (let corner = 0; corner < 6; corner++) {
        positions.set(at, (quad * 6 + corner) * 3);
        colours.set(colour, (quad * 6 + corner) * 4);
      }
    }

    geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colours, 4));
    geometries.set(shape, geometry);
  }

  return geometry;
};

export const billows = (
  wind: WindUniforms,
  noise: DataTexture,
  seed: number,
  shapes: PuffShapes
): Object3D => {
  const uniforms: PuffUniforms = {
      puffThrough: { value: 0 },
      puffSize: { value: 1 },
      puffFlash: { value: 0 },
    },
    material = smokeMaterial(wind, noise, uniforms),
    mesh = new Mesh(geometryOf(shapes, seed), material);

  material.userData['puff'] = uniforms;
  // Its quads are spread by the shader, past where its points are.
  mesh.frustumCulled = false;

  return mesh;
};

/** A puff's particles, `size` big, `through` its time, alight at its start where it `flashes`. */
export const shapeBillows = (
  puff: Object3D,
  through: number,
  size: number,
  flashes: boolean
): void => {
  puff.traverse((part) => {
    const uniforms = (part as Mesh<BufferGeometry, MeshBasicMaterial>).material
      ?.userData['puff'] as PuffUniforms | undefined;

    if (uniforms === undefined) {
      return;
    }

    uniforms.puffThrough.value = through;
    uniforms.puffSize.value = size;
    uniforms.puffFlash.value = flashes ? Math.max(0, 1 - through * 3) : 0;
    part.visible = through < 1;
  });
};

/** A puff taken away: its material, its own, let go of. Its geometry's shared with others of its shape. */
export const disposeBillows = (puff: Object3D): void => {
  puff.traverse((part) => {
    (part as Mesh<BufferGeometry, MeshBasicMaterial>).material?.dispose?.();
  });
};
