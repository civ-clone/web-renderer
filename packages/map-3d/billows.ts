// A puff of battle smoke where a unit falls, or a shot leaves or lands, on the 3D map (docs/3d-renderer.md §8.2): the
//  billowing particles that rise from a burning city (`plume.ts`), burst once rather than going round.

import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { DataTexture, MeshBasicMaterial, Object3D } from 'three';
import { PuffUniforms, smokeMaterial } from './plume';
import { SMOKE_ORDER } from './water';
import type { WindUniforms } from './wind';

// How many particles a puff is, and how high its furthest rises, at its size of 1.
const PARTICLES = 18,
  SCALE = 0.42;

// A share, 0 to 1, from a whole number: the same each time.
const share = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;

  return x - Math.floor(x);
};

// A stage's puffs' shapes, by number.
type PuffShapes = Map<number, BufferGeometry>;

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

/**
 * A stage's puffs: their shapes and materials, its own to dispose of, as a renderer listens to each it draws. A
 *  puff's material is kept for the next once it's given back: letting the last one go would let the shader go with it,
 *  to be compiled again at the next battle.
 */
export class Puffs {
  #shapes: PuffShapes = new Map();
  #materials = new Set<MeshBasicMaterial>();
  #spare: MeshBasicMaterial[] = [];

  constructor(private wind: WindUniforms, private noise: DataTexture) {}

  /** A material of a puff's own, to be shared by its copies. */
  take(): MeshBasicMaterial {
    const spare = this.#spare.pop();

    if (spare !== undefined) {
      return spare;
    }

    const uniforms: PuffUniforms = {
        puffThrough: { value: 0 },
        puffSize: { value: 1 },
        puffFlash: { value: 0 },
      },
      material = smokeMaterial(this.wind, this.noise, uniforms);

    material.userData['puff'] = uniforms;
    this.#materials.add(material);

    return material;
  }

  /** A puff's material, finished with. */
  give(material: MeshBasicMaterial): void {
    this.#spare.push(material);
  }

  /** A copy of a puff, drawn in its `material`, its shape one of a few by its `seed`. */
  mesh(material: MeshBasicMaterial, seed: number): Object3D {
    const mesh = new Mesh(geometryOf(this.#shapes, seed), material);

    // Its quads are spread by the shader, past where its points are.
    mesh.frustumCulled = false;
    // As a city's smoke is, or the sea and the cloud, drawn after it, would paint over it: it writes no depth.
    mesh.renderOrder = SMOKE_ORDER;

    return mesh;
  }

  dispose(): void {
    this.#materials.forEach((material) => material.dispose());
    this.#shapes.forEach((geometry) => geometry.dispose());
  }
}

/** A puff's `material`, `size` big, `through` its time, alight at its start where it `flashes`. */
export const shapePuff = (
  material: MeshBasicMaterial,
  through: number,
  size: number,
  flashes: boolean
): void => {
  const uniforms = material.userData['puff'] as PuffUniforms;

  uniforms.puffThrough.value = through;
  uniforms.puffSize.value = size;
  uniforms.puffFlash.value = flashes ? Math.max(0, 1 - through * 3) : 0;
  material.visible = through < 1;
};
