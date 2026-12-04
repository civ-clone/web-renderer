// The sea's surface on the 3D map (docs/3d-renderer.md §4.4, plan 1.4): one surface at height 0, drawn over the land
//  wherever the land is below it, coloured by how deep the water is there, clear at the shore and deep blue out at
//  sea, with foam where it meets the land, the sky in it at a low angle, and the sun's glint.
//
// How deep the water is comes from the land's own heights: each chunk, as it's built, writes its points' heights into a
//  texture the size of the ground (`Ground`), which the surface reads where it's drawn. The texture repeats as the
//  world does, so the surface needs no copies: it's one square of water as wide as the camera sees, under the camera.
//
// The same texture says which points are on squares never seen: no water is drawn there, and cloud covers them (§4.5),
//  a soft layer just over the low land round them (a hill or mountain beside them may stand through it), thinning over
//  a short edge, broken up by noise that repeats as the world does. A square seen once its chunk's been laid clears its
//  cloud over half a second (`Water#clear`), as the cloud has a channel of its own; the water's there at once.
//
// At the sea's edge, its foam and the water clear over the land just under it are each a band about as wide however
//  gently the land falls away under the water (`SHORE`, #1508): by about how far from the shore each point is, its
//  depth over how steeply the land falls there, read from the same texture a point either side.
//
// A lake (`terrain/lakes.ts`) is the same surface, but its water is a river's (`riverMaterial.ts`), lighter where it's
//  shallow and darker and greener where it's deep, with less foam and a wider clear band at its shore, as still water
//  has (`LAKE`): by how much of each point's water is a lake's, which the texture holds too, so the two blend.

import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
} from 'three';
import { ChunkMesh } from './terrain/chunks';
import { glslNumber, smooth } from './terrain/cover';
import { RIVER_WATER } from './riverMaterial';

/** How the land's points lie on the ground: how many across and down, how far apart, and whether it wraps down. */
export type Ground = {
  columns: number;
  rows: number;
  spacingU: number;
  spacingV: number;
  wrapsV: boolean;
};

/**
 * The order what's see-through is drawn in, all of it after everything solid: the sea, then the grid's lines
 *  (`grid.ts`), then the square under the pointer lit (`highlight.ts`), then smog over the land, then the cloud, then
 *  smoke rising from a city, then what stands over units and cities (`markers/drawMarker.ts`). The sea and the cloud
 *  are each one plane across the world, which three.js can only order by this: it orders what's see-through by it,
 *  then by how far each thing's middle is, which says nothing for a plane that size. The lines, the light and smog are
 *  never under the sea's surface, so after it is always right: drawn before it, the sea would be painted over them.
 *  The light's after the lines, so it's drawn over the line at a square's edge on every chunk alike, not over some and
 *  under others as the camera moves. They can be over the cloud on high land, but the cloud's after them, as it's
 *  under them on low land, which is more often; and the light's never on a square never seen, nor the lines but a step
 *  past the edge of what has been. Smoke rises well over the cloud's plane, so where they meet on the screen the
 *  smoke's nearer: drawn before it, the cloud would paint over its tops. It's drawn in two passes, its depth then its
 *  colour (`smoke.ts`).
 */
export const SEA_ORDER = 1,
  // What swims in the sea (`afloat.ts`), after it, so it isn't hidden under it, and before the grid's lines, which are
  //  drawn over it as over the sea.
  AFLOAT_ORDER = 1.1,
  GRID_ORDER = 1.2,
  HIGHLIGHT_ORDER = 1.25,
  SMOG_ORDER = 1.5,
  CLOUD_ORDER = 2,
  SMOKE_DEPTH_ORDER = 2.5,
  SMOKE_ORDER = 2.6;

/**
 * The sea's edge (#1508), in world units, by about how far a point is from the shore (`fromShore`), not by how deep it
 *  is alone, which on a gently shelving shore (a swamp's, say) spread both far out: foam, wholly to `foamNear` from
 *  the shore and none by `foamFar`, as much as `foamShare` of the water's colour; and the water clear over the land to
 *  `clearTo`, and clearer still over land within `clearUnder` of the surface (half clear at half that), so it's seldom
 *  drawn over land as near as that. The land's taken to fall away under the water no more gently than `level` (a tangent), so where it's
 *  level, a shelf, it's far from the shore, however shallow. Where a river runs into the sea or a lake, its foam's gone
 *  from across the river's mouth, as the river's water runs on into it, and comes back smoothly past its banks
 *  (`ChunkMesh#mouth`). Nor's the water clearer there than it ever is, so the land just under it doesn't show between
 *  the river's water and the sea's, but only over the river's water, by how much of the mouth a point is to the power
 *  `mouthOpaque`: all of it across the river's water, falling to under a twentieth half way to where the foam's all
 *  back, so past the banks the water's as clear at the shore as anywhere.
 */
