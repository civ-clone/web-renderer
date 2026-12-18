// The foam on the sea that ships' wakes and fish's rings leave (`wakes.ts`, `swimming.ts`): white, seen through, as
//  much of it as is left (`FoamShape#looks`), and softer towards the edges of each line of it than its middle, so as it
//  spreads and fades it blurs away into the water rather than thinning to a hard line.

import { Color, DoubleSide, MeshBasicMaterial } from 'three';

/** Foam's colour, and how much of the water it covers at the middle of a line of it, newly laid. */
export const FOAM = { colour: '#dfe8e8', opacity: 0.9 } as const;

/**
 * How much of foam's colour there is across a line of it, from -1 at one edge through 0 at its middle to 1 at the
 *  other, of what's at its middle: all of it in the middle, falling smoothly to none at the edges.
 */
export const foamAcross = (across: number): number => {
  const edge = Math.min(1, Math.abs(across));

  return (1 - edge * edge) ** 2;
};

/**
 * The material foam's drawn in: as much as is left of it at each point (`FoamShape#looks`, the attribute `foamLook`),
 *  softer at its edges (`foamAcross`), seen through and writing no depth, so the sea's drawn under it.
 */
export const foamMaterial = (): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({
    color: new Color(FOAM.colour),
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    // Drawn from both sides in one pass, as it never overlaps itself but where a line folds.
    forceSinglePass: true,
  });

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 foamLook;\nvarying vec2 vFoamLook;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vFoamLook = foamLook;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFoamLook;'
      )
      .replace(
        '#include <opaque_fragment>',
        `{
    float edge = min(1.0, abs(vFoamLook.x)),
      across = (1.0 - edge * edge) * (1.0 - edge * edge);

    diffuseColor.a *= across * vFoamLook.y * ${FOAM.opacity.toFixed(2)};
  }
  #include <opaque_fragment>`
      );
  };

  return material;
};
