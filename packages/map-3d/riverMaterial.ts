// Rivers' water on the 3D map (docs/3d-renderer.md §5.3, plan 3.3): the material its strips (`terrain/ribbons.ts`) are
//  drawn in. A river's water is darker and greener than the sea at its shore down its middle, as a river's carries
//  silt, and lighter towards its banks, where it's shallow and its bed shows through, as each point's `deep` says
//  (`deepAt`); the sky's in it, more at a low angle, as in the sea (`water.ts`); and as a mouth comes down to the sea's
//  level, it's more and more the sea's colour, as each point's `toSea` says (`toSeaAt`), so the two meet without a
//  seam: or a lake's, at a lake (`terrain/lakes.ts`), as the sea's surface reads it from the land's texture there.
//  Where it falls steeply it breaks white, as each point's `foam` says (`foamAt`), in patches rather than a wash,
//  nearly all white where it falls steepest, and rough there, as broken water's no mirror. Still: it doesn't flow
//  (#1365).

import {
  Color,
  DataTexture,
  MeshStandardMaterial,
  Vector2,
  Vector4,
} from 'three';
import { Ground, SHALLOW } from './water';
import { glslNumber } from './terrain/cover';

/**
 * A river's water: its colour down its middle (`deep`) and at its banks (`shallow`), and how much of the sky's in it
 *  seen from straight over it (`sky`) and how much more at a low angle (`skyLow`), as the sea's.
 */
export const RIVER_WATER = {
  deep: 0x2f5f66,
  shallow: 0x6b8a6c,
  sky: 0.12,
  skyLow: 0.5,
} as const;

const WATER = RIVER_WATER.deep,
  // As the sea's foam (`water.ts`).
  FOAM = 0xe8eeee,
  // About how many times across a unit of ground the white water breaks up, and again finer.
  BREAKS = 22,
  FLECKS = 66;

/**
 * A noise's lattice on a world repeating every `period` (`v` null where it doesn't repeat down), about `perUnit` cells
 *  to a unit: how many cells to a unit across and down, a whole number of them in each period, and how many that is
 *  (0 where it doesn't repeat), so the noise repeats with the world, the same at every copy of it.
 */
export const latticeOf = (
  period: { u: number; v: number | null },
  perUnit: number
): [scaleU: number, scaleV: number, cellsU: number, cellsV: number] => {
  const cellsU = Math.max(1, Math.round(period.u * perUnit)),
    cellsV =
      period.v === null ? 0 : Math.max(1, Math.round(period.v * perUnit));

  return [
    cellsU / period.u,
    period.v === null ? perUnit : cellsV / period.v,
    cellsU,
    cellsV,
  ];
};

/**
 * The material rivers' water is drawn in, on a world repeating every `period`, under a sky of colour `sky`, its strips
 *  each with a `foam`, a `deep` and a `toSea` at each point, each from 0 to 1; the land's points laid on `ground`, and
 *  how much of each one's water is a lake's in the alpha of `lakes` (`Water#texture`).
 */
