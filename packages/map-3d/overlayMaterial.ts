// The material of what's laid on the land (docs/3d-renderer.md §5.4): its colours in its vertices, a little in front
//  of the land so it doesn't flicker with it where it lies close; and a field's rows textured along them, with
//  furrows, streaks and patches over their colour, lit by their bumps (`terrain/surfaces.ts`'s `fieldTexture`). Which
//  way each point's rows run is in its `grain` (`OverlayMesh#grain`); none, for what isn't a field's rows, draws it
//  plain. And the built-in set's plants laid in it sway in the wind (`wind.ts`), by where each point's plant stands
//  and how far up it it is (`OverlayMesh#sway`); none for the rest.

import { DETAIL } from './overlay/packed';
import { holds } from './memory';
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';
import { FIELD_TILE, SURFACE_SIZE, fieldTexture } from './terrain/surfaces';
import { WIND_GLSL, WindUniforms, replaced, windUniforms } from './wind';

/**
 * A building's walls' and roof's detail (#1573), worked out where each point is on them (`OverlayMesh#facade`: how far
 *  along, how far up, its look, `FACADE` in `overlay/eras.ts`, and how tall a storey is, or how far apart a roof's
 *  courses): what its colour's scaled by, and how rough it is. Worked out only on a building, given how fast where it is
 *  changes from pixel to pixel (`dFdx`, `dFdy`), which is taken outside that branch, as it can't be inside one. Each
 *  pattern fades to its average where it's finer than a few pixels, so a far city doesn't shimmer, and is no lighter
 *  or darker than a near one.
 */
