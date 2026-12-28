// The maths behind moving around the map (#14): whether a tile is far enough
// inside the view that selecting a unit on it leaves the map where it is, and
// how fast a drag was going when it was let go. And where the view stops when
// it is locked to the poles (#13). And that a press on the map is the map's
// until it is let go, wherever that is, while one that started elsewhere
// isn't a click on it (#490), with the real `GamePortal` under linkedom. And
// that a map let go mid-drag glides on, but not for a player who has asked
// their system for less motion (#856). And, as the 3D map's camera copies them
// (#1189): that a press that becomes a drag is no long press, that one that
// barely moves is still a click, that one the browser takes comes to nothing,
// and how far a map let go mid-drag glides.

// Must stay first: `GamePortal` reaches windows that read `document.body` as
//  they load.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';

import GamePortal from '@civ-clone/ui-game/GamePortal';
import World from '@civ-clone/ui-client/lib/World';
import { mapMenus } from '@civ-clone/ui-client/lib/mapMenus';
import {
  clampOrigin,
  isWithinView,
  wrappedDelta,
} from '@civ-clone/ui-map/lib/viewport';
import { releaseVelocity } from '@civ-clone/ui-widgets/lib/drag';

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

expect('no step to itself', wrappedDelta(5, 5, 80), 0);
expect('a step forward', wrappedDelta(5, 8, 80), 3);
expect('a step back', wrappedDelta(8, 5, 80), -3);
expect('forward across the seam', wrappedDelta(78, 1, 80), 3);
expect('back across the seam', wrappedDelta(1, 78, 80), -3);
expect('half way is forward', wrappedDelta(0, 40, 80), 40);

// 21 tiles across puts 10 either side of the centre, and the old test was
// `|delta| < 10`, which a margin of 0 has to keep.
expect('centre is in view', isWithinView(40, 40, 21, 80), true);
expect('last whole tile is in view', isWithinView(49, 40, 21, 80), true);
expect('edge tile is not', isWithinView(50, 40, 21, 80), false);
expect('left edge wraps', isWithinView(71, 0, 21, 80), true);
expect('past the left edge wraps', isWithinView(70, 0, 21, 80), false);
expect('a margin pulls the edge in', isWithinView(48, 40, 21, 80, 2), false);
expect('inside the margin is fine', isWithinView(47, 40, 21, 80, 2), true);
expect('the whole world is in view', isWithinView(70, 0, 80, 80, 5), true);
expect(
  'a huge margin keeps the centre',
  isWithinView(40, 40, 21, 80, 99),
  true
);
expect('a huge margin keeps only it', isWithinView(41, 40, 21, 80, 99), false);

expect('one sample is still', releaseVelocity([{ x: 0, y: 0, time: 0 }], 0), {
  x: 0,
  y: 0,
});
expect(
  'a steady drag',
  releaseVelocity(
    [
      { x: 0, y: 0, time: 0 },
      { x: 10, y: -5, time: 10 },
      { x: 20, y: -10, time: 20 },
    ],
    20
  ),
  { x: 1, y: -0.5 }
);
expect(
  'a drag that stopped before it was let go',
  releaseVelocity(
    [
      { x: 0, y: 0, time: 0 },
      { x: 50, y: 0, time: 10 },
    ],
    500
  ),
  { x: 0, y: 0 }
);
expect(
  'only the tail counts',
  releaseVelocity(
    [
      { x: 0, y: 0, time: 0 },
      { x: 500, y: 0, time: 100 },
      { x: 510, y: 0, time: 200 },
      { x: 520, y: 0, time: 210 },
    ],
    210
  ),
  { x: 1, y: 0 }
);

// A 60-row world of 32px tiles is 1920px tall; a 963px canvas on it.
expect('a view in the middle is left alone', clampOrigin(500, 963, 1920), 500);
expect('a view past the top stops at it', clampOrigin(-40, 963, 1920), 0);
expect('a view past the bottom stops at it', clampOrigin(1500, 963, 1920), 957);
expect(
  'a world shorter than the view is centred',
  clampOrigin(0, 963, 640),
  -161
);

// A press on the map, and where it is let go.

// linkedom has no canvas context: one that draws nothing.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () =>
  new Proxy({} as { [key: string]: unknown }, {
    get: (target, key: string) => (key in target ? target[key] : () => {}),
    set: (target, key: string, value) => {
      target[key] = value;

      return true;
    },
  });

