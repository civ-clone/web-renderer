// Landmarks for the debug page's world (#2124), so the names written along them can be seen without a game whose
//  map has any: the larger of its ranges, rivers, forests, deserts and seas, each a run of tiles of one terrain
//  that are beside each other, named from a list. Only the tiles seen: none of `Unknown`. Deterministic.

import type { NamedLandmark } from '@civ-clone/ui-map/MapView3DFactory';

// Each sort: the terrain it's made of, what the names say it is, its names, and how few and how many tiles one has
//  (an ocean round the whole world is no landmark).
const SORTS: {
  terrain: string;
  kind: string;
  names: string[];
  least: number;
  most: number;
}[] = [
  {
    terrain: 'Mountains',
    kind: 'mountain-range',
    names: ['Grey Mountains', 'Stone Teeth', 'High Fells', 'Iron Hills'],
    least: 4,
    most: 400,
  },
  {
    terrain: 'River',
    kind: 'river',
    names: ['Long River', 'Reed Water', 'Elder', 'Swift', 'Silverrun'],
    least: 4,
    most: 400,
  },
  {
    terrain: 'Forest',
    kind: 'forest',
    names: ['Old Forest', 'Green Deep', 'Westwood', 'Ashen Wood'],
    least: 8,
    most: 400,
  },
  {
    terrain: 'Desert',
    kind: 'desert',
    names: ['Red Waste', 'Sea of Sand', 'Dry Reach'],
    least: 8,
    most: 400,
  },
  {
    terrain: 'Ocean',
    kind: 'sea',
    names: ['Inner Sea', 'Quiet Water', 'Bay of Storms', 'Mirror Lake'],
    least: 6,
    most: 160,
  },
];

/** How many of each sort are named, the largest first. */
export const NAMED_OF_EACH = 5;

/**
 * The landmarks of a world whose terrain is `terrain`, by `y` then `x`: for each sort, its largest runs of tiles
 *  beside each other (across an edge or a corner, and across the world's seam east to west unless it has `edges`).
 */
export const namedLandmarks = (
  terrain: readonly (readonly string[])[],
  edges = false
): NamedLandmark[] => {
  const height = terrain.length,
    width = terrain[0]?.length ?? 0,
    taken = new Set<number>();

  return SORTS.flatMap(({ terrain: made, kind, names, least, most }) => {
    const runs: { x: number; y: number }[][] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (terrain[y]![x] !== made || taken.has(y * width + x)) {
          continue;
        }

        const run: { x: number; y: number }[] = [],
          waiting = [{ x, y }];

        taken.add(y * width + x);

        while (waiting.length > 0) {
          const at = waiting.pop()!;

          run.push(at);

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const ny = at.y + dy,
                across = at.x + dx,
                nx = edges ? across : (across + width) % width;

              if (
                ny >= 0 &&
                ny < height &&
                nx >= 0 &&
                nx < width &&
                terrain[ny]![nx] === made &&
                !taken.has(ny * width + nx)
              ) {
                taken.add(ny * width + nx);
                waiting.push({ x: nx, y: ny });
              }
            }
          }
        }

        if (run.length >= least && run.length <= most) {
          runs.push(run);
        }
      }
    }

    return runs
      .sort((a, b) => b.length - a.length)
      .slice(0, NAMED_OF_EACH)
      .map((tiles, at) => ({
        id: `debug-${kind}-${at}`,
        kind,
        name:
          names[at % names.length]! +
          (at >= names.length ? ` ${Math.floor(at / names.length) + 1}` : ''),
        tiles,
      }));
  });
};

export default namedLandmarks;