export const FACADE_GLSL = `
// How much of a pattern in \`x\` is drawn: all of it where its cells are many pixels apart, none where they come closer
//  than a few, where it's its average instead.
float facadeFade(float w) {
  return 1.0 - smoothstep(0.15, 0.35, w);
}

// How far \`a * along + b * up\` changes over a pixel, from how far along and up change across it and down it, \`d\`.
float facadeWidth(vec4 d, float a, float b) {
  return abs(a * d.x + b * d.y) + abs(a * d.z + b * d.w);
}

// How much of a band \`halfWidth\` either side of each whole number of \`x\` covers here, smoothed over a pixel (\`w\`, how
//  far \`x\` changes over it), and what it covers on average where the bands come closer than a few pixels apart.
float facadeLines(float x, float w, float halfWidth) {
  float d = abs(fract(x + 0.5) - 0.5);
  // Smoothed over no more than its own width, so that it covers no more than its share however close the pixels, and
  //  over a little where it doesn't change at all, as a smoothstep's edges mustn't meet.
  float edge = max(min(w, halfWidth), 1e-6);

  return mix(halfWidth * 2.0, 1.0 - smoothstep(halfWidth - edge, halfWidth + edge, d), facadeFade(w));
}

// How much of the part from \`from\` to \`to\` of each whole number's cell of \`x\` covers here, smoothed over a pixel
//  (\`width\`, how far \`x\` changes over it), and what it covers on average where the cells come closer than a few pixels
//  apart.
float facadeSpan(float x, float width, float from, float to) {
  // At least a little, as a smoothstep's edges mustn't meet.
  float w = max(width, 1e-6);
  float c = fract(x);

  return mix(
    to - from,
    smoothstep(from - w, from + w, c) * (1.0 - smoothstep(to - w, to + w, c)),
    facadeFade(w)
  );
}

float facadeHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}

// Smooth noise from 0 to 1 over \`p\`, its cells a whole number apart; its average, a half, where its cells come closer
//  than a few pixels apart (\`w\`, how far \`p\` changes over a pixel, the more of its two ways).
float facadeNoise(vec2 p, float w) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(facadeHash(cell), facadeHash(cell + vec2(1.0, 0.0)), s.x),
    mix(facadeHash(cell + vec2(0.0, 1.0)), facadeHash(cell + vec2(1.0, 1.0)), s.x),
    s.y
  );

  return mix(0.5, n, facadeFade(w * 0.5));
}

// Weathering: the noise, a finer layer over a coarser.
float facadeWeathering(vec2 p, float w) {
  return facadeNoise(p, w) * 0.65 + facadeNoise(p * 2.7 + 17.0, w * 2.7) * 0.35;
}

// What a building's colour's scaled by (rgb), and how much of it is glass (a), which shines, where it's \`facade\`
//  and its along and up change by \`d\` across a pixel and down it (\`facadeWidth\`).
vec4 facadeDetail(vec4 facade, vec4 d) {
  float along = facade.x;
  float up = facade.y;
  float style = facade.z;
  float storey = max(facade.w, 1e-4);
  // How far along and up change over a pixel, in storeys.
  float wa = facadeWidth(d, 1.0, 0.0) / storey;
  float wu = facadeWidth(d, 0.0, 1.0) / storey;
  float is[18];

  for (int at = 0; at < 18; at++) {
    is[at] = 1.0 - step(0.5, abs(style - float(at)));
  }

  float floors = up / storey;
  // Windows: a row of them each storey, each in its own share of the wall along it, none below the ground floor.
  float overGround = step(0.0, up);
  float windowRow = facadeSpan(floors, wu, 0.32, 0.72) * overGround;
  float windows = windowRow * facadeSpan(along / (storey * 0.8), wa / 0.8, 0.32, 0.68);
  float narrow = windowRow * facadeSpan(along / (storey * 0.8), wa / 0.8, 0.4, 0.6);
  // Glass: a band of it each storey, broken by mullions, a floor's slab between.
  float glassRow = facadeSpan(floors, wu, 0.18, 0.86) * overGround;
  float glass = glassRow * (1.0 - facadeLines(along / (storey * 0.45), wa / 0.45, 0.08));
  // Some panes lit: on average as many as are, where the panes are too small to tell apart.
  vec2 pane = vec2(along / (storey * 0.45), floors);
  float lit = mix(0.18, step(0.82, facadeHash(floor(pane))), facadeFade(max(wa / 0.45, wu)));
  // A timber frame: beams at each floor and at even spaces along, with a brace across between. Each joined to the
  //  rest as one or the other covers it (a + b - ab), not the more of the two, so it covers as much on average faded as
  //  drawn.
  float floorBeams = facadeLines(floors, wu, 0.07);
  float posts = facadeLines(along / (storey * 0.6), wa / 0.6, 0.07);
  float beams = floorBeams + posts - floorBeams * posts;
  float braces = facadeLines(
    (along / (storey * 0.6)) + floors,
    facadeWidth(d, 1.0 / (storey * 0.6), 1.0 / storey),
    0.05
  ) * 0.8;
  float frame = beams + braces - beams * braces;

  float walls =
    is[2] * (1.0 - narrow * 0.5) +
    is[3] * (1.0 - frame * 0.58) * (1.0 - narrow * 0.4) +
    is[4] * (1.0 - facadeLines(floors, wu, 0.05) * 0.12) * (1.0 - windows * 0.5) +
    (is[5] + is[7]) * (1.0 - windows * 0.5) +
    is[6] * mix(1.0, mix(0.42, 1.3, lit), glass);

  // A roof: its courses (rows) up from its eaves, \`storey\` apart, each a row of tiles, slates or shingles, each a
  //  shade of its own and set half a one along from the row under it, with a shadow under each row's lip; or, of thatch,
  //  layers of straw, streaked down the slope.
  float rows = up / storey;
  float row = floor(rows);
  float slateLength = mix(1.3, 0.8, is[11]);
  float slates = along / (storey * slateLength) + 0.5 * mod(row, 2.0);
  // How far along the slates change over a pixel: their stagger only steps from row to row.
  float ws = wa / slateLength;
  float laid = facadeFade(max(wu, ws));
  float shade = mix(0.5, facadeHash(vec2(floor(slates), row)), laid);
  float lips = facadeLines(rows, wu, 0.14);
  float joints = facadeLines(slates, ws, 0.06);
  float straw = facadeNoise(vec2(along / (storey * 0.3), up / (storey * 3.0)), max(wa / 0.3, wu / 3.0));
  float layers = facadeLines(up / (storey * 1.5), wu / 1.5, 0.18);
  // Weathered in patches about half a roof across, which show at any distance: lichen on tile and stone, moss and
  //  damp on thatch and shingle, stains on concrete. Each about its colour, so on average no lighter or darker.
  float w = facadeWeathering(vec2(along, up) / (storey * 3.0), max(wa, wu) / 3.0) - 0.5;
  // Darker in under the eaves, where the rain runs off and the walls shade it.
  float eaves = 1.0 - smoothstep(0.0, storey * 1.5, abs(up));
  vec3 thatch = vec3((1.0 - layers * 0.25) * (0.78 + straw * 0.44) * (1.0 - eaves * 0.25)) * (1.0 + w * vec3(0.8, 0.9, 0.5));
  vec3 tile = vec3((1.0 - lips * 0.4) * (1.0 - joints * 0.2) * (0.8 + shade * 0.4) * (1.0 - eaves * 0.15)) *
    (1.0 + w * vec3(0.9, 0.8, 0.35));
  vec3 slate = vec3((1.0 - lips * 0.38) * (1.0 - joints * 0.2) * (0.82 + shade * 0.36) * (1.0 - eaves * 0.15)) *
    (1.0 + w * vec3(0.55, 0.6, 0.65));
  vec3 shingle = vec3((1.0 - lips * 0.34) * (1.0 - joints * 0.25) * (0.74 + shade * 0.52) * (1.0 - eaves * 0.2)) *
    (1.0 + w * vec3(0.7, 0.85, 0.5));
  vec3 concrete = vec3((1.0 - facadeLines(along / (storey * 4.0), wa / 4.0, 0.03) * 0.2) * (1.0 + w * 0.7));

  // A landmark's own. Masonry: blocks laid in courses, four a storey, each half a one along from the course
  //  under it and a shade of its own, the mortar between them darker, weathered; as fine as brick where its storey's
  //  small. Fluting: grooves up a column, a storey apart round it. Planks: boards a storey wide, laid along, with a dark
  //  seam between each and a grain along them. Stripes: an awning's canvas, a light and a dark stripe each storey along.
  float courses = floors * 4.0;
  float wc = wu * 4.0;
  float blocks = along / (storey * 0.55) + 0.5 * mod(floor(courses), 2.0);
  float wb = wa / 0.55;
  float block = mix(0.5, facadeHash(vec2(floor(blocks), floor(courses)) + 7.0), facadeFade(max(wc, wb)));
  float mortar = facadeLines(courses, wc, 0.07);
  // Faded as its courses are too, as which way they're staggered changes from one to the next.
  float blockJoints = facadeLines(blocks, max(wb, wc), 0.04);
  float masonry = (1.0 - mortar * 0.32) * (1.0 - blockJoints * 0.26) * (0.88 + block * 0.24) * (1.0 + w * 0.5);
  float fluted = (1.0 - facadeLines(along / storey, wa, 0.22) * 0.32) * (1.0 + w * 0.35);
  float seams = facadeLines(floors, wu, 0.06);
  float woodGrain = facadeNoise(vec2(along / (storey * 2.5), floors * 6.0), max(wa / 2.5, wu * 6.0));
  float planks = (1.0 - seams * 0.4) * (0.84 + woodGrain * 0.32) * (1.0 + w * 0.4);
  float stripes = mix(0.76, 1.24, facadeSpan(along / storey, wa, 0.25, 0.75)) * (1.0 + w * 0.3);
  // Arcade: a row of arches each storey, each in a bay a storey wide, its opening dark, a pier between each, and a
  //  ledge at each floor; the arch's top rounded. Its openings cover about 0.42 of it, which it fades to further off.
  float bay = fract(along / storey) - 0.5;
  float inFloor = fract(floors);
  float archEdge = max(max(wa, wu) / 0.3, 1e-4);
  float arched = (1.0 - smoothstep(1.0 - archEdge, 1.0 + archEdge,
    length(vec2(bay / 0.3, max(inFloor - 0.55, 0.0) / 0.3)))) * smoothstep(0.08 - wu, 0.08 + wu, inFloor);
  // None below the ground floor, where its wall's carried down a slope.
  float opening = mix(0.42, arched, facadeFade(max(wa, wu))) * overGround;
  float ledges = facadeLines(floors, wu, 0.05);
  float arcade = (1.0 - opening * 0.6) * (1.0 - ledges * 0.2) * (1.0 + w * 0.5);
  float landmark = is[13] * masonry + is[14] * fluted + is[15] * planks + is[16] * stripes + is[17] * arcade;

  vec3 scale = vec3(walls + landmark) + is[8] * thatch + is[9] * tile + is[10] * slate + is[11] * shingle +
    is[12] * concrete +
    vec3(1.0 - is[2] - is[3] - is[4] - is[5] - is[6] - is[7] - is[8] - is[9] - is[10] - is[11] - is[12] - is[13] -
      is[14] - is[15] - is[16] - is[17]);

  return vec4(scale, is[6] * glass);
}
`;

