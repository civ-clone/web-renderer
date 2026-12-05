// A glow round what's yet to be found (#1513, docs/3d-renderer.md §5.2): a soft pool of warm light on the land round
//  a ruin, where a goody hut is till it's entered, so the eye's caught by it at play's zoom among the trees, rocks and
//  specials round it. It slowly brightens and fades; where less motion's asked for, or the camera's drawn back past
//  where plants sway, it shines steadily. Laid in the overlay as haze is (`OverlayMesh#glow`), and drawn adding its
//  light to what's under it (`glowMaterial`), by the phase the wind's uniforms carry (`wind.ts`'s `blow`).

import { AdditiveBlending, DoubleSide, MeshBasicMaterial } from 'three';
import type { WindUniforms } from './wind';

/** The glow (`glowNow` in `glowMaterial`'s shader). */
export const GLOW = {
  // How long it takes to brighten and fade again, in seconds.
  cycle: 3.6,
  // How much of its light it adds at its faintest and at its brightest; and steady, where it's still.
  low: 0.18,
  high: 0.5,
  still: 0.35,
} as const;

/** The phase the glow's at, `seconds` in by the clock; or, where it's not `moving`, still (-1). */
export const glowPhase = (seconds: number, moving: boolean): number =>
  moving ? (seconds / GLOW.cycle) % 1 : -1;

/** How much of its light the glow adds at `phase` (`glowPhase`): smoothly between its faintest and its brightest. */
export const glowAt = (phase: number): number =>
  phase < 0
    ? GLOW.still
    : GLOW.low +
      ((GLOW.high - GLOW.low) * (1 - Math.cos(phase * Math.PI * 2))) / 2;

const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

/**
 * The glow's material, for a stage to share between its chunks and clip at the poles: each point's colour, added to
 *  what's drawn under it as much as the point's solid, and as the glow is now (`glowAt`, by the wind's `glowPhase`),
 *  writing no depth, so it lights the land and what's on it rather than hiding it; fading into the haze in the
 *  distance with the land rather than turning the haze's colour, which added would brighten it.
 */
export const glowMaterial = (wind: WindUniforms): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: true,
    // Seen from below, as on a slope facing away steeper than the camera looks down, as smog is.
    side: DoubleSide,
    forceSinglePass: true,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms['glowPhase'] = wind.glowPhase;
    shader.fragmentShader = `uniform float glowPhase;
${shader.fragmentShader
  .replace(
    '#include <color_fragment>',
    `#include <color_fragment>
  diffuseColor.a *= glowPhase < 0.0
    ? ${glslNumber(GLOW.still)}
    : mix(${glslNumber(GLOW.low)}, ${glslNumber(
      GLOW.high
    )}, 0.5 - 0.5 * cos(glowPhase * 6.2831853));`
  )
  .replace(
    '#include <fog_fragment>',
    `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float glowFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float glowFog = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.a *= 1.0 - glowFog;
#endif`
  )}`;
  };
  material.customProgramCacheKey = () => 'ruin-glow';

  return material;
};
