// Rivers' water on the 3D map (docs/3d-renderer.md §5.3, plan 3.3): the material its strips (`terrain/ribbons.ts`) are
//  drawn in. A river's water is darker and greener than the sea at its shore down its middle, as a river's carries
//  silt, and lighter towards its banks, where it's shallow and its bed shows through, as each point's `deep` says
//  (`deepAt`); the sky's in it, more at a low angle, as in the sea (`water.ts`); and as a mouth comes down to the sea's
//  level, it's more and more the sea's colour, as each point's `toSea` says (`toSeaAt`), so the two meet without a
//  seam: or a lake's, at a lake (`terrain/lakes.ts`), as the sea's surface reads it from the land's texture there.
//  Past all of it the sea's (a `toSea` over 1, as only a field's channel from the sea has, under the sea's water), it
//  fades out, by as much as it's over 1 (`RIVER_WATER.fade`), so it's gone into the sea's water rather than seen through it to its end.
//  Where it falls steeply it breaks white, as each point's `foam` says (`foamAt`), in patches rather than a wash,
//  nearly all white where it falls steepest, and rough there, as broken water's no mirror. It flows: its ripples and
//  white water carried down its course (`FLOW`, `flowRivers`).

import {
  Color,
  DataTexture,
  MeshStandardMaterial,
  Vector2,
  Vector4,
} from 'three';
import { GLINT, Ground, SHALLOW, SUN, SunUniforms } from './water';
import { glslNumber } from './terrain/cover';

/**
 * A river's water: its colour down its middle (`deep`) and at its banks (`shallow`), out to `banks` of the way to its
 *  middle, and how much of the sky's in it seen from straight over it (`sky`) and how much more at a low angle
 *  (`skyLow`), as the sea's. At a mouth, its banks stay its own shallows' colour, so they meet the land as a river's do
 *  anywhere, until the land under them is within `seaBanks` of the sea's level, where they're the sea's, as it meets
 *  it. And near the sea's surface (within `near` of it), all of a river's water is the sea's colour as the land under
 *  it comes down to the sea's level, from `coast` over it, a mouth's or the river's before it, however much its water's
 *  the sea's by its level (`toSea`), as its channel's bed comes down to the sea's level well before its level does, and
 *  the sea's drawn from there on (#1542), each place round it as much as it's under the sea's level, up to `under`,
 *  so there's no step. Not by the land alone, as a river's bed inland can be nearly as low.
 */
export const RIVER_WATER = {
  deep: 0x2f5f66,
  shallow: 0x6b8a6c,
  banks: 0.75,
  sky: 0.12,
  skyLow: 0.5,
  seaBanks: 0.006,
  coast: 0.012,
  near: 0.3,
  under: 0.005,
  // How much more than all the sea's a field's channel from the sea is (`toSea`) where it's faded out: a third of the
  //  way to where it's hidden, as the shallows are so clear that more of it shows through them.
  fade: 0.35,
} as const;

const WATER = RIVER_WATER.deep,
  // As the sea's foam (`water.ts`).
  FOAM = 0xe8eeee,
  // About how many times across a unit of ground the white water breaks up, and again finer.
  BREAKS = 22,
  FLECKS = 66;

/**
 * Whether a river's water over land `land` high, as the land's drawn there (`RibbonMesh#land`), is left undrawn, as the
 *  sea's surface is drawn there: the land's `height` as the sea's texture reads it there (`Water`), under the sea's
 *  level, so the sea's surface is drawn; and the land under the water under it too. By the land, not the water's own
 *  height, which is lifted over it (`RIVER_LIFT`) and held at the sea's level, so past a gently shelving coast it
 *  stands over the sea's surface (#1542); and where the texture's filtering reads under the sea's level over land drawn
 *  over it, the sea's hidden under the land, so the water's drawn. The shader reads `height` where the line of sight
 *  through the water meets the sea's surface, not straight under it; this only says what it does with what it reads.
 */
export const riverHidden = (land: number, height: number): boolean =>
  land < 0 && height < 0;

/**
 * How a river's water flows (#1365): its ripples and white water carried down its course, in world units a second
 *  (`speed`), as fast in its white water as elsewhere, as its white water starts and stops within one of the land's
 *  cells, and carried faster there, it would fold at its head; the ripples about `ripples` to a unit, `height` high.
 *  Each point's carried along for a `cycle` of seconds, then back, in two layers half a cycle apart, each faded out as
 *  it's carried back (a flow map), so it never stretches, however a river bends, and it's never seen going back. Each
 *  point's cycle is a little off its neighbours', by a noise only `phases` to a unit, so it's carried smoothly rather
 *  than folded. Its ripples catch the sky as they slope, `glint` times as much more or less of it as they slope one
 *  way, across and down the world, whichever way the light is.
 */
