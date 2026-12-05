// What swims in the sea on the 3D map (#1510): a set's models of fish and whales. Laid at the sea's surface, most of
//  each is under it, and the sea's drawn over what's under it at nearly all its colour, so they were all but hidden.
//  So they're drawn after the sea (`AFLOAT_ORDER` in `water.ts`), and what's of each under the surface as though seen
//  through the water: fading the deeper it is, to `AFLOAT.seen` of it, and tinted towards the water's colour. Pure:
//  the stage clones each such model's materials with `afloatMaterial`, and the tests read the same numbers.

import {
  Color,
  DataTexture,
  DoubleSide,
  MeshStandardMaterial,
  Vector2,
} from 'three';
import { glslNumber, smooth } from './terrain/cover';
import { Ground, LAKE } from './water';

/**
 * Where the water's a lake's rather than the sea's, so what swims there is tinted towards the lake's colour instead
 *  (#1532), as the lake's surface is drawn (`water.ts`): `shallow` at its shore, `deep` from `LAKE.deep` down. How much
 *  of each point's water is a lake's is in the alpha of `texture` (`Water#texture`), and the land's height in its red,
 *  the land's points laid on `ground`, as the river's water reads it (`riverMaterial.ts`).
 */
export type AfloatLakes = {
  texture: DataTexture;
  ground: Ground;
  shallow: Color;
  deep: Color;
};

/**
 * How what's under the sea's surface is seen through it, in world units: fading over `fade` under it to `seen` of it,
 *  and tinted towards the water's colour as much as `tint` there.
 */
export const AFLOAT = {
  fade: 0.08,
  seen: 0.4,
  tint: 0.55,
} as const;

/**
 * Whether a set's model drawing `specials` swims in the sea: fish or whales, by the special's name or `Terrain:name`;
 *  all it draws, so a model that draws beasts on the land too isn't drawn as though seen through water there.
 */
export const afloatSpecials = (specials: readonly string[]): boolean =>
  specials.length > 0 &&
  specials.every((name) => /(^|:)(Fish|Whales)$/.test(name));

/** How much of what's at height `y` (under the sea's surface where it's under 0) is seen, from `AFLOAT.seen` to 1. */
export const afloatSeen = (y: number): number =>
  1 - (1 - AFLOAT.seen) * smooth(0, AFLOAT.fade, -y);

/**
 * How much of each pass of a model's drawn at height `y`, so what's seen of it there is `afloatSeen`: a double-sided
 *  model's drawn in two (its back faces, then its front, as three.js draws what's see-through and double-sided), each
 *  over the last, so each keeps less, as much as leaves the sea behind both as one pass would, at every depth; a
 *  one-sided model's drawn once.
 */
export const afloatPassSeen = (y: number, doubleSided: boolean): number =>
  doubleSided ? 1 - Math.sqrt(1 - afloatSeen(y)) : afloatSeen(y);

/** How much it's tinted towards the water's colour there, from 0 to `AFLOAT.tint`. */
export const afloatTint = (y: number): number =>
  AFLOAT.tint * smooth(0, AFLOAT.fade, -y);

/**
 * A copy of `material` for a model that swims (`afloatSpecials`): drawn with what's see-through, so it can be drawn
 *  after the sea, and what's of it under the surface faded and tinted towards `water`, or a lake's colour as much as
 *  the water there is a lake's (`lakes`, where given), (`afloatSeen`, `afloatTint`), by
 *  where each point of it is, each copy of it where it's laid, and as a rigged copy's posed. A double-sided model's
 *  drawn in two passes, its back faces and then its front, each by `afloatPassSeen`, so a closed hull's as seen as a
 *  one-sided model: in one, with its depth written, which faces it blended would go by the order its triangles came
 *  in. Which it is is read as it's copied: three.js turns the copy's side as it draws each pass. So the two have
 *  programs of their own, as their shaders differ.
 */
export const afloatMaterial = (
  material: MeshStandardMaterial,
  water: Color,
  lakes?: AfloatLakes
): MeshStandardMaterial => {
  const afloat = material.clone(),
    key = material.customProgramCacheKey(),
    doubleSided = material.side === DoubleSide;

  afloat.transparent = true;
  afloat.depthWrite = true;
  afloat.clippingPlanes = material.clippingPlanes;
  afloat.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.uniforms['afloatWater'] = { value: water.clone() };

    if (lakes !== undefined) {
      shader.uniforms['afloatLake'] = { value: lakes.shallow.clone() };
      shader.uniforms['afloatLakeDeep'] = { value: lakes.deep.clone() };
      shader.uniforms['afloatLakes'] = { value: lakes.texture };
      shader.uniforms['afloatCell'] = {
        value: new Vector2(lakes.ground.spacingU, lakes.ground.spacingV),
      };
      shader.uniforms['afloatSize'] = {
        value: new Vector2(lakes.ground.columns, lakes.ground.rows),
      };
    }

    shader.vertexShader = `varying float vAfloatY;
varying vec2 vAfloatXZ;
${shader.vertexShader.replace(
  '#include <project_vertex>',
  `// Where it is, as it's posed (after skinning), each copy where it's laid.
  vec4 afloatAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    afloatAt = instanceMatrix * afloatAt;
  #endif
  vec4 afloatWorld = modelMatrix * afloatAt;
  vAfloatY = afloatWorld.y;
  vAfloatXZ = afloatWorld.xz;
  #include <project_vertex>`
)}`;
    shader.fragmentShader = `uniform vec3 afloatWater;
${
  lakes === undefined
    ? ''
    : `uniform vec3 afloatLake;
uniform vec3 afloatLakeDeep;
uniform sampler2D afloatLakes;
uniform vec2 afloatCell;
uniform vec2 afloatSize;
`
}varying float vAfloatY;
varying vec2 vAfloatXZ;
${shader.fragmentShader
  .replace(
    '#include <color_fragment>',
    `#include <color_fragment>
  // Under the sea's surface, seen through the water (\`afloatSeen\`, \`afloatTint\`).
  float afloatUnder = smoothstep(0.0, ${glslNumber(AFLOAT.fade)}, -vAfloatY);
  ${
    lakes === undefined
      ? 'vec3 afloatInto = afloatWater;'
      : `// Or a lake's, as much as the water's a lake's: its shallows' at its shore, its depths' further out (\`water.ts\`).
  vec4 afloatHere = texture2D(afloatLakes, (vAfloatXZ / afloatCell + 0.5) / afloatSize);
  vec3 afloatInto = mix(afloatWater, mix(afloatLake, afloatLakeDeep, smoothstep(0.0, ${glslNumber(
    LAKE.deep
  )}, -afloatHere.r)), afloatHere.a);`
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, afloatInto, ${glslNumber(
    AFLOAT.tint
  )} * afloatUnder);`
  )
  .replace(
    '#include <alphatest_fragment>',
    `#include <alphatest_fragment>
  // Faded once a cut-out's cut by its own alpha, not before (\`afloatPassSeen\`).
  diffuseColor.a *= ${
    doubleSided
      ? `1.0 - sqrt(${glslNumber(1 - AFLOAT.seen)} * afloatUnder)`
      : `1.0 - ${glslNumber(1 - AFLOAT.seen)} * afloatUnder`
  };`
  )}`;
  };
  afloat.customProgramCacheKey = () =>
    `${key}-afloat${doubleSided ? '-both' : ''}${
      lakes === undefined ? '' : '-lakes'
    }`;

  return afloat;
};
