// Smoke and fire on the 3D map (#1932, #1933, #1934): a plume of smoke rising from a city in civil disorder's fires,
//  a factory's chimneys and Krakatoa's crater, a plume of steam from Old Faithful's vent, and the flames of the fires,
//  with embers rising from them into the smoke.
//
// A plume is a stream of puffs, each a soft, lumpy billow on a quad turned to face the camera: born small and dark
//  where it's laid, its foot, it rises, swells, drifts the way it leans (with the wind, and away from a city's units)
//  and lightens as it thins, then fades away, and another is born. Each puff goes round a whole number of times a
//  cycle (`PLUME.cycle`), each at its own point in it, so the plume's always whole and never jumps. Flames are quads
//  standing upright, turned about the upright to face the camera, a noise rising through each tearing its top into
//  licking tongues, hot at its foot and fading out at its tips; embers are sparks rising from the fire into its smoke.
//
// All of it's moved in the shaders, by the phase the wind's uniforms carry (`wind.ts`'s `plumePhase`), so a plume
//  costs nothing to draw from one frame to the next but its frame. Where less motion's asked for, or the camera's
//  drawn back past where plants sway, it stands as at the start of its cycle: a whole plume still. Every point laid is
//  its plume's foot: which corner of its puff it is goes by its place in the geometry (`gl_VertexID`), six to a quad,
//  and its puff's own step and seed by which quad. What moves it is in its colour's four numbers:
//  - smoke (`OverlayMesh#smoke`): its plume's scale, which way it leans along the ground (east, south) and how many
//    times a cycle its puffs rise, less than 0 where it's steam (`Plume#steam`);
//  - fire (`OverlayMesh#fire`): a flame's width and height, and 0; or an ember's plume's scale and lean, and 1.
//
// `puffAt` and `emberAt` are the shaders' motion in numbers, so what's laid can be checked for where it reaches
//  (`plumeEnvelope`) without a GPU.