export const FLOW = {
  speed: 0.06,
  cycle: 2,
  ripples: 30,
  height: 0.002,
  glint: 0.6,
  phases: 3,
} as const;

/** The uniforms that move a river's water, as `flowRivers` sets them. */
type FlowUniforms = {
  riverPhase: { value: number };
  riverMoving: { value: number };
};

/**
 * Moves the water of rivers drawn in `material` (`riverMaterial`) to how it's flowed by `seconds`, or, where it's not
 *  `moving` (less motion asked for), stills it, as it's drawn with no flow.
 */
export const flowRivers = (
  material: MeshStandardMaterial,
  seconds: number,
  moving: boolean
): void => {
  const uniforms = material.userData['flow'] as FlowUniforms | undefined;

  if (uniforms === undefined) {
    return;
  }

  // The way through a cycle, worked out here, where the clock's a double, so it's as smooth however long it's run.
  uniforms.riverPhase.value = moving ? (seconds / FLOW.cycle) % 1 : 0;
  uniforms.riverMoving.value = moving ? 1 : 0;
};

/**
 * A noise's lattice on a world repeating every `period` (null the way it doesn't repeat), about `perUnit` cells
 *  to a unit: how many cells to a unit across and down, a whole number of them in each period, and how many that is
 *  (0 where it doesn't repeat), so the noise repeats with the world, the same at every copy of it.
 */
export const latticeOf = (
  period: { u: number | null; v: number | null },
  perUnit: number
): [scaleU: number, scaleV: number, cellsU: number, cellsV: number] => {
  const cellsU =
      period.u === null ? 0 : Math.max(1, Math.round(period.u * perUnit)),
    cellsV =
      period.v === null ? 0 : Math.max(1, Math.round(period.v * perUnit));

  return [
    period.u === null ? perUnit : cellsU / period.u,
    period.v === null ? perUnit : cellsV / period.v,
    cellsU,
    cellsV,
  ];
};

/**
 * The material rivers' water is drawn in, on a world repeating every `period`, under a sky of colour `sky`, its strips
 *  each with a `foam`, a `deep` and a `toSea` at each point, each from 0 to 1, and the land's height under it (`land`);
 *  the land's points laid on `ground`, and how much of each one's water is a lake's in the alpha of `lakes`
 *  (`Water#texture`). Where it's the sea's colour, it has the sea's glint too, from `sun` (`Water#sun`), so the two
 *  meet in a low sun without a seam.
 */
