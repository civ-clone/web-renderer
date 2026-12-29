// The wind plants lean and sway in (#1512, docs/3d-renderer.md §5.1): one wind over the whole world, blowing the
//  same way everywhere, in gusts that roll across the land with it. A plant leans more the higher up it is, none at
//  its foot, a small plant further for its height than a tree; and how far it leans rises and falls with the gusts
//  passing, each plant a little out of step with its neighbours. Drawn in the shaders of what draws plants: the
//  overlay's, for the built-in set's plants laid in it (`OverlayMesh#sway`), and a set's plants' models' (`stage.ts`).
//  Where less motion's asked for, they still lean, but stay as they are.

import { glowPhase } from './glow';

/** The wind (`windLean` in `WIND_GLSL`). */
export const WIND = {
  // The way it blows, round from east towards south, in radians: from the west-south-west, a little towards the
  //  south, so it's seen to lean at the classic view, looking north.
  towards: 0.35,
  // How far a plant's top leans, of its height, at the most: a small plant's, 0.05 tall or less, and a tree's, 0.3
  //  or taller, and between them, between.
  small: { tall: 0.05, lean: 0.25 },
  large: { tall: 0.3, lean: 0.08 },
  // How far it leans between gusts, of its most.
  lull: 0.4,
  // How long a gust takes to pass, in seconds, and about how far apart they are, in the world's units.
  cycle: 3.2,
  apart: 2.5,
  // How far out of step a plant is with its neighbours, at the most, of a gust's cycle.
  ownStep: 0.3,
} as const;

/** The plants that don't sway in it, as they're too stiff to: rocks, and cactuses. */
export const STILL_PLANTS: readonly string[] = ['rock', 'cactus'];

/**
 * Whether a plant's too stiff to sway (`STILL_PLANTS`), by its kind, or as a set names it, on a terrain of its own
 *  (`Desert:cactus`) or not.
 */
export const isStill = (plant: string): boolean =>
  STILL_PLANTS.includes(plant.slice(plant.lastIndexOf(':') + 1));

/**
 * The uniforms that move the plants (`blow`): how far through a gust's cycle, and the gusts' waves across the land; and
 *  how far through its cycle the glow round a ruin is (`glow.ts`), and the smoke and fire's (`plume.ts`), as
 *  they're still where the plants are.
 */
export type WindUniforms = {
  windPhase: { value: number };
  windWave: { value: [number, number] };
  glowPhase: { value: number };
  plumePhase: { value: number };
};

/**
 * The wind's uniforms for a world repeating every `period`: its gusts' waves across the land, as many to its period
 *  each way as are about `WIND.apart` apart (a whole number of them, so they're the same at every copy of the world;
 *  just `WIND.apart` apart the way a world doesn't repeat).
 */
export const windUniforms = (period: {
  u: number | null;
  v: number | null;
}): WindUniforms => {
  const across = Math.cos(WIND.towards),
    down = Math.sin(WIND.towards),
    // A whole number of waves along each way a world repeats, about as many as there'd be along the wind.
    waves = (span: number, share: number) =>
      (Math.round((span * Math.abs(share)) / WIND.apart) *
        Math.PI *
        2 *
        Math.sign(share)) /
      span;

  return {
    windPhase: { value: 0 },
    glowPhase: { value: -1 },
    plumePhase: { value: 0 },
    windWave: {
      value: [
        period.u === null
          ? (Math.PI * 2 * across) / WIND.apart
          : waves(period.u, across),
        period.v === null
          ? (Math.PI * 2 * down) / WIND.apart
          : waves(period.v, down),
      ],
    },
  };
};

/**
 * The phase smoke and fire are at (`plume.ts`), `seconds` in by the clock; or, where it's not `moving`, at the start of
 *  their cycle, still, a whole plume as at any other phase.
 */
export const plumePhase = (seconds: number, moving: boolean): number =>
  moving ? (seconds / PLUME_CYCLE) % 1 : 0;

/** How long before smoke and fire are all as they began, in seconds (`PLUME.cycle`). */
export const PLUME_CYCLE = 12;