import {
  CustomBlending,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';
import type { WindUniforms } from './wind';
import { PLUME_CYCLE, replaced } from './wind';
import { holds } from './memory';

/** How a plume moves, its lengths as shares of its scale (`Plume#scale`). */
export const PLUME = {
  // How long before it's all as it began, in seconds (`wind.ts`, which carries its phase).
  cycle: PLUME_CYCLE,
  // How high a puff rises over its life, and how far it drifts the way its plume leans, at most (`Plume#lean` whole).
  rise: 1,
  drift: 0.75,
  // How big a puff is at its birth and as it fades, half across, before its own share (`own`) of that.
  born: 0.035,
  grown: 0.27,
  // How much bigger or smaller a puff is than another, either way, as a share.
  own: 0.15,
  // How far a puff strays from its plume's middle, either side, as it rises, and how far it sways to and fro, at most,
  //  at its life's end; and how many times a cycle it sways.
  scatter: 0.035,
  sway: 0.035,
  swaying: 3,
  // How many puffs a plume has, for each of its scale, and the fewest and the most.
  puffs: 40,
  fewest: 12,
  most: 30,
  // A plume this big or bigger rises slowly, once a cycle; a smaller one twice.
  slow: 0.5,
  // Embers: how many a plume has, for each of its scale; how many times a cycle each rises; how far up its plume's
  //  path it gets before it's out; and how big one is, half across.
  embers: 30,
  emberRate: 5,
  emberReach: 0.55,
  ember: 0.012,
  // Steam (`Plume#steam`): how far through a puff's life it's thinned away, from when it starts to.
  steamThins: [0.3, 0.85],
} as const;

/**
 * A plume of smoke: its foot, where its puffs are born (east, up, south); how big it is, the height its puffs rise to,
 *  in world units; and which way it leans along the ground (east, south), as far as its whole drift, no further. Or,
 *  `steam`, a plume of steam, as from a geyser's vent: white from its foot, with no glow there, thinning away sooner.
 *  It moves as smoke does.
 */
export type Plume = {
  foot: readonly [number, number, number];
  scale: number;
  lean: readonly [number, number];
  steam?: boolean;
};

/** How many puffs a plume `scale` big has (`PLUME.puffs`). */
export const plumePuffs = (scale: number): number =>
  Math.round(Math.min(PLUME.most, Math.max(PLUME.fewest, scale * PLUME.puffs)));

/** How many times a cycle a plume `scale` big's puffs rise: a big plume slowly (`PLUME.slow`). */
export const plumeRate = (scale: number): number =>
  scale >= PLUME.slow ? 1 : 2;

/** How many embers a plume `scale` big has (`PLUME.embers`), at least two. */
export const plumeEmbers = (scale: number): number =>
  Math.max(2, Math.round(scale * PLUME.embers));

/**
 * Where a plume's middle is `age` through a puff's life, from its foot (east, up, south), and how big a puff is
 *  there, half across, before its own share: its puffs rising quickly at first and slowing, drifting further the
 *  higher they are, swelling as they go.
 */
export const plumePath = (
  age: number,
  scale: number,
  lean: readonly [number, number]
): { at: [number, number, number]; size: number } => {
  const up = PLUME.rise * (1 - (1 - age) ** 1.3),
    along = PLUME.drift * age ** 1.5;

  return {
    at: [scale * lean[0] * along, scale * up, scale * lean[1] * along],
    size: scale * (PLUME.born + (PLUME.grown - PLUME.born) * age ** 0.85),
  };
};

// The way across a plume's lean, along the ground: a quarter turn from it, or east where it doesn't lean.
const acrossOf = (lean: readonly [number, number]): [number, number] => {
  const length = Math.hypot(lean[0], lean[1]);

  return length < 1e-9 ? [1, 0] : [-lean[1] / length, lean[0] / length];
};

/**
 * Where a plume's puff is at `phase` (`plumePhase`, 0 where it's still), from its plume's foot, and how big it
 *  is, half across: its own `seed` and `step` through its life (each 0 to 1), rising `rate` times a cycle. As the
 *  smoke's shader has it.
 */
export const puffAt = (
  phase: number,
  { scale, lean }: Plume,
  seed: number,
  step: number,
  rate: number
): { at: [number, number, number]; size: number; age: number } => {
  const now = Math.max(phase, 0),
    age = (((now * rate + step) % 1) + 1) % 1,
    path = plumePath(age, scale, lean),
    [au, av] = acrossOf(lean),
    aside =
      scale *
      age *
      ((seed - 0.5) * 2 * PLUME.scatter +
        PLUME.sway *
          Math.sin(Math.PI * 2 * (PLUME.swaying * now * rate + seed)));

  return {
    at: [path.at[0] + au * aside, path.at[1], path.at[2] + av * aside],
    size: path.size * (1 - PLUME.own + 2 * PLUME.own * seed),
    age,
  };
};

/**
 * Where a plume's ember is at `phase`, from its plume's foot, and how big, half across: its own `seed` and `step`
 *  through its life, rising `PLUME.emberRate` times a cycle up its plume's path, as far as `PLUME.emberReach` of it,
 *  straying no further than a puff there does. As the fire's shader has it.
 */
export const emberAt = (
  phase: number,
  { scale, lean }: Plume,
  seed: number,
  step: number
): { at: [number, number, number]; size: number; age: number } => {
  const now = Math.max(phase, 0),
    age = (((now * PLUME.emberRate + step) % 1) + 1) % 1,
    path = plumePath(age * PLUME.emberReach, scale, lean),
    [au, av] = acrossOf(lean),
    aside =
      scale *
      age *
      PLUME.emberReach *
      (seed - 0.5) *
      2 *
      (PLUME.scatter + PLUME.sway);

  return {
    at: [path.at[0] + au * aside, path.at[1], path.at[2] + av * aside],
    size: scale * PLUME.ember,
    age,
  };
};

/**
 * Where a plume reaches, whatever its phase, as `count` balls up its path, from its foot (east, up, south), each one's
 *  middle and how far it reaches from it: every puff and every ember of it is within one of them, all of it, at every
 *  phase. The first nearest its foot. So what's laid can be kept clear of what's round it.
 */
export const plumeEnvelope = (
  scale: number,
  lean: readonly [number, number],
  count: number
): { at: [number, number, number]; reach: number }[] =>
  Array.from({ length: count }, (_, index) => {
    const low = index / count,
      high = (index + 1) / count,
      middle = plumePath((low + high) / 2, scale, lean).at,
      // Furthest from its middle at either end of its share of a puff's life: the path's near enough straight there,
      //  and a puff's size and how far it strays only grow.
      furthest = Math.max(
        ...[low, high].map((age) => {
          const { at, size } = plumePath(age, scale, lean);

          return (
            Math.hypot(
              at[0] - middle[0],
              at[1] - middle[1],
              at[2] - middle[2]
            ) +
            size * (1 + PLUME.own) +
            scale * age * (PLUME.scatter + PLUME.sway)
          );
        })
      );

    return { at: middle, reach: furthest * 1.02 };
  });

/**
 * How far past their feet any of the puffs whose plumes' `colours` these are reach (four numbers a point, the first its
 *  plume's scale and the next two its lean): what's in sight is told by where they're laid, so a stage reaches that
 *  far further for them.
 */
export const plumeReach = (colours: ArrayLike<number>): number => {
  let most = 0;

  for (let point = 0; point < colours.length; point += 4) {
    const scale = colours[point]!,
      lean = Math.hypot(colours[point + 1]!, colours[point + 2]!);

    most = Math.max(
      most,
      scale *
        (Math.hypot(PLUME.rise, PLUME.drift * lean) +
          PLUME.grown * (1 + PLUME.own) +
          PLUME.scatter +
          PLUME.sway)
    );
  }

  return most;
};

/**
 * A fire's flames (`fireMaterial`): how many rungs each tongue's cut into, up it, so it can bend; how far its top bends
 *  side to side, of its width; and how much taller than it's laid it ever flickers.
 */
export const FLAME = {
  rungs: 5,
  bend: 0.22,
  tallest: 1.08,
  // How solid a flame is where it's drawn into the depth, so smoke behind it is hidden by it (`fireMaterial`).
  core: 0.3,
};

/**
 * How far a fire's tongues reach from its foot, of its width, at most (`FLAME_TONGUES`): each as far out as it's laid,
 *  and half its own width and as far as it bends past that.
 */
export const flameExtent = (): number =>
  Math.max(
    ...FLAME_TONGUES.map(
      ([across, along, wide]) =>
        Math.hypot(across, along) + wide * (0.5 + FLAME.bend)
    )
  );

/**
 * A fire's tongues of flame, overlapping so its core's brightest where they cross: each how far from its foot, across
 *  and along (of its width), and how wide and tall (of the fire's): wider than it, as the flame fills less than half
 *  of its quad.
 */
export const FLAME_TONGUES: readonly (readonly [
  number,
  number,
  number,
  number
])[] = [
  [0, 0, 1.5, 1],
  [-0.18, 0.11, 1.1, 0.73],
  [0.2, -0.09, 1.1, 0.8],
  [0.07, 0.18, 0.96, 0.6],
  [-0.11, -0.15, 0.96, 0.53],
  [0.27, 0.09, 0.83, 0.47],
  [-0.27, -0.04, 0.83, 0.5],
];

/**
 * How far past their feet any of the flames and embers whose `colours` these are reach (as `OverlayMesh#fire` has
 *  them): a flame as tall as it is, an ember as far as its plume's.
 */
export const fireReach = (colours: ArrayLike<number>): number => {
  let most = 0;

  for (let point = 0; point < colours.length; point += 4) {
    most = Math.max(
      most,
      colours[point + 3]! > 0.5
        ? plumeReach([
            colours[point]!,
            colours[point + 1]!,
            colours[point + 2]!,
            0,
          ])
        : Math.hypot(
            colours[point]! * (0.5 + FLAME.bend),
            colours[point + 1]! * FLAME.tallest
          )
    );
  }

  return most;
};

// The size of the noise the smoke billows and the flames lick by, each way.
const NOISE_SIZE = 128;

// A share, 0 to 1, from a whole number: the same each time.
const share = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;

  return x - Math.floor(x);
};