export const SHORE = {
  foamNear: 0.02,
  foamFar: 0.06,
  foamShare: 0.6,
  clearTo: 0.03,
  clearUnder: 0.001,
  level: 0.02,
  mouthOpaque: 8,
} as const;

/**
 * A lake's water, where it's different from the sea's (`SHORE`): as much as `foamShare` of its colour foam at the
 *  shore, as it's still; clear over the land to `clearTo` from it; and a river's colour (`RIVER_WATER`), its banks' at
 *  the shore, wholly its middle's by `deep` deep.
 */
export const LAKE = {
  foamShare: 0.15,
  clearTo: 0.06,
  deep: 0.04,
} as const;

/** `sea`'s, `lake` of the way to `lakes` (a lake's, `LAKE`), as the shader mixes them. */
const byLake = (sea: number, lakes: number, lake: number): number =>
  sea + (lakes - sea) * lake;

/** About how far from the shore water `depth` deep is, where the land under it falls away `falls` a unit. */
export const fromShore = (depth: number, falls: number): number =>
  Math.max(0, depth) / Math.max(SHORE.level, falls);

/**
 * How much foam there is in the sea `depth` deep (more than 0: it's drawn nowhere else), where the land under it falls
 *  away `falls` a unit, `lake` of its water is a lake's, and `mouth` of it a river's mouth (`ChunkMesh#mouth`). A
 *  river's own foam is `terrain/ribbons.ts`'s `foamAt`.
 */
export const shoreFoam = (
  depth: number,
  falls: number,
  lake = 0,
  mouth = 0
): number =>
  (1 - smooth(SHORE.foamNear, SHORE.foamFar, fromShore(depth, falls))) *
  byLake(SHORE.foamShare, LAKE.foamShare, lake) *
  (1 - mouth);

/**
 * How much of the land under the sea `depth` deep (more than 0) shows through it there, where the land falls away
 *  `falls` a unit, `lake` of its water is a lake's, and `mouth` of it a river's mouth: from 0.06, as little as ever
 *  shows, to 1, all of it. None more than that over a river's water at its mouth, as it runs on into the sea's, so the
 *  land just under it doesn't show between them, but as clear as anywhere a little past its banks
 *  (`SHORE.mouthOpaque`).
 */
export const shoreClear = (
  depth: number,
  falls: number,
  lake = 0,
  mouth = 0
): number => {
  const shown =
    smooth(
      0,
      byLake(SHORE.clearTo, LAKE.clearTo, lake),
      fromShore(depth, falls)
    ) *
    smooth(0, SHORE.clearUnder, depth) *
    0.94;

  return 1 - (shown + (0.94 - shown) * mouth ** SHORE.mouthOpaque);
};

/** The sun's direction, towards it, and its colour, for the sea's glint. */
export type SunUniforms = {
  sunDirection: { value: Vector3 };
  sunColour: { value: Color };
};

/** The sun the sea's glint is from, until `Water#follow` moves it. */
export const SUN = {
  direction: new Vector3(0.5, 0.7, 0.4).normalize(),
  colour: new Color('#fff0d8'),
};

/** The sun's glint in still water: how sharp it is, and how much of the sun's colour it adds at its brightest. */
export const GLINT = { sharpness: 300, strength: 0.5 };

// Clear and green-blue at the shore, deep blue out at sea, as linear colours: the shallow what swims in it is tinted
//  towards, seen through it (`afloat.ts`).
export const SHALLOW = new Color('#3f8a8c');
const DEEP = new Color('#173a52'),
  FOAM = new Color('#e8eeee');

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

varying vec3 vWorld;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 mvPosition = viewMatrix * world;

  vWorld = world.xyz;
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform sampler2D ground;
uniform vec2 cell;
uniform vec2 size;
uniform vec3 shallow;
uniform vec3 deep;
uniform vec3 foam;
uniform vec3 lakeShallow;
uniform vec3 lakeDeep;
uniform vec3 sky;
uniform vec3 sunDirection;
uniform vec3 sunColour;
// How far the ground runs down, and whether it wraps down.
uniform float extentV;
uniform bool wrapsV;

varying vec3 vWorld;

