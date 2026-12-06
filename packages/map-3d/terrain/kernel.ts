// How much a square's relief counts at a point, by how far the point is from the square's middle (docs/3d-renderer.md
//  §4.1): Wendland's C2 kernel, 1 at the middle and falling smoothly to 0 at `REACH`, with no kink anywhere, so the land
//  has no seams along squares' edges.

/** How far a square's relief reaches, in world units: neighbours' middles are 1 apart on every grid (§3). */
export const REACH = 1.2;

/** The kernel at `distance` from the middle. */
export const weight = (distance: number): number => {
  const r = distance / REACH;

  if (r >= 1) {
    return 0;
  }

  const fall = 1 - r;

  return fall * fall * fall * fall * (4 * r + 1);
};

/**
 * How far a point `du` across and `dv` down is from another: as `Math.hypot`, which guards against overflow no distance
 *  on a map comes near, and so takes twice as long, in what's worked out for every point of the land.
 */
export const distanceOf = (du: number, dv: number): number =>
  Math.sqrt(du * du + dv * dv);
