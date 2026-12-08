// How much of the graphics card's memory the 3D map takes, about (docs/3d-renderer.md §9.4): the budget's third figure,
//  for the debug overlay. The browser doesn't say, so it's reckoned from what the scene holds: each mesh's points once,
//  each picture once with its smaller copies, and what's drawn into. With no GPU, so it's tested without a canvas.
//  It's the most the scene could ask for: the card is given a mesh or a picture when it's first drawn, and all in the
//  scene is counted, drawn yet or not. A picture a shader is handed only as it's compiled (`onBeforeCompile`) isn't
//  among its material's own, so whatever hands it over says so (`holds`).

import {
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  InterleavedBufferAttribute,
  Material,
  Object3D,
  SkinnedMesh,
  Texture,
} from 'three';

/** What's drawn into, besides the scene: the canvas and the sun's shadow map. */
export type DrawnInto = {
  /** The canvas's size in its own pixels. */
  width: number;
  height: number;
  /** How many samples each of its pixels has where it's antialiased, or 1. */
  samples: number;
  /** How many texels across the sun's shadow map is, or 0 for none. */
  shadowMap: number;
};

/** What the map takes, in bytes. */
export type Memory = {
  geometries: number;
  textures: number;
  targets: number;
  total: number;
};

// The pictures a material's shader is handed as it's compiled, which the material itself doesn't have.
const held = new WeakMap<Material, Texture[]>();

/** `material`'s shader is handed `picture` as it's compiled (`onBeforeCompile`): counted with the material's own. */
export const holds = (material: Material, picture: Texture): void => {
  held.set(material, [...(held.get(material) ?? []), picture]);
};

/** A picture's smaller copies take a third as much again. */
const MIPMAPS = 4 / 3;

// Where an attribute's numbers are kept: its own, or the buffer it shares with others.
const bytesOf = (
  attribute: BufferAttribute | InterleavedBufferAttribute,
  seen: Set<unknown>
): number => {
  const array =
    'isInterleavedBufferAttribute' in attribute
      ? attribute.data.array
      : attribute.array;

  if (seen.has(array)) {
    return 0;
  }

  seen.add(array);

  // One let go of once the card had it (`onCard`, `stage.ts`) still takes there what it did: as many numbers as it
  //  has points for, of its kind.
  return array.length === 0 && !('isInterleavedBufferAttribute' in attribute)
    ? attribute.count * attribute.itemSize * array.BYTES_PER_ELEMENT
    : array.byteLength;
};

const geometryBytes = (geometry: BufferGeometry, seen: Set<unknown>): number =>
  [
    ...Object.values(geometry.attributes),
    ...Object.values(geometry.morphAttributes).flat(),
    ...(geometry.index === null ? [] : [geometry.index]),
  ].reduce((total, attribute) => total + bytesOf(attribute, seen), 0);

/**
 * A picture's bytes on the card: what it was given where that's known (packed pictures, and those made of numbers),
 *  or four to a texel, with its smaller copies where it has them.
 */
export const textureBytes = (texture: Texture): number => {
  const packed = texture.mipmaps as { data?: { byteLength?: number } }[];

  if (packed.length > 0 && packed.some(({ data }) => data !== undefined)) {
    return packed.reduce(
      (total, { data }) => total + (data?.byteLength ?? 0),
      0
    );
  }

  const image = texture.image as {
      data?: { byteLength?: number } | null;
      depth?: number;
      height?: number;
      width?: number;
    } | null,
    own =
      image?.data?.byteLength ??
      (image?.width ?? 0) * (image?.height ?? 0) * (image?.depth ?? 1) * 4;

  return Math.round(own * (texture.generateMipmaps ? MIPMAPS : 1));
};

/**
 * How much of the card's memory `scene` and what it's `drawn` into take, about. Each mesh's points and each picture
 *  counted once, however many draw it; a mesh drawn many times over has where each copy stands counted too.
 */
export const memoryOf = (scene: Object3D, drawn: DrawnInto): Memory => {
  const buffers = new Set<unknown>(),
    pictures = new Set<Texture>();

  let geometries = 0,
    textures = 0;

  scene.traverse((object) => {
    const { geometry, material } = object as {
      geometry?: BufferGeometry;
      material?: Material | Material[];
    };

    if (geometry !== undefined) {
      geometries += geometryBytes(geometry, buffers);
    }

    if (object instanceof InstancedMesh) {
      geometries += bytesOf(object.instanceMatrix, buffers);

      if (object.instanceColor !== null) {
        geometries += bytesOf(object.instanceColor, buffers);
      }
    }

    const count = (value: unknown): void => {
      if (value instanceof Texture && !pictures.has(value)) {
        pictures.add(value);
        textures += textureBytes(value);
      }
    };

    // A figure's bones are handed to its shader as a picture.
    if (object instanceof SkinnedMesh) {
      count(object.skeleton?.boneTexture);
    }

    [material ?? []]
      .flat()
      .forEach((each) =>
        [
          ...Object.values(each),
          ...Object.values(
            (each as { uniforms?: Record<string, { value: unknown }> })
              .uniforms ?? {}
          ).map(({ value }) => value),
          ...(held.get(each) ?? []),
        ].forEach(count)
      );
  });

  // The canvas: what's shown and what's being drawn, each sample's colour, and each sample's depth. The sun's shadow
  //  map: a depth to each texel, and a colour, which three.js's target has though nothing's drawn to it.
  const pixels = Math.max(0, drawn.width) * Math.max(0, drawn.height),
    samples = Math.max(1, drawn.samples),
    targets =
      pixels * 4 * 2 +
      (samples > 1 ? pixels * 4 * samples : 0) +
      pixels * 4 * samples +
      drawn.shadowMap * drawn.shadowMap * 4 * 2;

  return {
    geometries,
    textures,
    targets,
    total: geometries + textures + targets,
  };
};
