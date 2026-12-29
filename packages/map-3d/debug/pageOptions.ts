// The debug page's options (docs/3d-renderer-plan.md 1.1b), from its address, each kept to what it can be.

import { TopologyName } from '@civ-clone/ui-client/lib/topologyFor';

const grids: TopologyName[] = ['square', 'staggered-iso', 'hex-odd-r'];

/** The page's options, from its address (`location.search`): a grid it doesn't know is the square grid. */
export const pageOptions = (search: string) => {
  const query = new URLSearchParams(search),
    // A number, or `null` for one that's missing, blank (a field left empty) or not a number.
    given = (name: string): number | null => {
      const text = query.get(name)?.trim() ?? '',
        value = Number(text);

      return text === '' || !Number.isFinite(value) ? null : value;
    },
    number = (name: string, fallback: number, min: number, max: number) => {
      const value = given(name);

      return value === null
        ? fallback
        : Math.min(max, Math.max(min, Math.round(value)));
    },
    grid = query.get('grid') as TopologyName | null,
    topologyId = grid !== null && grids.includes(grid) ? grid : 'square',
    // No more than 160 a side until distant land is drawn more coarsely (M6): a world 400 across is hundreds of MB.
    width = number('width', 80, 8, 160),
    // The staggered and hex grids wrap over the poles, so need an even number of rows.
    rows = number('height', 50, 8, 160),
    height = topologyId === 'square' || rows % 2 === 0 ? rows : rows + 1,
    seen = given('seen');

  return {
    topologyId,
    width,
    height,
    seed: number('seed', 1, 0, 2 ** 31 - 1),
    seen: seen === null ? 1 : Math.min(1, Math.max(0, seen)),
    // Every unit type laid out about the middle, rather than the seeded cities and units.
    gallery: query.get('gallery') === '1',
    // Every special laid out about the middle, rather than the seeded cities and units.
    specials: query.get('specials') === '1',
    // A square's improvements laid out about the middle: fortresses, airbases, mines and farms, some with roads.
    improvements: query.get('improvements') === '1',
    // Each shape a game's plugin's natural wonder is drawn as laid out about the middle, as the specials are.
    naturalWonders: query.get('naturalWonders') === '1',
    // The sets of models loaded, by their manifests' addresses, comma separated, as a game's are.
    models: (query.get('models') ?? '')
      .split(',')
      .map((url) => url.trim())
      .filter((url) => url !== ''),
    // The grid's lines drawn, as the option draws them in a game.
    lines: query.get('lines') === '1',
    // What each square yields shown, as `y` shows it in a game.
    yields: query.get('yields') === '1',
    // The names of the world's larger ranges, rivers, forests, deserts and seas written along them (#2124), as a game
    //  whose map has landmarks writes theirs; `n` hides and shows them.
    landmarks: query.get('landmarks') === '1',
    // A world with edges all round (#2354), rather than one that goes round.
    edges: query.get('edges') === '1',
    // No ice at the poles, so what's at an edge of the world can be seen over ordinary country.
    temperate: query.get('temperate') === '1',
    // The camera's distance, if one was kept: the 3D map keeps it within its own range.
    distance: given('distance'),
    x: number('x', Math.floor(width / 2), 0, width - 1),
    y: number('y', Math.floor(height / 2), 0, height - 1),
  };
};

export default pageOptions;