void main() {
  // Past the poles of a world that doesn't wrap over them: no sea, as there's no land under it to read.
  if (!wrapsV && (vWorld.z < 0.0 || vWorld.z > extentV)) {
    discard;
  }

  // The land's height here, from its points, each a texel's middle.
  vec2 uv = (vWorld.xz / cell + 0.5) / size;
  vec4 here = texture2D(ground, uv);
  float depth = -here.r;

  // How much of a river's mouth this is (\`NEVER_SEEN\`): where a river runs into the sea or a lake, there's no foam
  //  across its mouth, as its water runs on into the sea's.
  float mouth = clamp(-here.g, 0.0, 1.0);

  // The land is above the water here, or it's never been seen: none to draw.
  if (depth <= 0.0 || here.g > 0.01) {
    discard;
  }

  // How steeply the land under the water falls away here, from its heights a point either side (\`SHORE\`), and so
  //  about how far from the shore this is.
  vec2 texel = 1.0 / size;
  float falls = length(vec2(
    texture2D(ground, uv - vec2(texel.x, 0.0)).r - texture2D(ground, uv + vec2(texel.x, 0.0)).r,
    texture2D(ground, uv - vec2(0.0, texel.y)).r - texture2D(ground, uv + vec2(0.0, texel.y)).r
  ) / (2.0 * cell));
  float fromShore = depth / max(${glslNumber(SHORE.level)}, falls);

  // How much of the water here is a lake's, in a river's colours (\`LAKE\`).
  float lake = here.a;

  vec3 toEye = normalize(cameraPosition - vWorld);
  vec3 colour = mix(
    mix(shallow, deep, smoothstep(0.0, 0.12, depth)),
    mix(lakeShallow, lakeDeep, smoothstep(0.0, ${glslNumber(
      LAKE.deep
    )}, depth)),
    lake
  );

  // The sky in the water, more at a low angle (Fresnel), and the sun's glint.
  float fresnel = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 5.0);
  colour = mix(colour, sky, 0.12 + fresnel * 0.5);

  vec3 halfway = normalize(sunDirection + toEye);
  colour += sunColour * pow(max(halfway.y, 0.0), ${glslNumber(
    GLINT.sharpness
  )}) * ${glslNumber(GLINT.strength)};

  // Foam along the shore, and the water clear over the land just under it (\`shoreFoam\`, \`shoreClear\`).
  colour = mix(colour, foam, (1.0 - smoothstep(${glslNumber(
    SHORE.foamNear
  )}, ${glslNumber(SHORE.foamFar)}, fromShore)) * mix(${glslNumber(
  SHORE.foamShare
)}, ${glslNumber(LAKE.foamShare)}, lake) * (1.0 - mouth));

  gl_FragColor = vec4(colour, mix(smoothstep(0.0, mix(${glslNumber(
    SHORE.clearTo
  )}, ${glslNumber(
  LAKE.clearTo
)}, lake), fromShore) * smoothstep(0.0, ${glslNumber(
  SHORE.clearUnder
)}, depth) * 0.94, 0.94, pow(mouth, ${glslNumber(SHORE.mouthOpaque)})));

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** How long a square's cloud takes to clear once it's seen, in seconds (§4.5): at once under reduced motion. */
export const CLOUD_CLEARING = 0.5;

/**
 * How many points clearing at once are sent each on its own (`Water#clear`), at most: more, as when much of the world is
 *  seen at once, and the whole texture's sent instead. About 64 squares' worth.
 */
export const WHOLE_FROM = 4096;

// What the texture holds of each point, in turn: its height; `UNSEEN` on a square never seen, and otherwise less than
//  none, by how much of a river's mouth it is (`ChunkMesh#mouth`), as none's drawn where it's never been seen; its
//  cloud; and how much of its water is a lake's.
const HEIGHT = 0,
  NEVER_SEEN = 1,
  CLOUD = 2,
  LAKE_SHARE = 3,
  CHANNELS = 4;

/**
 * What the texture holds on a point never seen (`NEVER_SEEN`), where no water's drawn (over 0.01 as it's read): so
 *  much more than a mouth's most (-1) that, filtered between the two, it's still never seen to within a sixtieth of
 *  the way from the seen point, where 1 and 0 used to meet a hundredth of the way along. 1 against -1 would read 0
 *  half way, drawing the sea there without a mouth's.
 */
export const UNSEEN = 64;

