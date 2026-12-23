// A set of models made in a test, served to `loadModels` by a `fetch` of its own: a manifest, and glTF binaries whole
//  in themselves, small enough to write out here (#1381).

/**
 * A glTF binary of a triangle and a node, `arm`, over it, with a clip for each of `clips`, by its name, as long as it
 *  says in seconds, turning the arm.
 */
export const tinyGlb = (clips: { [name: string]: number } = {}): Uint8Array => {
  const views: Float32Array[] = [],
    accessors: object[] = [],
    accessor = (values: number[], type: string, size: number): number => {
      views.push(Float32Array.from(values));
      accessors.push({
        bufferView: views.length - 1,
        componentType: 5126,
        count: values.length / size,
        type,
        // As glTF asks of positions and of a clip's times.
        min: Array.from({ length: size }, (_, at) =>
          Math.min(...values.filter((_value, index) => index % size === at))
        ),
        max: Array.from({ length: size }, (_, at) =>
          Math.max(...values.filter((_value, index) => index % size === at))
        ),
      });

      return accessors.length - 1;
    },
    position = accessor([0, 0, 0, 1, 0, 0, 0, 1, 0], 'VEC3', 3),
    animations = Object.entries(clips).map(([name, duration]) => ({
      name,
      samplers: [
        {
          input: accessor([0, duration], 'SCALAR', 1),
          output: accessor([0, 0, 0, 1, 0, 0, 1, 0], 'VEC4', 4),
        },
      ],
      channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
    }));

  let offset = 0;

  const bufferViews = views.map((view) => {
      const made = {
        buffer: 0,
        byteOffset: offset,
        byteLength: view.byteLength,
      };

      offset += view.byteLength;

      return made;
    }),
    text = new TextEncoder().encode(
      JSON.stringify({
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0, 1] }],
        nodes: [{ name: 'body', mesh: 0 }, { name: 'arm' }],
        meshes: [{ primitives: [{ attributes: { POSITION: position } }] }],
        accessors,
        bufferViews,
        buffers: [{ byteLength: offset }],
        ...(animations.length > 0 ? { animations } : {}),
      })
    ),
    // A chunk's length a multiple of four, the JSON's made up with spaces.
    padded = Math.ceil(text.length / 4) * 4,
    glb = new Uint8Array(12 + 8 + padded + 8 + offset),
    head = new DataView(glb.buffer);

  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, glb.length, true);
  head.setUint32(12, padded, true);
  head.setUint32(16, 0x4e4f534a, true);
  glb.fill(0x20, 20, 20 + padded);
  glb.set(text, 20);
  head.setUint32(20 + padded, offset, true);
  head.setUint32(24 + padded, 0x004e4942, true);

  let at = 28 + padded;

  views.forEach((view) => {
    glb.set(new Uint8Array(view.buffer), at);
    at += view.byteLength;
  });

  return glb;
};

/** A set of models' manifest, of `models` naming what `names` says. */
export const tinyManifest = (models: object, names: object): object => {
  const licence = {
    name: 'CC0 1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  };

  return {
    schema: 1,
    kind: 'models',
    id: 'tiny',
    name: 'Tiny',
    licence,
    credits: [
      {
        work: 'Tiny',
        author: 'dom111',
        url: 'https://github.com/civ-clone/web-renderer',
        licence,
      },
    ],
    scale: 0.1,
    models,
    names: { unit: {}, ...names },
  };
};

/** Has `location` and `fetch` as a page at `https://civ.test/` has them, serving `files` by their paths beside it. */
export const serve = (files: { [path: string]: object | Uint8Array }): void => {
  Object.assign(globalThis, {
    location: { href: 'https://civ.test/', origin: 'https://civ.test' },
    fetch: async (url: string): Promise<Response> => {
      const file = files[new URL(url).pathname.slice(1)];

      return file === undefined
        ? new Response(null, { status: 404 })
        : new Response(
            file instanceof Uint8Array
              ? (file as BodyInit)
              : JSON.stringify(file)
          );
    },
  });
};
