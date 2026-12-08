// The flames of a city in civil disorder on the 3D map (docs/3d-renderer.md §7.4, #1546): tongues of flame laid in
//  the overlay as the haze is (`OverlayMesh#fire`, `overlay/disorder.ts`), drawn solid in their own colours and lit by
//  nothing, so a fire glows the same in a taller building's shadow, on its side away from the sun and at dusk. Drawn
//  with what's solid, writing its depth, so smoke and what stands over units are drawn against it as against a roof.
//  Each tongue's tip flickers, a little way side to side and up and down, its foot where it is; where less motion's
//  asked for, or the camera's drawn back past where plants sway, it's as it's laid. By the phase the wind's uniforms
//  carry (`wind.ts`'s `blow`).

import { MeshBasicMaterial } from 'three';
import type { WindUniforms } from './wind';
import { replaced } from './wind';

/** The flicker (`flickerAt`, and `fireMaterial`'s shader). */
export const FLICKER = {
  // How long before it's all as it began, in seconds: each tip moves a whole number of times in it, so it never jumps.
  cycle: 2.4,
  // How many times a tip goes side to side, each way along the ground, and up and down, in a cycle.
  across: 3,
  along: 5,
  up: 7,
  // How far, of its tongue's height: side to side each way, and up and down.
  sway: 0.1,
  leap: 0.14,
} as const;

/** The phase the flicker's at, `seconds` in by the clock; or, where it's not `moving`, still (-1). */
export const flickerPhase = (seconds: number, moving: boolean): number =>
  moving ? (seconds / FLICKER.cycle) % 1 : -1;

// A tip's own step, from 0 to 1, by where it's laid (as the shader has it: `fract(sin(dot(...)) * ...)`).
const ownStep = (x: number, z: number): number => {
  const hashed = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;

  return hashed - Math.floor(hashed);
};

/**
 * How far a tongue's tip, laid at (`x`, `z`) and `height` over its foot, is from where it's laid at `phase`
 *  (`flickerPhase`), east, up and south: none where it's still, or at a point that's no tip (`height` of 0).
 */
export const flickerAt = (
  phase: number,
  x: number,
  z: number,
  height: number
): [number, number, number] => {
  if (phase < 0 || height <= 0) {
    return [0, 0, 0];
  }

  const own = ownStep(x, z),
    turn = (times: number, step: number): number =>
      Math.sin(Math.PI * 2 * (times * phase + step));

  return [
    height * FLICKER.sway * turn(FLICKER.across, own),
    height * FLICKER.leap * turn(FLICKER.up, own * 3),
    height * FLICKER.sway * turn(FLICKER.along, own * 2),
  ];
};

/**
 * How far past where they're laid any of the flames whose `colours` these are can flicker (four numbers a point, the
 *  fourth how high over its tongue's foot it is): as far as the tallest's tip goes, every way at once. What's in sight
 *  is told by where they're laid, so a stage reaches that far further for them.
 */
export const flickerReach = (colours: ArrayLike<number>): number => {
  let tallest = 0;

  for (let point = 3; point < colours.length; point += 4) {
    tallest = Math.max(tallest, colours[point]!);
  }

  return tallest * Math.hypot(FLICKER.sway, FLICKER.leap, FLICKER.sway);
};

const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

/**
 * The flames' material, for a stage to share between its chunks, clip at the poles and let go of: each point's own
 *  colour, in the haze in the distance as the land is. A point's colour's fourth number is how high over its tongue's
 *  foot it is, in the world's units, none at the foot: a tip flickers by it (`flickerAt`, by the wind's
 *  `flickerPhase`). So it's no measure of how solid a point is: drawn see-through, or tested by it, the feet would go.
 */
export const fireMaterial = (wind: WindUniforms): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({ vertexColors: true, fog: true });

  material.onBeforeCompile = (shader) => {
    shader.uniforms['flickerPhase'] = wind.flickerPhase;
    shader.vertexShader = `uniform float flickerPhase;
${replaced(
  shader.vertexShader,
  '#include <begin_vertex>',
  `#include <begin_vertex>
  if (flickerPhase >= 0.0 && color.a > 0.0) {
    float flickerOwn = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);

    transformed += color.a * vec3(
      ${glslNumber(FLICKER.sway)} * sin(6.2831853 * (${glslNumber(
    FLICKER.across
  )} * flickerPhase + flickerOwn)),
      ${glslNumber(FLICKER.leap)} * sin(6.2831853 * (${glslNumber(
    FLICKER.up
  )} * flickerPhase + flickerOwn * 3.0)),
      ${glslNumber(FLICKER.sway)} * sin(6.2831853 * (${glslNumber(
    FLICKER.along
  )} * flickerPhase + flickerOwn * 2.0))
    );
  }`
)}`;
  };
  material.customProgramCacheKey = () => 'disorder-fire';

  return material;
};

export default fireMaterial;