// Where the portal asked about, which is in the viewport's coordinates, not the page's (#765).
const pointsAskedAbout: number[][] = [];

(document as any).elementFromPoint = (x: number, y: number) => {
  pointsAskedAbout.push([x, y]);

  return null;
};

const tiles: any[] = [];

for (let x = 0; x < 8; x++) {
  for (let y = 0; y < 8; y++) {
    tiles.push({ x, y, yields: [], units: [], improvements: [], city: null });
  }
}

const canvas = document.createElement('canvas') as HTMLCanvasElement,
  captured: number[] = [],
  clicked: string[] = [];

canvas.width = 128;
canvas.height = 128;
canvas.setPointerCapture = (pointerId: number) => captured.push(pointerId);

const portal = new GamePortal(
  new World({ width: 8, height: 8, tiles } as any),
  {} as any,
  canvas,
  { playerId: 'Player-1', scale: 1, tileSize: { width: 16, height: 16 } }
);

portal.on('tile-clicked', (x: number, y: number) => clicked.push(`${x},${y}`));

// linkedom has no `PointerEvent`: an event with what the portal reads, at `time` ms, if when it came matters.
const pointer = (
  type: string,
  x: number,
  y: number,
  scrolled: number = 0,
  time: number | null = null
): void => {
  const event = new Event(type, { cancelable: true });

  Object.entries({
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: y,
    isPrimary: true,
    offsetX: x,
    offsetY: y,
    pageX: x,
    pageY: y + scrolled,
    pointerId: 7,
    x,
    y,
    ...(time === null ? {} : { timeStamp: time }),
  }).forEach(([key, value]) => Object.defineProperty(event, key, { value }));

  canvas.dispatchEvent(event);
};

pointer('pointerdown', 40, 40);

expect(
  'a press on the map holds the pointer at once, before it moves far enough to drag',
  captured,
  [7]
);

pointer('pointerup', 40, 40);

expect('let go where it was pressed, it is a click', clicked.length, 1);

// A tap on a page scrolled under a phone's address bar: what's under it is looked for where the finger is on the screen.
pointsAskedAbout.length = 0;
pointer('pointerdown', 40, 40);
pointer('pointerup', 40, 40, 60);

expect(
  'a release asks what is under the pointer on the screen, not on the page',
  pointsAskedAbout,
  [[40, 40]]
);

clicked.length = 1;

pointer('pointerup', 40, 40);

expect(
  'one let go on the map that was pressed somewhere else is not',
  clicked.length,
  1
);

// A fling: pressed, dragged and let go. The map glides on, a frame at a time, unless less motion is asked for.
let frames = 0,
  lessMotion = false;

(window as any).requestAnimationFrame = () => ++frames;
(window as any).cancelAnimationFrame = () => {};
(window as any).matchMedia = (query: string) => ({
  matches: lessMotion && query === '(prefers-reduced-motion: reduce)',
});

const fling = (): number => {
  const before = frames;

  pointer('pointerdown', 40, 40);
  pointer('pointermove', 60, 40);
  pointer('pointermove', 90, 40);
  pointer('pointerup', 90, 40);

  return frames - before;
};

expect('a map let go mid-drag glides on', fling(), 1);

lessMotion = true;

expect(
  'but stops where it is let go when less motion is asked for',
  fling(),
  0
);

lessMotion = false;

// What a press comes to (#1189), with the portal's timers and frames run by hand: how far the map moved each time, the
//  clicks, and the menus a long press opened.
const timers = new Map<number, { run: () => void; delay: number }>(),
  moves: number[][] = [],
  opened: string[] = [],
  scrollBy = portal.scrollBy.bind(portal),
  menus = mapMenus.current() as any,
  unitMenu = menus.unitMenu,
  ownSetTimeout = window.setTimeout,
  ownClearTimeout = window.clearTimeout;

let timerIds = 0,
  frame: ((now: number) => void) | null = null;

(window as any).setTimeout = (run: () => void, delay: number): number => {
  timers.set(++timerIds, { run, delay });

  return timerIds;
};
(window as any).clearTimeout = (id: number) => timers.delete(id);
(window as any).requestAnimationFrame = (
  callback: (now: number) => void
): number => {
  frame = callback;

  return ++frames;
};
(window as any).cancelAnimationFrame = () => {
  frame = null;
};
portal.scrollBy = (x: number, y: number) => {
  moves.push([x, y].map((moved) => Math.round(moved * 100) / 100));
  scrollBy(x, y);
};
menus.unitMenu = (
  launcher: object,
  x: number,
  y: number,
  { id }: { id: string }
) => opened.push(`${id} ${x},${y}`);