/**
 * The noise the smoke billows and the flames lick by: four of it, one in each of its four numbers, each smooth noise
 *  in octaves, coarse to fine, repeating each way, so it's seamless however far it's slid.
 */
export const plumeNoise = (): DataTexture => {
  const made = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4),
    smooth = (t: number): number => t * t * (3 - 2 * t);

  for (let channel = 0; channel < 4; channel++) {
    const octaves = [4, 8, 16, 32].map((period, octave) => ({
      period,
      weight: 0.5 ** octave,
      lattice: Array.from({ length: period * period }, (_, at) =>
        share(at + 1 + (channel * 4 + octave) * 4096)
      ),
    }));

    for (let y = 0; y < NOISE_SIZE; y++) {
      for (let x = 0; x < NOISE_SIZE; x++) {
        let total = 0,
          weights = 0;

        octaves.forEach(({ period, weight, lattice }) => {
          const px = (x / NOISE_SIZE) * period,
            py = (y / NOISE_SIZE) * period,
            xi = Math.floor(px),
            yi = Math.floor(py),
            xf = smooth(px - xi),
            yf = smooth(py - yi),
            at = (a: number, b: number): number =>
              lattice[(b % period) * period + (a % period)]!,
            a = at(xi, yi),
            b = at(xi + 1, yi),
            c = at(xi, yi + 1),
            d = at(xi + 1, yi + 1);

          total +=
            weight *
            (a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf);
          weights += weight;
        });

        made[(y * NOISE_SIZE + x) * 4 + channel] = Math.round(
          (total / weights) * 255
        );
      }
    }
  }

  const noise = new DataTexture(made, NOISE_SIZE, NOISE_SIZE);

  noise.format = RGBAFormat;
  noise.type = UnsignedByteType;
  noise.wrapS = RepeatWrapping;
  noise.wrapT = RepeatWrapping;
  noise.magFilter = LinearFilter;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  // Numbers, not colours: kept as they are.
  noise.colorSpace = NoColorSpace;
  noise.needsUpdate = true;

  return noise;
};