// The fields' texture, made once for the page: it's the same for every world.
let fieldMade: Uint8Array | null = null;

const made = (): Uint8Array => (fieldMade ??= fieldTexture());

/**
 * What's laid on the land's material, and its fields' texture; its plants swaying in `wind` (still, where none's given).
 */
export const overlayMaterial = (
  wind: WindUniforms = windUniforms({ u: 1, v: null })
): {
  material: MeshStandardMaterial;
  grain: DataTexture;
} => {
  const grain = new DataTexture(made(), SURFACE_SIZE, SURFACE_SIZE),
    material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -6,
      // Its shadows clipped with it.
      clipShadows: true,
    });

  grain.format = RGBAFormat;
  grain.type = UnsignedByteType;
  grain.wrapS = RepeatWrapping;
  grain.wrapT = RepeatWrapping;
  grain.magFilter = LinearFilter;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  // Sharper on the camera's slanting view of the ground, as the land's detail is.
  grain.anisotropy = 4;
  // Numbers, not colours: kept as they are.
  grain.colorSpace = NoColorSpace;
  grain.needsUpdate = true;

  // Counted in what the map takes of the card's memory, as the material doesn't have it itself.
  holds(material, grain);

  material.onBeforeCompile = (shader) => {
    shader.uniforms['fieldGrain'] = { value: grain };
    shader.uniforms['fieldTile'] = { value: FIELD_TILE };
    shader.uniforms['windPhase'] = wind.windPhase;
    shader.uniforms['windWave'] = wind.windWave;
    // A point's four numbers are whichever of these it has, as its kind says (`overlay/packed.ts`, `DETAIL`): none of
    //  the others.
    shader.vertexShader = `attribute vec4 detail;
attribute float detailKind;
varying vec4 vFacade;
varying vec2 vGrain;
varying vec2 vGrainShift;
varying vec2 vFieldGround;
${WIND_GLSL}${replaced(
      replaced(
        shader.vertexShader,
        '#include <begin_vertex>',
        `#include <begin_vertex>
  float isField = float(detailKind == ${DETAIL.field.toFixed(1)});
  vec4 sway = detail * float(detailKind == ${DETAIL.plant.toFixed(1)});
  vFacade = detail * float(detailKind == ${DETAIL.building.toFixed(1)});
  vGrain = detail.xy * isField;
  vGrainShift = detail.zw * isField;
  // Where it is on its chunk's ground, east and south of its corner, the same at every copy of the world; and where
  //  that corner is in the texture (\`OverlayMesh#grainShift\`), so a plot's texture runs on into the next chunk.
  vFieldGround = transformed.xz;`
      ),
      '#include <project_vertex>',
      // A plant's point leaning in the wind, by where its plant stands, on its chunk and on the world's ground, how far
      //  up it it is, and how tall it is: none for what's not a plant. Only where it's drawn, not where it's lit from
      //  (\`worldpos_vertex\`), as its shadow's cast standing still: so it finds its shadow where it was cast. Drawn
      //  on a plain mesh, so three.js's chunk's instancing and batching are left out: not for an instanced one.
      `vec3 windTransformed = transformed;
  windTransformed.xz += windLean((modelMatrix * vec4(sway.x, 0.0, sway.y, 1.0)).xz, sway.xy, sway.z, sway.w);
  vec4 mvPosition = modelViewMatrix * vec4(windTransformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;`
    )}`;
    shader.fragmentShader = `uniform sampler2D fieldGrain;
uniform float fieldTile;
varying vec4 vFacade;
${FACADE_GLSL}
varying vec2 vGrain;
varying vec2 vGrainShift;
varying vec2 vFieldGround;
${shader.fragmentShader
  .replace(
    '#include <color_fragment>',
    `#include <color_fragment>
  // A field's rows' texture: along them across it, across them down it. Sampled everywhere and kept only where there
  //  are rows, as a texture's smaller copies are chosen from how its coordinates change from pixel to pixel, which a
  //  branch would hide.
  float fieldShare = step(0.25, dot(vGrain, vGrain));
  vec2 fieldOnChunk = vec2(dot(vFieldGround, vGrain), dot(vFieldGround, vec2(-vGrain.y, vGrain.x)));
  vec2 fieldAt = (fieldOnChunk + vGrainShift) / fieldTile;
  vec4 fieldDetail = texture2D(fieldGrain, fieldAt);
  diffuseColor.rgb *= mix(1.0, 0.5 + fieldDetail.r, fieldShare);
  // A building's walls' detail (#1573): none where it's not one, and not worked out there, so the rest of the overlay
  //  doesn't pay for it. How where it is on them changes over a pixel's taken first, as it can't be inside the branch.
  vec4 facadeD = vec4(dFdx(vFacade.xy), dFdy(vFacade.xy));
  vec4 facadeShade = vec4(1.0, 1.0, 1.0, 0.0);
  if (vFacade.z > 0.5) {
    facadeShade = facadeDetail(vFacade, facadeD);
  }
  diffuseColor.rgb *= facadeShade.rgb;`
  )
  .replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, fieldDetail.a, fieldShare);
  roughnessFactor = mix(roughnessFactor, 0.3, facadeShade.a);`
  )
  .replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
  // Its furrows' bumps tilt it, along its rows and across them, turned to the ground's east and south.
  vec2 fieldTilt = (fieldDetail.gb * 2.0 - 1.0) * fieldShare;
  vec3 fieldTurned = mat3(viewMatrix) * vec3(
    fieldTilt.x * vGrain.x - fieldTilt.y * vGrain.y,
    0.0,
    fieldTilt.x * vGrain.y + fieldTilt.y * vGrain.x
  );
  normal = normalize(normal + fieldTurned - dot(fieldTurned, normal) * normal);`
  )}`;
  };
  material.customProgramCacheKey = () => 'overlay-field-grain-facade';

  return { material, grain };
};

export default overlayMaterial;
