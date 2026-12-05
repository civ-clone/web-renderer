// The material of what's laid on the land (docs/3d-renderer.md §5.4): its colours in its vertices, a little in front
//  of the land so it doesn't flicker with it where it lies close; and a field's rows textured along them, with
//  furrows, streaks and patches over their colour, lit by their bumps (`terrain/surfaces.ts`'s `fieldTexture`). Which
//  way each point's rows run is in its `grain` (`OverlayMesh#grain`); none, for what isn't a field's rows, draws it
//  plain. And the built-in set's plants laid in it sway in the wind (`wind.ts`), by where each point's plant stands
//  and how far up it it is (`OverlayMesh#sway`); none for the rest. A glint over a ruin (`glint.ts`), marked in its
//  points' sway, flashes now and then, glowing whatever lights it.

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';
import { FIELD_TILE, SURFACE_SIZE, fieldTexture } from './terrain/surfaces';
import { GLINT_GLSL } from './glint';
import { WIND_GLSL, WindUniforms, replaced, windUniforms } from './wind';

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

  material.onBeforeCompile = (shader) => {
    shader.uniforms['fieldGrain'] = { value: grain };
    shader.uniforms['fieldTile'] = { value: FIELD_TILE };
    shader.uniforms['windPhase'] = wind.windPhase;
    shader.uniforms['windWave'] = wind.windWave;
    shader.uniforms['glintPhase'] = wind.glintPhase;
    shader.vertexShader = `attribute vec2 grain;
attribute vec2 grainShift;
attribute vec4 sway;
varying vec2 vGrain;
varying vec2 vGrainShift;
varying vec2 vFieldGround;
varying float vGlint;
${WIND_GLSL}${GLINT_GLSL}${replaced(
      replaced(
        shader.vertexShader,
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vGrain = grain;
  vGrainShift = grainShift;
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
  // A glint's point (its sway marked so, \`glint.ts\`), drawn as big as it is now about its middle, where its plant's
  //  foot would be, and glowing as brightly.
  vGlint = 0.0;
  if (sway.w < 0.0) {
    vec2 glintShown = glintNow(sway.xy);
    vec3 glintMiddle = vec3(sway.x, transformed.y - sway.z, sway.y);

    windTransformed = glintMiddle + (transformed - glintMiddle) * glintShown.y;
    vGlint = glintShown.x;
  }
  vec4 mvPosition = modelViewMatrix * vec4(windTransformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;`
    )}`;
    shader.fragmentShader = `uniform sampler2D fieldGrain;
uniform float fieldTile;
varying vec2 vGrain;
varying vec2 vGrainShift;
varying vec2 vFieldGround;
varying float vGlint;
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
  diffuseColor.rgb *= mix(1.0, 0.5 + fieldDetail.r, fieldShare);`
  )
  .replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
  // A glint glows in its own colour, whatever lights it.
  totalEmissiveRadiance += diffuseColor.rgb * vGlint;`
  )
  .replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, fieldDetail.a, fieldShare);`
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
  material.customProgramCacheKey = () => 'overlay-field-grain';

  return { material, grain };
};

/**
 * What's laid on the land's material as the sun's shadows are cast (an overlay mesh's `customDepthMaterial`): as three.js
 *  casts them, but a glint (`glint.ts`), which is light, casts none: its points drawn all at its middle, so it's
 *  nothing there. Clipped as what's drawn with it is, as three.js gives it that material's clipping planes.
 */
export const overlayDepthMaterial = (): MeshDepthMaterial => {
  const material = new MeshDepthMaterial();

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec4 sway;
${replaced(
  shader.vertexShader,
  '#include <begin_vertex>',
  `#include <begin_vertex>
  if (sway.w < 0.0) {
    transformed = vec3(sway.x, transformed.y - sway.z, sway.y);
  }`
)}`;
  };
  material.customProgramCacheKey = () => 'overlay-depth-glint';

  return material;
};

export default overlayMaterial;