/**
 * The plants moved to how the wind's blown by `seconds`, by the clock; or, where it's not `moving` (less motion asked
 *  for), as they stand at its start, still. The glow round a ruin with them (`glowPhase`), steady where they're still,
 *  and the smoke and fire (`plumePhase`), at the start of their cycle. Not `windy`, the plants alone are still: the
 *  glow, the smoke and the fire go on.
 */
export const blow = (
  uniforms: WindUniforms,
  seconds: number,
  moving: boolean,
  windy = true
): void => {
  // The way through a cycle, worked out here, where the clock's a double, so it's as smooth however long it's run.
  uniforms.windPhase.value = moving && windy ? (seconds / WIND.cycle) % 1 : 0;
  uniforms.glowPhase.value = glowPhase(seconds, moving);
  uniforms.plumePhase.value = plumePhase(seconds, moving);
};

const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

/**
 * The wind in a vertex shader: its uniforms, and `windLean(world, own, above, tall)`, how far a point of a plant
 *  `tall` tall leans along the ground (east, south), `above` its foot, its foot at `world` on the world's ground
 *  (where the gusts are), and `own` a place of its own that's the same however the world's drawn (for its step).
 */
export const WIND_GLSL = `uniform float windPhase;
uniform vec2 windWave;
vec2 windLean(vec2 world, vec2 own, float above, float tall) {
  if (tall <= 0.0 || above <= 0.0) {
    return vec2(0.0);
  }

  float windUp = min(above / tall, 1.5);
  float windMost = tall * mix(${glslNumber(WIND.small.lean)}, ${glslNumber(
  WIND.large.lean
)}, smoothstep(${glslNumber(WIND.small.tall)}, ${glslNumber(
  WIND.large.tall
)}, tall));
  float windStep = fract(sin(dot(own, vec2(12.9898, 78.233))) * 43758.5453) * ${glslNumber(
    WIND.ownStep
  )};
  float windGust = 0.5 + 0.5 * sin(6.2831853 * (windPhase + windStep) - dot(world, windWave));
  float windShare = ${glslNumber(WIND.lull)} + ${glslNumber(
  1 - WIND.lull
)} * windGust;

  return vec2(${glslNumber(Math.cos(WIND.towards))}, ${glslNumber(
  Math.sin(WIND.towards)
)}) * windMost * windUp * windUp * windShare;
}
`;

/**
 * `shader` with `chunk` (one of three.js's, once in it) replaced `by`: the shader can't be patched where three.js has
 *  changed its chunks, so it says so rather than drawing plants that don't sway.
 */
export const replaced = (shader: string, chunk: string, by: string): string => {
  if (!shader.includes(chunk)) {
    throw new Error(`The shader has no ${chunk} to patch for the wind.`);
  }

  return shader.replace(chunk, by);
};

/**
 * A set's plants' vertex `shader` (three.js's, drawing copies of a model) leaning each copy in `wind`: each point by
 *  how far above the copy's foot it is (its origin, where it stands, as its matrix places it), its plant as tall as the
 *  copy's drawn, `tall` (the model's height, in its own units) times how far up it's stretched. Only where it's drawn,
 *  not where it's lit from (`worldpos_vertex`), so it finds the shadow it casts standing still.
 */
export const leanInstances = (
  shader: {
    uniforms: Record<string, { value: unknown }>;
    vertexShader: string;
  },
  wind: WindUniforms,
  tall: number
): void => {
  shader.uniforms['windPhase'] = wind.windPhase;
  shader.uniforms['windWave'] = wind.windWave;
  shader.uniforms['plantTall'] = { value: tall };
  shader.vertexShader = `${WIND_GLSL}uniform float plantTall;
${replaced(
  shader.vertexShader,
  '#include <project_vertex>',
  `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  {
    // Its foot, where the copy stands in its chunk, and on the world's ground; and how tall the copy's drawn.
    vec3 plantFoot = instanceMatrix[3].xyz;
    mvPosition.xz += windLean(
      (modelMatrix * vec4(plantFoot, 1.0)).xz,
      plantFoot.xz,
      mvPosition.y - plantFoot.y,
      length(instanceMatrix[1].xyz) * plantTall
    );
  }
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`
)}`;
};