const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

// What both shaders share: the phase, the noise, the corners of a quad by its points' places, and each quad's own
//  seed and step.
const SHARED_GLSL = `uniform float plumePhase;
uniform sampler2D plumeNoise;
varying vec2 plumeUv;
varying float plumeAge;
varying float plumeSeed;
varying float plumeKind;
// Three octaves of the noise at once, each in a channel of its own.
float plumeFbm(vec2 at) {
  vec4 n = texture2D(plumeNoise, at);
  return n.r * 0.5 + n.g * 0.3 + n.b * 0.2;
}
`;

const CORNERS_GLSL = `const vec2 plumeCorners[6] = vec2[6](
  vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
  vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0)
);
`;

// A quad's own: its corner, and its seed and its step through its life.
const OWN_GLSL = `int plumeQuad = gl_VertexID / 6;
  vec2 plumeCorner = plumeCorners[gl_VertexID - plumeQuad * 6];
  float plumeOwn = float(plumeQuad);
  float ownSeed = fract(sin(plumeOwn * 12.9898 + dot(position.xz, vec2(4.1414, 7.3))) * 43758.5453);
  float ownStep = fract(plumeOwn * 0.6180339887);
  float plumeNow = max(plumePhase, 0.0);
  vec2 plumeAcross = length(color.gb) < 1e-6 ? vec2(1.0, 0.0) : normalize(vec2(-color.b, color.g));
`;

// The path a puff takes, as `plumePath` and `puffAt` have it.
const PATH_GLSL = `vec3 plumePathAt(float age, float scale, vec2 lean) {
  float up = ${glslNumber(PLUME.rise)} * (1.0 - pow(1.0 - age, 1.3));
  float along = ${glslNumber(PLUME.drift)} * pow(age, 1.5);
  return scale * vec3(lean.x * along, up, lean.y * along);
}
float plumeSizeAt(float age, float scale) {
  return scale * (${glslNumber(PLUME.born)} + ${glslNumber(
  PLUME.grown - PLUME.born
)} * pow(age, 0.85));
}
`;

/** A puff's own numbers, in its smoke's material (`smokeMaterial`). */
export type PuffUniforms = {
  puffThrough: { value: number };
  puffSize: { value: number };
  puffFlash: { value: number };
};

/**
 * The smoke's material, for a stage to share between its chunks, clip at the poles and let go of, its puffs moving by
 *  the wind's `plumePhase` and billowing by `noise` (`plumeNoise`): see-through, after what's solid and the cloud,
 *  lit by nothing, its lumps shaded as if from above, darker as it's born and paler as it rises and thins; or white,
 *  where it's steam.
 */