/** The sea's surface, and the land's heights it reads. */
export class Water {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  #ground: Ground;
  #heights: Uint16Array;
  // Whether a chunk has been laid over each point yet, as only then does a square seen clear its cloud rather than have
  //  none.
  #laid: Uint8Array;
  #texture: DataTexture;
  // The points whose cloud is clearing, by their place in the texture: how much there was when it began, and when it
  //  began, in seconds, once it has (the first `clear` after they're seen).
  #clearing = new Map<number, { from: number; start: number | null }>();
  // Whether the whole texture's to be sent again, as a chunk's changed it: till it has been, the points clearing
  //  needn't be sent on their own.
  #whole = true;

  constructor(ground: Ground, sky: Color) {
    this.#ground = ground;
    // Half floats, which every WebGL2 can filter: at sea level, -0.2 to about 1.2, they're good to a thousandth. Four a point:
    //  its height; whether it's never been seen, which nothing has been yet, where no water's drawn; how much cloud is
    //  over it, the same but as it clears; and how much of its water is a lake's (`GroundSample#lake`).
    this.#heights = new Uint16Array(ground.columns * ground.rows * CHANNELS);
    this.#laid = new Uint8Array(ground.columns * ground.rows);

    for (let at = 0; at < this.#heights.length; at += CHANNELS) {
      this.#heights[at + HEIGHT] = DataUtils.toHalfFloat(0);
      this.#heights[at + NEVER_SEEN] = DataUtils.toHalfFloat(UNSEEN);
      this.#heights[at + CLOUD] = DataUtils.toHalfFloat(1);
      this.#heights[at + LAKE_SHARE] = DataUtils.toHalfFloat(0);
    }

    this.#texture = new DataTexture(
      this.#heights,
      ground.columns,
      ground.rows,
      RGBAFormat,
      HalfFloatType
    );
    // Sent: what changes next can be sent on its own.
    this.#texture.onUpdate = (): void => {
      this.#whole = false;
    };
    this.#texture.wrapS = RepeatWrapping;
    this.#texture.wrapT = ground.wrapsV ? RepeatWrapping : ClampToEdgeWrapping;
    this.#texture.magFilter = LinearFilter;
    this.#texture.minFilter = LinearFilter;
    this.#texture.needsUpdate = true;

    const material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          ground: { value: null },
          cell: { value: new Vector2() },
          size: { value: new Vector2() },
          shallow: { value: SHALLOW.clone() },
          deep: { value: DEEP.clone() },
          foam: { value: FOAM.clone() },
          lakeShallow: { value: new Color(RIVER_WATER.shallow) },
          lakeDeep: { value: new Color(RIVER_WATER.deep) },
          sky: { value: sky.clone() },
          sunDirection: { value: SUN.direction.clone() },
          sunColour: { value: SUN.colour.clone() },
          extentV: { value: 0 },
          wrapsV: { value: false },
        },
      ]),
      vertexShader,
      fragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
    });

    material.uniforms['ground']!.value = this.#texture;
    material.uniforms['cell']!.value.set(ground.spacingU, ground.spacingV);
    material.uniforms['size']!.value.set(ground.columns, ground.rows);
    material.uniforms['extentV']!.value = ground.rows * ground.spacingV;
    material.uniforms['wrapsV']!.value = ground.wrapsV;

    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.rotation.x = -Math.PI / 2;
    // Over the land, drawn after it as everything solid is, and before the smog and the cloud.
    this.mesh.renderOrder = SEA_ORDER;
  }

  /**
   * The chunk at its corner (`u`, `v`): its points' heights written into the ground the surface reads, which are
   *  never seen, and how much of each one's water is a lake's. A point seen since its chunk was last laid has its water at once, and its cloud clears (`clear`).
   */
  setChunk(mesh: ChunkMesh): void {
    const { columns, rows, spacingU, spacingV } = this.#ground,
      firstColumn = Math.round(mesh.u / spacingU),
      firstRow = Math.round(mesh.v / spacingV),
      points = mesh.positions.length / 3;

    for (let point = 0; point < points; point++) {
      const column =
          firstColumn + Math.round((mesh.positions[point * 3] ?? 0) / spacingU),
        row =
          firstRow +
          Math.round((mesh.positions[point * 3 + 2] ?? 0) / spacingV);

      if (column >= 0 && column < columns && row >= 0 && row < rows) {
        const place = row * columns + column,
          at = place * CHANNELS,
          unseen = mesh.unseen[point] ?? 0,
          cloud = this.#channel(at + CLOUD);

        this.#heights[at + HEIGHT] = DataUtils.toHalfFloat(
          mesh.positions[point * 3 + 1] ?? 0
        );
        this.#heights[at + NEVER_SEEN] = DataUtils.toHalfFloat(
          unseen > 0 ? unseen * UNSEEN : -(mesh.mouth[point] ?? 0) / 255
        );
        this.#heights[at + LAKE_SHARE] = DataUtils.toHalfFloat(
          (mesh.lake[point] ?? 0) / 255
        );

        // Seen, where its cloud's been drawn: it clears from there, if it isn't already. Otherwise, as it is.
        if (unseen === 0 && cloud > 0 && this.#laid[place] === 1) {
          if (!this.#clearing.has(place)) {
            this.#clearing.set(place, { from: cloud, start: null });
          }
        } else {
          this.#clearing.delete(place);
          this.#heights[at + CLOUD] = DataUtils.toHalfFloat(unseen);
        }

        this.#laid[place] = 1;
      }
    }

    // The whole texture sent again, rather than the points that have changed.
    this.#texture.clearUpdateRanges();
    this.#texture.needsUpdate = true;
    this.#whole = true;
  }

  /**
   * The cloud over the points seen since their chunks were laid cleared as far as it has `now`, in seconds, over
   *  `seconds` from the first time it's asked after they're seen (at once for none). Says whether any still clears.
   */
  clear(now: number, seconds: number): boolean {
    if (this.#clearing.size === 0) {
      return false;
    }

    // The whole texture sent rather than each point: where what was asked last time was never sent (the context lost
    //  meanwhile, and made again empty), or where so much clears at once that one upload is cheaper.
    if (
      this.#texture.updateRanges.length > 0 ||
      this.#clearing.size > WHOLE_FROM
    ) {
      this.#texture.clearUpdateRanges();
      this.#whole = true;
    }

    this.#clearing.forEach((clearing, place) => {
      if (clearing.start === null) {
        clearing.start = now;
      }

      const gone = seconds > 0 ? (now - clearing.start) / seconds : 1,
        at = place * CHANNELS + CLOUD;

      this.#heights[at] = DataUtils.toHalfFloat(
        gone >= 1 ? 0 : clearing.from * (1 - gone)
      );

      // Only the point that's changed sent, where the whole texture isn't to be (each point is its 4 channels).
      if (!this.#whole) {
        this.#texture.addUpdateRange(place * CHANNELS, CHANNELS);
      }

      if (gone >= 1) {
        this.#clearing.delete(place);
      }
    });

    this.#texture.needsUpdate = true;

    return this.#clearing.size > 0;
  }

  #channel(at: number): number {
    return DataUtils.fromHalfFloat(this.#heights[at] ?? 0);
  }

  /** The land's height the surface reads at the ground's point `column` across and `row` down. */
  height(column: number, row: number): number {
    return this.#channel(
      (row * this.#ground.columns + column) * CHANNELS + HEIGHT
    );
  }

  /** Whether the ground's point `column` across and `row` down is on a square never seen, where no water's drawn. */
  unseen(column: number, row: number): boolean {
    return (
      this.#channel(
        (row * this.#ground.columns + column) * CHANNELS + NEVER_SEEN
      ) > 0.5
    );
  }

  /**
   * How much of a river's mouth the ground's point `column` across and `row` down is, as the surface reads it, from 0
   *  to 1 (`ChunkMesh#mouth`): none on a square never seen.
   */
  mouth(column: number, row: number): number {
    return Math.max(
      0,
      -this.#channel(
        (row * this.#ground.columns + column) * CHANNELS + NEVER_SEEN
      )
    );
  }

  /** How much cloud is over the ground's point `column` across and `row` down, as the cloud reads it: 1 to none. */
  cloud(column: number, row: number): number {
    return this.#channel(
      (row * this.#ground.columns + column) * CHANNELS + CLOUD
    );
  }

  /** The texture the land's heights, unseen points and cloud are in, for the cloud. */
  texture(): DataTexture {
    return this.#texture;
  }

  /** The sun the sea's glint is from, as its uniforms, which `follow` moves: for a river's water where it's the sea's. */
  sun(): SunUniforms {
    const uniforms = this.mesh.material.uniforms;

    return {
      sunDirection: uniforms['sunDirection'] as SunUniforms['sunDirection'],
      sunColour: uniforms['sunColour'] as SunUniforms['sunColour'],
    };
  }

  /**
   * Whether it's drawn past the poles: only on a world that wraps over them, and not where the player has stopped the
   *  map at them.
   */
  pastThePoles(shown: boolean): void {
    this.mesh.material.uniforms['wrapsV']!.value = this.#ground.wrapsV && shown;
  }

  /** The surface under the camera, round (`u`, `v`), `across` wide, and the sun's direction for its glint. */
  follow(u: number, v: number, across: number, sun: Vector3): void {
    this.mesh.position.set(u, 0, v);
    this.mesh.scale.set(across, across, 1);
    this.mesh.material.uniforms['sunDirection']!.value.copy(sun).normalize();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.#texture.dispose();
  }
}

