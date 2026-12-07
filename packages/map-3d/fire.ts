// The flames of a city in civil disorder on the 3D map (docs/3d-renderer.md §7.4, #1546): tongues of flame laid in
//  the overlay as the haze is (`OverlayMesh#fire`, `overlay/disorder.ts`), drawn solid in their own colours and lit by
//  nothing, so a fire glows the same in a taller building's shadow, on its side away from the sun and at dusk. Drawn
//  with what's solid, writing its depth, so smoke and what stands over units are drawn against it as against a roof.

import { MeshBasicMaterial } from 'three';

/**
 * The flames' material, for a stage to share between its chunks, clip at the poles and let go of: each point's own
 *  colour, in the haze in the distance as the land is.
 */
export const fireMaterial = (): MeshBasicMaterial =>
  new MeshBasicMaterial({ vertexColors: true, fog: true });

export default fireMaterial;
