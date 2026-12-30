// The landmarks' names as the 3D map's stage draws them (#2523): those lying on the land and those raised over it each
//  their own way, by what the graphics card is asked to draw.
import './lib/dom';
import { AlwaysStencilFunc, NotEqualStencilFunc } from 'three';
import { fakeWebGL } from './lib/fakeWebGL';
import { OVER_NAMES } from '@civ-clone/ui-map-3d/markers/drawMarker';
import { createStage } from '@civ-clone/ui-map-3d/stage';
import type { NameMesh } from '@civ-clone/ui-map-3d/landmarkNames';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// Every canvas can be drawn on, as the names' sheet is.
const anything = (): unknown =>
  new Proxy({}, { get: () => () => undefined, set: () => true });

document.createElement = ((create) => (name: string) => {
  const element = create(name);

  if (name === 'canvas') {
    Object.assign(element, { getContext: anything });
  }

  return element;
})(
  document.createElement.bind(document)
) as unknown as typeof document.createElement;

// What's drawn from a list of points, by how many and from where in the list; and whether only where nothing has marked
//  the stencil, and only where something's nearer.
const drawn: string[] = [],
  // Those drawn many at once that mark the stencil, as a unit's and a city's room are.
  marking: number[] = [],
  now = { stencil: false, func: 0, ref: 0, depth: '' },
  canvas = document.createElement('canvas');

Object.assign(canvas, {
  getContext: () =>
    fakeWebGL((call, given, named) => {
      if (call === 'enable' || call === 'disable') {
        if (named(given[0]) === 'STENCIL_TEST') {
          now.stencil = call === 'enable';
        }
      } else if (call === 'stencilFunc') {
        // three.js gives its own number for the test, which is WebGL's.
        [now.func, now.ref] = given as [number, number];
      } else if (call === 'depthFunc') {
        now.depth = named(given[0]);
      } else if (call === 'drawElementsInstanced') {
        if (
          now.stencil &&
          now.func === AlwaysStencilFunc &&
          now.ref === OVER_NAMES
        ) {
          marking.push(given[1] as number);
        }
      } else if (call === 'drawElements') {
        drawn.push(
          [
            given[1],
            // Four bytes to each number of the list.
            (given[3] as number) / 4,
            now.stencil &&
            now.func === NotEqualStencilFunc &&
            now.ref === OVER_NAMES
              ? 'not over a piece'
              : 'over anything',
            now.depth === 'GREATER' ? 'where hidden' : 'where seen',
          ].join(' ')
        );
      }
    }),
  addEventListener: () => {},
  removeEventListener: () => {},
  width: 640,
  height: 480,
});

const stage = createStage(canvas, {
    period: { u: 80, v: null },
    ground: {
      columns: 80,
      rows: 50,
      spacingU: 1,
      spacingV: 1,
      wrapsV: false,
    },
  }),
  // Two letters lying on the land, and three of a name raised over it, each a piece of two triangles.
  names: NameMesh = {
    positions: new Float32Array(
      [15, 16, 17, 18, 19].flatMap((u) => [
        u,
        0,
        3,
        u + 1,
        0,
        3,
        u + 1,
        0,
        4,
        u,
        0,
        4,
      ])
    ),
    indices: new Uint32Array(
      [0, 4, 8, 12, 16].flatMap((at) => [
        at,
        at + 2,
        at + 1,
        at,
        at + 3,
        at + 2,
      ])
    ),
    locals: new Float32Array(40),
    cells: new Float32Array(
      [0, 1, 2, 3, 4].flatMap((cell) => Array(4).fill(cell))
    ),
    glyphs: ['A', 'B', 'C', 'D', 'E'],
    raisedFrom: 12,
  },
  drawnNow = (): string[] => {
    drawn.length = 0;
    stage.view(
      { focus: [17.5, 3.5], yaw: 0, pitch: Math.PI / 3, distance: 8 },
      0
    );
    stage.render();

    // Each once: what's seen from under too is drawn from either side.
    return [...new Set(drawn)].sort();
  };

stage.resize(640, 480, 1);

const without = drawnNow();

stage.setNames!(names);

const withNames = drawnNow();

stage.setNames!(null);

expect(
  'the names lying on the land are drawn over anything there, and those raised not over a unit or a city; and all of them fainter where they are hidden, but by a unit or a city',
  withNames.filter((what) => !without.includes(what)),
  [
    '12 0 over anything where seen',
    '18 12 not over a piece where seen',
    '30 0 not over a piece where hidden',
  ]
);

expect('and with no names, none are', drawnNow(), without);

// A city's room marks where it's seen, for those names to keep off, from however far off: a unit's figures aren't drawn
//  once they're too small to see.
const marksFrom = (distance: number): number => {
  marking.length = 0;
  stage.view({ focus: [17.5, 3.5], yaw: 0, pitch: Math.PI / 3, distance }, 0);
  stage.render();

  return marking.length;
};

stage.setMarker('17,3', [17.5, 0, 3.5], {
  city: {
    name: 'Ye',
    size: 3,
    colours: ['#336699', '#ffffff'],
    disorder: false,
    unnamed: true,
  },
  unit: null,
});

expect(
  'a city marks where it stands for them to keep off, near or far',
  [marksFrom(8), marksFrom(200)],
  [1, 1]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL stageNames: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS stageNames (${checks} checks)\n`);