export const smokeMaterial = (
  wind: WindUniforms,
  noise: DataTexture,
  // Where it's a puff's, burst once, rather than a plume's going round (`billows.ts`): how far through it is, how big,
  //  and how alight.
  puff?: PuffUniforms
): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: true,
  });

  holds(material, noise);

  material.onBeforeCompile = (shader) => {
    shader.uniforms['plumePhase'] = wind.plumePhase;
    shader.uniforms['plumeNoise'] = { value: noise };
    Object.assign(shader.uniforms, puff);
    shader.vertexShader = `${
      puff === undefined
        ? ''
        : 'uniform float puffThrough;\nuniform float puffSize;\n'
    }${SHARED_GLSL}${CORNERS_GLSL}${PATH_GLSL}${replaced(
      shader.vertexShader,
      '#include <project_vertex>',
      `${OWN_GLSL}
  float rate = abs(color.a);
  float age = ${
    puff === undefined
      ? 'fract(plumeNow * rate + ownStep)'
      : // As old as its puff is through its time, each particle a little ahead or behind.
        'clamp(0.1 + puffThrough * (0.6 + 0.45 * ownStep) + 0.15 * ownSeed, 0.0, 0.99)'
  };
  float scale = color.r${puff === undefined ? '' : ' * puffSize'};
  float aside = scale * age * ((ownSeed - 0.5) * ${glslNumber(
    2 * PLUME.scatter
  )} + ${glslNumber(PLUME.sway)} * sin(6.2831853 * (${glslNumber(
        PLUME.swaying
      )} * plumeNow * rate + ownSeed)));
${
  // Where its particles burst from, as close together as the puff is small.
  puff === undefined ? '' : '  transformed *= puffSize;\n'
}  transformed += plumePathAt(age, scale, color.gb) + vec3(plumeAcross.x, 0.0, plumeAcross.y) * aside;
  float size = plumeSizeAt(age, scale) * ${glslNumber(
    1 - PLUME.own
  )} + plumeSizeAt(age, scale) * ${glslNumber(2 * PLUME.own)} * ownSeed;
  float spin = ownSeed * 6.2831853 + age * (ownSeed - 0.5) * 2.0;
  vec2 turned = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * plumeCorner;
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  mvPosition.xy += turned * size;
  gl_Position = projectionMatrix * mvPosition;
  plumeUv = plumeCorner * 0.5 + 0.5;
  plumeAge = age;
  plumeSeed = ownSeed;
  // Steam's rate is less than 0.
  plumeKind = color.a < 0.0 ? 1.0 : 0.0;`
    )}`;
    shader.fragmentShader = `${
      puff === undefined
        ? ''
        : 'uniform float puffFlash;\nuniform float puffThrough;\n'
    }${SHARED_GLSL}
float plumeBillow(vec2 at) {
  vec4 n = texture2D(plumeNoise, at);
  return n.r * 0.55 + n.g * 0.3 + n.b * 0.15;
}
${replaced(
  shader.fragmentShader,
  '#include <color_fragment>',
  `vec2 fromMiddle = plumeUv - 0.5;
  float out_ = length(fromMiddle) * 2.0;
  // Nothing of it past its round: its quad's corners, turned as it spins, drawn no further.
  if (out_ > 1.0) discard;
  vec2 billowAt = plumeUv * 0.45 + vec2(plumeSeed * 3.7, plumeSeed * 1.3 - plumeAge * 0.25);
  float lump = plumeBillow(billowAt);
  // Thicker where its lumps are, its edge broken by them, and nothing past its quad's round.
  float thick = (1.0 - smoothstep(0.2, 1.0, out_ + (0.55 - lump) * 1.4)) * (1.0 - smoothstep(0.85, 1.0, out_));
  // Lit from above, by the slope of its lumps.
  float slopeU = plumeBillow(billowAt + vec2(0.012, 0.0)) - lump;
  float slopeV = plumeBillow(billowAt + vec2(0.0, 0.012)) - lump;
  vec3 facing = normalize(vec3(-slopeU * 30.0 + fromMiddle.x * 1.2, -slopeV * 30.0 + fromMiddle.y * 1.2, 0.6));
  float lit = clamp(dot(facing, normalize(vec3(-0.45, 0.8, 0.4))), 0.0, 1.0);
  float fade = smoothstep(0.0, 0.1, plumeAge) * (1.0 - smoothstep(0.4, 1.0, plumeAge));
  vec3 shade = mix(vec3(0.1, 0.095, 0.09), vec3(0.36, 0.36, 0.37), smoothstep(0.0, 0.8, plumeAge));
  vec3 light = mix(vec3(0.33, 0.31, 0.29), vec3(0.8, 0.8, 0.79), smoothstep(0.0, 0.8, plumeAge));
  vec3 smokeColour = mix(mix(shade, light, lit), vec3(1.0, 0.45, 0.12), (1.0 - smoothstep(0.0, 0.1, plumeAge)) * 0.6);
  float alight = ${
    puff === undefined
      ? '0.0'
      : // A muzzle's or a shell's flash: the young smoke alight.
        'puffFlash * (1.0 - smoothstep(0.1, 0.45, plumeAge))'
  };
  smokeColour = mix(smokeColour, vec3(1.0, 0.72, 0.25), alight);
  float alpha = thick * max(fade, alight) * mix(0.95, 0.5, plumeAge);${
    // A puff's thinned away to nothing by its end, however young its youngest particles are then.
    puff === undefined
      ? ''
      : '\n  alpha *= 1.0 - smoothstep(0.7, 1.0, puffThrough);'
  }
  // Steam: white from its foot, shaded a little under its lumps, with no glow, seen from nearer its foot, thinning
  //  away sooner.
  if (plumeKind > 0.5) {
    smokeColour = mix(vec3(0.72, 0.75, 0.78), vec3(0.97, 0.98, 0.99), lit);
    alpha = thick * smoothstep(0.0, 0.03, plumeAge) * (1.0 - smoothstep(${glslNumber(
      PLUME.steamThins[0]
    )}, ${glslNumber(
    PLUME.steamThins[1]
  )}, plumeAge)) * mix(0.9, 0.55, plumeAge);
  }
  diffuseColor = vec4(pow(smokeColour, vec3(2.2)), alpha);`
)}`;
  };
  material.customProgramCacheKey = () =>
    puff === undefined ? 'plume-smoke' : 'plume-puff';

  return material;
};