export const riverMaterial = (
  period: { u: number | null; v: number | null },
  sky: Color,
  lakes: DataTexture,
  ground: Ground,
  sun: SunUniforms = {
    sunDirection: { value: SUN.direction.clone() },
    sunColour: { value: SUN.colour.clone() },
  }
): MeshStandardMaterial => {
  // A little in front of the land it lies on, which is close under it.
  const material = new MeshStandardMaterial({
    color: WATER,
    roughness: 0.3,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    // Faded by its pixels' samples, where it fades out under the sea, still drawn with what's solid.
    alphaToCoverage: true,
  });

  const flow: FlowUniforms = {
    riverPhase: { value: 0 },
    riverMoving: { value: 0 },
  };

  material.userData['flow'] = flow;
  material.onBeforeCompile = (shader) => {
    shader.uniforms['riverPhase'] = flow.riverPhase;
    shader.uniforms['riverMoving'] = flow.riverMoving;
    shader.uniforms['riverRipples'] = {
      value: new Vector4(...latticeOf(period, FLOW.ripples)),
    };
    shader.uniforms['riverPhases'] = {
      value: new Vector4(...latticeOf(period, FLOW.phases)),
    };
    shader.uniforms['foamColour'] = { value: new Color(FOAM) };
    shader.uniforms['riverShallow'] = {
      value: new Color(RIVER_WATER.shallow),
    };
    shader.uniforms['riverSky'] = { value: sky.clone() };
    shader.uniforms['seaShallow'] = { value: SHALLOW.clone() };
    shader.uniforms['riverLakes'] = { value: lakes };
    // The sea's own, so it moves with it.
    shader.uniforms['riverSunDirection'] = sun.sunDirection;
    shader.uniforms['riverSunColour'] = sun.sunColour;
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
attribute float land;
attribute vec2 flow;
varying vec2 vFlow;
varying float vFoam;
varying float vDeep;
varying float vToSea;
varying float vRiverLand;
varying vec3 vRiverWorld;
${shader.vertexShader.replace(
  '#include <begin_vertex>',
  `#include <begin_vertex>
  vFoam = foam;
  vDeep = deep;
  vToSea = toSea;
  vRiverLand = land;
  vFlow = flow;
  // Where it is, at this copy of the world.
  vRiverWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
)}`;
    shader.fragmentShader = `uniform vec3 foamColour;
uniform vec3 riverShallow;
uniform vec3 riverSky;
uniform vec3 seaShallow;
uniform vec3 riverSunDirection;
uniform vec3 riverSunColour;
uniform sampler2D riverLakes;
uniform vec2 riverCell;
uniform vec2 riverSize;
uniform vec4 riverBreaks;
uniform vec4 riverFlecks;
uniform vec4 riverRipples;
uniform vec4 riverPhases;
uniform float riverPhase;
uniform float riverMoving;
varying vec2 vFlow;
varying float vFoam;
varying float vDeep;
varying float vToSea;
varying float vRiverLand;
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
  // None where the sea's surface is, where a mouth's water runs on down its channel past the coast: the sea's is there.
  //  Where the sea's surface is drawn, by the texture it's drawn by (\`water.ts\`), the land under it lower than the
  //  sea's, so no more than a sliver of the land's left between them, where the land's points and the
  //  texture's disagree on where the coast is; and where the land under the water's lower than the sea's too, as it's
  //  drawn, not by the water's own height, lifted over it, so it's not left standing over the sea's surface past a
  //  gently shelving coast, a wedge of it with straight edges, but is where the texture's filtering reads under the
  //  sea's level over land drawn over it (\`riverHidden\`). Read where the line of sight through the water comes down
  //  to the sea's surface, as that's the sea that would be seen in its place: the water's a little over the sea's, so
  //  read straight under it, from out at sea the river's bed showed under its end, a dark line across the mouth.
  vec3 riverSight = cameraPosition - vRiverWorld;
  vec2 riverBeyond = vRiverWorld.xz - riverSight.xz * max(vRiverWorld.y, 0.0) / max(riverSight.y, 0.001);
  vec4 riverSea = texture2D(riverLakes, (riverBeyond / riverCell + 0.5) / riverSize);
  if (vRiverLand < 0.0 && riverSea.r < 0.0) discard;`
  )
  .replace(
    '#include <color_fragment>',
    `#include <color_fragment>
  // Lighter towards its banks, where it's shallow.
  float riverBanks = 1.0 - smoothstep(0.0, ${glslNumber(
    RIVER_WATER.banks
  )}, vDeep);
  diffuseColor.rgb = mix(diffuseColor.rgb, riverShallow, riverBanks);
  // White where its foam's over the noise there: more of it the more it foams, none at 0, and at 1 all but flecks of
  //  the water between.
  float broken = riverNoise(vRiverWorld.xz, riverBreaks) * 0.65 + riverNoise(vRiverWorld.xz, riverFlecks) * 0.35;
  // Flowing, as \`FLOW\` says: the white water and the ripples in two layers, each carried down the river by how far
  //  it's come through its cycle, each faded out as it's carried back, half a cycle apart; each point's cycle a little
  //  off its neighbours', smoothly, so the river doesn't pulse all at once.
  // Not moving (less motion asked for), none of it's worked out: it's drawn as it was before it flowed.
  vec2 riverSlope = vec2(0.0);
  if (riverMoving > 0.5) {
    float riverStart = riverNoise(vRiverWorld.xz, riverPhases);
    float riverFirst = fract(riverPhase + riverStart);
    float riverSecond = fract(riverFirst + 0.5);
    float riverShare = 1.0 - abs(riverFirst * 2.0 - 1.0);
    vec2 riverCarried = vFlow * ${glslNumber(FLOW.speed * FLOW.cycle)};
    vec2 riverAtFirst = vRiverWorld.xz - riverCarried * riverFirst;
    // No offset of its own: where it's still, both layers are the same, so it doesn't move as the two fade.
    vec2 riverAtSecond = vRiverWorld.xz - riverCarried * riverSecond;
    broken = mix(
      riverNoise(riverAtSecond, riverBreaks) * 0.65 + riverNoise(riverAtSecond, riverFlecks) * 0.35,
      riverNoise(riverAtFirst, riverBreaks) * 0.65 + riverNoise(riverAtFirst, riverFlecks) * 0.35,
      riverShare
    );
    // How the ripples slope there, across and down, from how high each layer is either way of the point.
    float riverStep = 0.3 / riverRipples.x;
    float riverHere1 = riverNoise(riverAtFirst, riverRipples);
    float riverHere2 = riverNoise(riverAtSecond, riverRipples);
    riverSlope = (
      vec2(
        riverNoise(riverAtFirst + vec2(riverStep, 0.0), riverRipples) - riverHere1,
        riverNoise(riverAtFirst + vec2(0.0, riverStep), riverRipples) - riverHere1
      ) * riverShare +
      vec2(
        riverNoise(riverAtSecond + vec2(riverStep, 0.0), riverRipples) - riverHere2,
        riverNoise(riverAtSecond + vec2(0.0, riverStep), riverRipples) - riverHere2
      ) * (1.0 - riverShare)
    ) / riverStep * ${glslNumber(FLOW.height)};
  }
  float white = smoothstep(broken - 0.06, broken + 0.06, vFoam * 0.85) * smoothstep(0.0, 0.15, vFoam);
  // None in its white water.
  riverSlope *= 1.0 - white;
  diffuseColor.rgb = mix(diffuseColor.rgb, foamColour, white);`
  )
  .replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.85, white);`
  )
  .replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
  // Tilted as its ripples slope, from the world's way up to the view's, as the light's taken there.
  normal = normalize(normal + (viewMatrix * vec4(-riverSlope.x, 0.0, -riverSlope.y, 0.0)).xyz);`
  )
  .replace(
    '#include <opaque_fragment>',
    `// The sky in the water, more at a low angle (Fresnel), as in the sea, but not in its white water; and at a mouth,
  //  the sea's colour as it comes down to its level, or a lake's, a river's banks' as the lake's shallows are, as much
  //  as the water there is a lake's (\`water.ts\`); its banks its own shallows' until they're all but at the sea's
  //  level (\`RIVER_WATER\`), so they meet the land as a river's do anywhere.
  float riverFresnel = pow(1.0 - clamp(normalize(cameraPosition - vRiverWorld).y, 0.0, 1.0), 5.0);
  float skyShare = ${glslNumber(RIVER_WATER.sky)} + riverFresnel * ${glslNumber(
      RIVER_WATER.skyLow
    )};
  // More of it on ripples sloping one way, less on those sloping the other.
  skyShare = clamp(skyShare + (riverSlope.x - riverSlope.y) * ${glslNumber(
    FLOW.glint
  )}, 0.0, 1.0);
  outgoingLight = mix(outgoingLight, riverSky, skyShare * (1.0 - white));
  float riverLake = texture2D(riverLakes, (vRiverWorld.xz / riverCell + 0.5) / riverSize).a;
  vec3 riverInto = mix(seaShallow, riverShallow, max(riverLake, riverBanks * smoothstep(0.0, ${glslNumber(
    RIVER_WATER.seaBanks
  )}, vRiverLand)));
  // All the sea's as the land under it comes down to the sea's level, near where the sea's drawn: how much of the
  //  ground round it, \`RIVER_WATER.near\` off each way, has the sea's surface drawn on it, each as much as it's under
  //  the sea's level, up to \`RIVER_WATER.under\`, so it changes smoothly as the coast comes nearer. Only where the
  //  land under it is low enough for it to count (the texture has no mipmaps, so it's read the same in a branch).
  float riverNearSea = 0.0;
  if (vRiverLand < ${glslNumber(
    RIVER_WATER.coast
  )}) for (int riverAround = 0; riverAround < 16; riverAround++) {
    float riverAngle = float(riverAround) * 0.7853982 + (riverAround < 8 ? 0.0 : 0.3926991);
    float riverOff = riverAround < 8 ? ${glslNumber(
      RIVER_WATER.near
    )} : ${glslNumber(RIVER_WATER.near / 2)};
    vec4 riverThere = texture2D(riverLakes, ((vRiverWorld.xz + vec2(cos(riverAngle), sin(riverAngle)) * riverOff) /
      riverCell + 0.5) / riverSize);
    riverNearSea += 0.0625 * clamp(-riverThere.r / ${glslNumber(
      RIVER_WATER.under
    )}, 0.0, 1.0);
  }
  float riverSeaShare = max(min(vToSea, 1.0), smoothstep(0.0, 0.5, riverNearSea) * (1.0 - smoothstep(0.0, ${glslNumber(
    RIVER_WATER.coast
  )}, vRiverLand)));
  outgoingLight = mix(outgoingLight, mix(riverInto, riverSky, skyShare), riverSeaShare * (1.0 - white));
  // And the sea's glint, as much as it's the sea's, as the sea has it (\`water.ts\`).
  vec3 riverHalfway = normalize(riverSunDirection + normalize(cameraPosition - vRiverWorld));
  outgoingLight += riverSunColour * pow(max(riverHalfway.y, 0.0), ${glslNumber(
    GLINT.sharpness
  )}) * ${glslNumber(GLINT.strength)} * riverSeaShare * (1.0 - white);
  // Faded out past all of it the sea's, under the sea's water; none of it drawn once it's all but gone.
  diffuseColor.a *= 1.0 - smoothstep(0.0, ${glslNumber(
    RIVER_WATER.fade
  )}, vToSea - 1.0);
  if (diffuseColor.a < 0.02) discard;
  #include <opaque_fragment>`
  )}`;
  };
  material.customProgramCacheKey = () => 'river-water';

  return material;
};

export default riverMaterial;
