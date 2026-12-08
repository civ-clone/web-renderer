// What's laid on the land (`overlayMesh.ts`), as it's given to the graphics card (docs/3d-renderer.md §9.4): the same
//  points taking under half the memory, as on a whole world seen they're most of what the map's meshes take.
//  - A point is of a field's rows, of a plant that sways, of a building, or of none of them, and never of two: so what
//    each needs (`OverlayMesh#grain` and `grainShift`, `sway`, `facade`) is in the one four numbers, with which it is.
//  - Which way a point faces is a byte each way, and its colour two bytes a part: neither can be told from what they
//    were. Where it is and those four numbers are as exact as they were.
// With no three.js, so it's tested without a canvas.

import { OverlayMesh } from './overlayMesh';

/** What a point's four numbers are (`PackedOverlay#detail`), as the shader's told (`overlayMaterial.ts`). */
export const DETAIL = { none: 0, field: 1, plant: 2, building: 3 } as const;

/** An overlay's points, but where they are, as the card's given them. */
export type PackedOverlay = {
  /** Which way each point faces: three to a point, each from -127 to 127 for -1 to 1. */
  normals: Int8Array;
  /** Each point's colour: three to a point, each to 65535 for 1. */
  colours: Uint16Array;
  /**
   * Four numbers a point: a field's rows' way and where the chunk's corner is in their texture (`grain`, then
   *  `grainShift`), a plant's `sway` or a building's `facade`, as its `kinds` says; all 0 for none.
   */
  detail: Float32Array;
  /** Which of `DETAIL` each point's four numbers are. */
  kinds: Uint8Array;
};

const part = (value: number, most: number): number =>
  Math.round(Math.min(1, Math.max(-1, value)) * most);

const some = (numbers: Float32Array, at: number): boolean =>
  numbers[at] !== 0 ||
  numbers[at + 1] !== 0 ||
  numbers[at + 2] !== 0 ||
  numbers[at + 3] !== 0;

/**
 * `mesh`'s points as the card's given them. A point that's of more than one of a field's rows, a swaying plant and a
 *  building is drawn as the last of those it is: nothing lays one.
 */
export const packed = (
  mesh: Pick<
    OverlayMesh,
    'colours' | 'facade' | 'grain' | 'grainShift' | 'normals' | 'sway'
  >
): PackedOverlay => {
  const points = mesh.normals.length / 3,
    normals = new Int8Array(points * 3),
    colours = new Uint16Array(points * 3),
    detail = new Float32Array(points * 4),
    kinds = new Uint8Array(points);

  for (let at = 0; at < points * 3; at++) {
    normals[at] = part(mesh.normals[at]!, 127);
    colours[at] = part(Math.max(0, mesh.colours[at]!), 65535);
  }

  for (let point = 0; point < points; point++) {
    const two = point * 2,
      four = point * 4;

    if (mesh.grain[two] !== 0 || mesh.grain[two + 1] !== 0) {
      kinds[point] = DETAIL.field;
      detail[four] = mesh.grain[two]!;
      detail[four + 1] = mesh.grain[two + 1]!;
      detail[four + 2] = mesh.grainShift[two]!;
      detail[four + 3] = mesh.grainShift[two + 1]!;
    }

    // Not a loop over the two: it's run for every point of a world.
    if (some(mesh.sway, four)) {
      kinds[point] = DETAIL.plant;
      detail[four] = mesh.sway[four]!;
      detail[four + 1] = mesh.sway[four + 1]!;
      detail[four + 2] = mesh.sway[four + 2]!;
      detail[four + 3] = mesh.sway[four + 3]!;
    }

    if (some(mesh.facade, four)) {
      kinds[point] = DETAIL.building;
      detail[four] = mesh.facade[four]!;
      detail[four + 1] = mesh.facade[four + 1]!;
      detail[four + 2] = mesh.facade[four + 2]!;
      detail[four + 3] = mesh.facade[four + 3]!;
    }
  }

  return { normals, colours, detail, kinds };
};

/** Whether any of `overlay`'s points is of a plant that sways: one with some height (`OverlayMesh#sway`). */
export const swaying = ({ detail, kinds }: PackedOverlay): boolean => {
  for (let point = 0; point < kinds.length; point++) {
    if (kinds[point] === DETAIL.plant && detail[point * 4 + 3]! > 0) {
      return true;
    }
  }

  return false;
};