export default Water;

const cloudFragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform sampler2D ground;
uniform vec2 cell;
uniform vec2 size;
// How far the ground runs across and down, and whether it wraps down.
uniform vec2 extent;
uniform bool wrapsV;

varying vec3 vWorld;

// Value noise, from a hash of the lattice's corners.
float lattice(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
}

// Noise that repeats as the world does: \`cells\` lattice cells across and down it, taken round at its edges, so the
//  cloud looks the same wherever the camera crosses the world's wrap.
float noise(vec2 point, vec2 cells) {
  vec2 corner = floor(point),
    along = fract(point),
    eased = along * along * (3.0 - 2.0 * along),
    first = mod(corner, cells),
    next = mod(corner + 1.0, cells);

  return mix(
    mix(lattice(first), lattice(vec2(next.x, first.y)), eased.x),
    mix(lattice(vec2(first.x, next.y)), lattice(next), eased.x),
    eased.y
  );
}

// How much cloud's over the ground at a point, as it clears.
float unseenAt(vec2 point) {
  return texture2D(ground, (point / cell + 0.5) / size).b;
}

void main() {
  // Past the poles of a world that doesn't wrap over them: no cloud, as there's nothing to have seen.
  if (!wrapsV && (vWorld.z < 0.0 || vWorld.z > extent.y)) {
    discard;
  }

  // Softened over a short edge: how much of the ground round here has never been seen.
  float unseen = 0.0;

  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      unseen += unseenAt(vWorld.xz + vec2(float(i), float(j)) * 0.18);
    }
  }

  unseen /= 9.0;

  vec2 coarse = max(vec2(1.0), floor(extent * 1.4 + 0.5)),
    fine = max(vec2(1.0), floor(extent * 3.7 + 0.5));
  float puff =
      noise(vWorld.xz / extent * coarse, coarse) * 0.6 +
      noise(vWorld.xz / extent * fine, fine) * 0.4,
    alpha = smoothstep(0.3, 0.7, unseen + (puff - 0.5) * 0.45);

  if (alpha <= 0.0) {
    discard;
  }

  gl_FragColor = vec4(mix(vec3(0.62, 0.67, 0.74), vec3(0.94, 0.95, 0.97), puff), alpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** How high the cloud over the squares never seen floats, in world units: over the land round them. */
export const CLOUD_HEIGHT = 0.18;

/** The cloud over the squares never seen (§4.5), reading where they are from the water's texture. */
export class Clouds {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  // Whether the world wraps over the poles.
  #wrapsV: boolean;

  constructor(texture: DataTexture, ground: Ground) {
    this.#wrapsV = ground.wrapsV;

    const material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          ground: { value: null },
          cell: { value: new Vector2() },
          size: { value: new Vector2() },
          extent: { value: new Vector2() },
          wrapsV: { value: false },
        },
      ]),
      vertexShader,
      fragmentShader: cloudFragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
    });

    material.uniforms['ground']!.value = texture;
    material.uniforms['cell']!.value.set(ground.spacingU, ground.spacingV);
    material.uniforms['size']!.value.set(ground.columns, ground.rows);
    material.uniforms['extent']!.value.set(
      ground.columns * ground.spacingU,
      ground.rows * ground.spacingV
    );
    material.uniforms['wrapsV']!.value = ground.wrapsV;

    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.rotation.x = -Math.PI / 2;
    // Over the land and the sea, drawn after them and the smog.
    this.mesh.renderOrder = CLOUD_ORDER;
  }

  /** Whether it's drawn past the poles: only on a world that wraps over them, and not where the map's stopped there. */
  pastThePoles(shown: boolean): void {
    this.mesh.material.uniforms['wrapsV']!.value = this.#wrapsV && shown;
  }

  /** The cloud under the camera, round (`u`, `v`), `across` wide. */
  follow(u: number, v: number, across: number): void {
    this.mesh.position.set(u, CLOUD_HEIGHT, v);
    this.mesh.scale.set(across, across, 1);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