// `press`, then the 350 ms a long press takes, then the pointer let go at `x`, `y`: what came of it.
const cameTo = (press: () => void, x: number, y: number) => {
  [clicked, moves, opened].forEach((list) => list.splice(0));
  timers.clear();
  press();

  [...timers].forEach(([id, { run, delay }]) => {
    if (delay === 350) {
      timers.delete(id);
      run();
    }
  });

  pointer('pointerup', x, y);

  return { clicks: clicked.length, moves: [...moves], opened: [...opened] };
};

portal.setActiveUnit({ id: 'Unit-1' } as any);

expect(
  "a press held still opens the active unit's menu, and isn't a click",
  cameTo(() => pointer('pointerdown', 40, 40), 40, 40),
  { clicks: 0, moves: [], opened: ['Unit-1 40,40'] }
);

expect(
  'one held with a wobble under 8 px does too',
  cameTo(
    () => {
      pointer('pointerdown', 40, 40);
      pointer('pointermove', 45, 45);
    },
    45,
    45
  ),
  { clicks: 0, moves: [], opened: ['Unit-1 40,40'] }
);

expect(
  'one that has become a drag never opens it, however long it is held',
  cameTo(
    () => {
      pointer('pointerdown', 40, 40);
      pointer('pointermove', 60, 50);
    },
    60,
    50
  ),
  { clicks: 0, moves: [[-20, -10]], opened: [] }
);

expect(
  'one the browser takes opens nothing, and neither moves the map nor clicks after',
  cameTo(
    () => {
      pointer('pointerdown', 40, 40);
      pointer('pointercancel', 40, 40);
      pointer('pointermove', 70, 40);
    },
    70,
    40
  ),
  { clicks: 0, moves: [], opened: [] }
);

expect(
  'nor does a drag the browser takes glide on',
  cameTo(
    () => {
      frame = null;
      pointer('pointerdown', 40, 40);
      pointer('pointermove', 60, 40);
      pointer('pointermove', 90, 40);
      pointer('pointercancel', 90, 40);
    },
    90,
    40
  ).moves.concat([[frame === null ? 0 : 1]]),
  [[-20, 0], [-30, 0], [0]]
);

portal.setActiveUnit(null);

expect(
  'a press that moves under 8 px and is let go clicks, and leaves the map where it was',
  cameTo(
    () => {
      pointer('pointerdown', 40, 40);
      pointer('pointermove', 45, 45);
    },
    45,
    45
  ),
  { clicks: 1, moves: [], opened: [] }
);

expect(
  'one that moves 8 px is a drag, and no click',
  cameTo(
    () => {
      pointer('pointerdown', 40, 40);
      pointer('pointermove', 48, 40);
    },
    48,
    40
  ),
  { clicks: 0, moves: [[-8, 0]], opened: [] }
);

// 50 px in 20 ms, let go 10 ms later: 2.5 px a ms, so 40 px in the glide's first 16 ms frame, and 0.92 of that in the
//  next. The frame after is twice as long, and goes further for it.
pointer('pointerdown', 40, 40, 0, 1000);
pointer('pointermove', 60, 40, 0, 1010);
pointer('pointermove', 90, 40, 0, 1020);
moves.length = 0;
pointer('pointerup', 90, 40, 0, 1030);

[2000, 2016, 2048].forEach((now) => {
  const next = frame;

  frame = null;
  next?.(now);
});

expect(
  'a map let go mid-drag glides on as fast as it was dragged, slowing as it goes',
  moves,
  [
    [-40, 0],
    [-36.8, 0],
    [-67.71, 0],
  ]
);

pointer('pointerdown', 40, 40);

expect('and is caught by a press, where it is', frame, null);

pointer('pointercancel', 40, 40);

portal.scrollBy = scrollBy;
menus.unitMenu = unitMenu;
window.setTimeout = ownSetTimeout;
window.clearTimeout = ownClearTimeout;

if (failures.length) {
  console.error(`FAIL map navigation\n  ${failures.join('\n  ')}`);

  process.exit(1);
}

console.log(`PASS map navigation (${checks} checks)`);

// The long-press timer and the portal's own.
process.exit(0);