/**
 * The fire's material, for a stage to share between its chunks, clip at the poles and let go of: its flames licking
 *  and its embers rising by the wind's `plumePhase` and by `noise` (`plumeNoise`), lit by nothing, glowing the same
 *  whatever the light, added to what's behind them where they're thin and covering it where they're thick.
 */
export const fireMaterial = (
  wind: WindUniforms,
  noise: DataTexture,
  // Drawing only the depth of its flames' solid cores (`FLAME.core`), and none of its embers: drawn after the flames'
  //  colour and before the cloud, so the cloud and smoke behind a fire are hidden by it, as smoke in front of it still
  //  veils it. Still among the see-through (`transparent`), or it would be drawn with the solids, before the sea and
  //  the flames, and hide them.
  depthOnly = false
): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: depthOnly,
    colorWrite: !depthOnly,
    fog: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });

  holds(material, noise);

  material.onBeforeCompile = (shader) => {
    shader.uniforms['plumePhase'] = wind.plumePhase;
    shader.uniforms['plumeNoise'] = { value: noise };
    shader.vertexShader = `${SHARED_GLSL}${CORNERS_GLSL}${PATH_GLSL}${replaced(
      shader.vertexShader,
      '#include <project_vertex>',
      `${OWN_GLSL}
  vec4 mvPosition;
  if (color.a > 0.5) {
    // An ember, rising up its plume's path, straying no further than a puff there does.
    float scale = color.r;
    float age = fract(plumeNow * ${glslNumber(PLUME.emberRate)} + ownStep);
    float aside = scale * age * ${glslNumber(
      PLUME.emberReach
    )} * (ownSeed - 0.5) * ${glslNumber(2 * (PLUME.scatter + PLUME.sway))};
    transformed += plumePathAt(age * ${glslNumber(
      PLUME.emberReach
    )}, scale, color.gb) + vec3(plumeAcross.x, 0.0, plumeAcross.y) * aside;
    mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    mvPosition.xy += plumeCorner * scale * ${glslNumber(PLUME.ember)};
    plumeAge = age;
    plumeKind = 1.0;
    plumeUv = plumeCorner * 0.5 + 0.5;
    plumeSeed = ownSeed;
  } else {
    // A tongue of flame's rung, standing upright, turned about the upright to face the camera: its top bending side
    //  to side, more the higher, and its height breathing, each by a few waves out of step, each a whole number of
    //  times round a cycle. Its seed its foot's, the same up all its rungs.
    vec3 right = vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]);
    right = length(right) < 1e-6 ? vec3(1.0, 0.0, 0.0) : normalize(right);
    float seed = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float s = seed * 17.0;
    float t = plumePhase * ${glslNumber(Math.PI * 2)};
    float up = color.b + (plumeCorner.y * 0.5 + 0.5) / ${glslNumber(
      FLAME.rungs
    )};
    float bend = (sin(t * 10.0 + s + up * 4.0) * 0.6 + sin(t * 15.0 + s * 1.7 + up * 7.0) * 0.4) * ${glslNumber(
      FLAME.bend
    )} * pow(up, 1.6);
    float tall = color.g * (0.85 + 0.15 * sin(t * 13.0 + s * 2.3) + 0.08 * sin(t * 25.0 + s));
    transformed += right * (plumeCorner.x * 0.5 + bend) * color.r + vec3(0.0, up * tall, 0.0);
    mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    plumeAge = 0.0;
    plumeKind = 0.0;
    plumeUv = vec2(plumeCorner.x * 0.5 + 0.5, up);
    plumeSeed = seed;
  }
  gl_Position = projectionMatrix * mvPosition;`
    )}`;
    shader.fragmentShader = `${SHARED_GLSL}${replaced(
      replaced(
        shader.fragmentShader,
        '#include <color_fragment>',
        `vec3 fireColour;
  float fireAlpha;
  if (plumeKind > 0.5) {
    float out_ = length(plumeUv - 0.5) * 2.0;
    fireAlpha = (1.0 - smoothstep(0.2, 1.0, out_)) * (1.0 - plumeAge) * smoothstep(0.0, 0.05, plumeAge);
    fireColour = vec3(1.0, 0.55, 0.15) * 1.5;
  } else {
    vec2 p = vec2(plumeUv.x - 0.5, plumeUv.y);
    // Noise rising through it, the coarse warping where the finer's read: tongues that lick up and break off into
    //  wisps at the top. Each rises a whole number of times round a cycle.
    float warp = plumeFbm(vec2(p.x * 0.5 + plumeSeed, p.y * 0.35 - plumePhase * 8.0));
    float n = plumeFbm(vec2(p.x * 1.1 + plumeSeed * 3.0 + (warp - 0.5) * 0.5, p.y * 0.8 - plumePhase * 13.0));
    float fine = texture2D(plumeNoise, vec2(p.x * 2.3 + plumeSeed, p.y * 1.7 - plumePhase * 25.0)).a;
    // Its body, narrowing as it rises.
    float wide = 0.47 * (1.0 - pow(p.y, 0.7) * 0.8);
    float across = abs(p.x + (warp - 0.5) * 0.25 * p.y) / max(wide, 0.001);
    float body = (1.0 - across * across) - p.y * 0.9 + (n - 0.5) * 1.7 * (0.2 + p.y) + (fine - 0.5) * 0.5 * p.y;
    float heat = clamp(body * 1.1 - 0.05 + (1.0 - p.y) * 0.3 * max(0.0, 1.0 - across), 0.0, 1.0);
    // Faded in at its foot, and out at its top, so no rung ends with a flat edge however the noise has it.
    float solid = smoothstep(0.0, 0.22, body) * smoothstep(0.0, 0.14, p.y) * (1.0 - smoothstep(0.8, 1.0, p.y));
    // Blackbody, roughly: deep red, orange, yellow and white as it's hotter; its edges an orange fading out.
    float hot = 0.25 + 0.75 * heat;
    fireColour = mix(vec3(0.35, 0.02, 0.0), vec3(0.95, 0.25, 0.02), smoothstep(0.0, 0.35, hot));
    fireColour = mix(fireColour, vec3(1.0, 0.65, 0.12), smoothstep(0.3, 0.65, hot));
    fireColour = mix(fireColour, vec3(1.0, 0.95, 0.75), smoothstep(0.65, 1.0, hot));
    fireColour *= (0.45 + 0.55 * heat) * 0.95;
    fireAlpha = solid * 0.65;
    // Weighed by how solid it is, before it's taken to linear light, so it comes out as near as can be weighed by it
    //  in what's shown, as it's blended there.
    fireColour *= solid;
  }
  // Its colour weighed by how solid it is (a flame's its own already). In linear light, so once shown its edge is a
  //  little brighter than its weight: a soft glow round it, as round a flame.
  diffuseColor = vec4(pow(fireColour, vec3(2.2)) * (plumeKind > 0.5 ? fireAlpha : 1.0), fireAlpha);${
    depthOnly
      ? `
  if (plumeKind > 0.5 || fireAlpha < ${glslNumber(FLAME.core)}) discard;`
      : ''
  }`
      ),
      '#include <fog_fragment>',
      `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  // Into the haze as far off as the land, but only as much as it covers.
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor);
#endif`
    )}`;
  };
  material.customProgramCacheKey = () =>
    depthOnly ? 'plume-fire-depth' : 'plume-fire';

  return material;
};