export const riverMaterial = (
  period: {
    u: number;
    v: number | null;
  },
  sky: Color,
  lakes: DataTexture,
  ground: Ground
): MeshStandardMaterial => {
  // A little in front of the land it lies on, which is close under it.
  const material = new MeshStandardMaterial({
    color: WATER,
    roughness: 0.3,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms['foamColour'] = { value: new Color(FOAM) };
    shader.uniforms['riverShallow'] = {
      value: new Color(RIVER_WATER.shallow),
    };
    shader.uniforms['riverSky'] = { value: sky.clone() };
    shader.uniforms['seaShallow'] = { value: SHALLOW.clone() };
    shader.uniforms['riverLakes'] = { value: lakes };
    shader.uniforms['riverCell'] = {
      value: new Vector2(ground.spacingU, ground.spacingV),
    };
    shader.uniforms['riverSize'] = {
      value: new Vector2(ground.columns, ground.rows),
    };
    shader.uniforms['riverBreaks'] = {
      value: new Vector4(...latticeOf(period, BREAKS)),
    };
    shader.uniforms['riverFlecks'] = {
      value: new Vector4(...latticeOf(period, FLECKS)),
    };
    shader.vertexShader = `attribute float foam;
attribute float deep;
attribute float toSea;
varying float vFoam;
varying float vDeep;
varying float vToSea;
varying vec3 vRiverWorld;
${shader.vertexShader.replace(
  '#include <begin_vertex>',
  `#include <begin_vertex>
  vFoam = foam;
  vDeep = deep;
  vToSea = toSea;
  // Where it is, at this copy of the world.
  vRiverWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
)}`;
    shader.fragmentShader = `uniform vec3 foamColour;
uniform vec3 riverShallow;
uniform vec3 riverSky;
uniform vec3 seaShallow;
uniform sampler2D riverLakes;
uniform vec2 riverCell;
uniform vec2 riverSize;
uniform vec4 riverBreaks;
uniform vec4 riverFlecks;
varying float vFoam;
varying float vDeep;
varying float vToSea;
varying vec3 vRiverWorld;
// A fraction from 0 to 1 for each whole point of a lattice, by where it is.
float riverHash(vec2 at) {
  vec3 p = fract(vec3(at.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
// A whole point of a lattice, \`cells\` of it to the world across and down, taken round where the world repeats, so it's
//  the same at every copy of the world. Not \`mod\`, which a GPU dividing by a reciprocal can leave a whole lap over.
vec2 riverWrap(vec2 whole, vec2 cells) {
  vec2 laps = floor((whole + 0.5) / max(cells, 1.0));
  return vec2(
    cells.x > 0.0 ? whole.x - cells.x * laps.x : whole.x,
    cells.y > 0.0 ? whole.y - cells.y * laps.y : whole.y
  );
}
// Smoothly between a lattice's points at \`at\` on the ground: its cells to a unit across and down, and to the world.
float riverNoise(vec2 at, vec4 lattice) {
  vec2 scaled = at * lattice.xy;
  vec2 whole = floor(scaled);
  vec2 part = fract(scaled);
  vec2 s = part * part * (3.0 - 2.0 * part);
  return mix(
    mix(
      riverHash(riverWrap(whole, lattice.zw)),
      riverHash(riverWrap(whole + vec2(1.0, 0.0), lattice.zw)),
      s.x
    ),
    mix(
      riverHash(riverWrap(whole + vec2(0.0, 1.0), lattice.zw)),
      riverHash(riverWrap(whole + vec2(1.0, 1.0), lattice.zw)),
      s.x
    ),
    s.y
  );
}
${shader.fragmentShader
  .replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
  // Not under the sea's surface, where a mouth's water runs on down its channel past the coast: the sea's is there.
  if (vRiverWorld.y < 0.0) discard;`
  )
  .replace(
    '#include <color_fragment>',
    `#include <color_fragment>
  // Lighter towards its banks, where it's shallow.
  diffuseColor.rgb = mix(riverShallow, diffuseColor.rgb, smoothstep(0.0, 0.75, vDeep));
  // White where its foam's over the noise there: more of it the more it foams, none at 0, and at 1 all but flecks of
  //  the water between.
  float broken = riverNoise(vRiverWorld.xz, riverBreaks) * 0.65 + riverNoise(vRiverWorld.xz, riverFlecks) * 0.35;
  float white = smoothstep(broken - 0.06, broken + 0.06, vFoam * 0.85) * smoothstep(0.0, 0.15, vFoam);
  diffuseColor.rgb = mix(diffuseColor.rgb, foamColour, white);`
  )
  .replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.85, white);`
  )
  .replace(
    '#include <opaque_fragment>',
    `// The sky in the water, more at a low angle (Fresnel), as in the sea, but not in its white water; and at a mouth,
  //  the sea's colour as it comes down to its level, or a lake's, a river's banks' as the lake's shallows are, as much
  //  as the water there is a lake's (\`water.ts\`).
  float riverFresnel = pow(1.0 - clamp(normalize(cameraPosition - vRiverWorld).y, 0.0, 1.0), 5.0);
  float skyShare = ${glslNumber(RIVER_WATER.sky)} + riverFresnel * ${glslNumber(
      RIVER_WATER.skyLow
    )};
  outgoingLight = mix(outgoingLight, riverSky, skyShare * (1.0 - white));
  float riverLake = texture2D(riverLakes, (vRiverWorld.xz / riverCell + 0.5) / riverSize).a;
  vec3 riverInto = mix(seaShallow, riverShallow, riverLake);
  outgoingLight = mix(outgoingLight, mix(riverInto, riverSky, skyShare), vToSea * (1.0 - white));
  #include <opaque_fragment>`
  )}`;
  };
  material.customProgramCacheKey = () => 'river-water';

  return material;
};

export default riverMaterial;
