// The interface's icons drawn in code (#1463, `drawnIcons.ts`): while a game is on the 3D map, every yield's icon in
//  every screen is the one drawn for that map, in place of the theme's or the game's own sprite; and the art's own
//  again on the 2D map. The asset store keeps each drawing by a key of its own, makes its picture at the size it's
//  shown at, and marks its URL so a stylesheet shows it smoothed.

// Must stay first: `AssetStore` opens its database as it loads, and `Window` reads `document.body`.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  DRAWN_MARK,
  DRAWN_SIZE,
  assetStore,
} from '@civ-clone/ui-assets/AssetStore';
import {
  drawnSpriteImage,
  drawnSpriteKey,
  interfaceSprite,
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import useDrawnArt, {
  drawnInterfaceSprites,
  drawnKey,
} from '@civ-clone/ui-game/lib/drawnArt';
import { CORRUPTION_SPRITE } from '@civ-clone/ui-assets/components/lib/corruptionIcon';
import {
  DRAWN_ICONS,
  drawnIconNames,
} from '@civ-clone/ui-client/lib/drawnIcons';
import { imageSize } from '@civ-clone/ui-assets/lib/imageSize';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';
import { orderMarks } from '@civ-clone/ui-assets/lib/unitActionIcon';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL drawn-art: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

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

// A canvas that says how big it was made and whether anything was drawn on it: linkedom's draws nothing.
const canvases: { width: number; height: number; strokes: number }[] = [],
  createElement = document.createElement.bind(document);

(document as any).createElement = (name: string) => {
  if (name !== 'canvas') {
    return createElement(name);
  }

  const canvas = {
    width: 0,
    height: 0,
    strokes: 0,
    getContext: () =>
      new Proxy(
        {
          createLinearGradient: () => ({ addColorStop: () => {} }),
          stroke: () => {
            canvas.strokes++;
          },
        } as { [name: string]: unknown },
        {
          get: (target, property: string) => target[property] ?? (() => {}),
          set: () => true,
        }
      ),
    toDataURL: () => `png ${canvas.width}x${canvas.height}`,
  };

  canvases.push(canvas);

  return canvas;
};

(async () => {
  const before = [
    interfaceSpriteKey('city/food'),
    interfaceSpriteKey('city/people_content_m'),
  ];

  expect(
    'what’s drawn in code: each group of yields’ icon, corruption’s, the status bar’s suns and the Heal order’s cross, each kept by a key that says which drawings they are',
    [
      drawnInterfaceSprites(),
      drawnInterfaceSprites().every(([, drawing]) =>
        drawnIconNames().includes(drawing)
      ),
      drawnKey('Food'),
    ],
    [
      [
        ['city/food', 'Food'],
        ['city/production', 'Production'],
        ['city/trade', 'Trade'],
        ['city/gold', 'Gold'],
        ['city/luxury', 'Luxuries'],
        ['city/pollution', 'Pollution'],
        ['city/bulb', 'Research'],
        ['city/sad', 'Unhappiness'],
        [CORRUPTION_SPRITE, 'Corruption'],
        ['status/pollution_0', 'Sun0'],
        ['status/pollution_25', 'Sun25'],
        ['status/pollution_50', 'Sun50'],
        ['status/pollution_75', 'Sun75'],
        ['order/heal', 'OrderHeal'],
      ],
      true,
      `drawn/${DRAWN_ICONS}/Food`,
    ]
  );

  expect(
    'on the 2D map, nothing is drawn in code: each sprite is the art’s own, and corruption has none',
    [
      drawnSpriteKey('city/food'),
      drawnSpriteKey(CORRUPTION_SPRITE),
      drawnSpriteImage('city/food'),
      await assetStore.has(drawnKey('Food')),
    ],
    [null, null, null, false]
  );

  useDrawnArt(true);

  const kept = drawnSpriteImage('city/production'),
    made = canvases.length;

  expect(
    'on the 3D map, every yield’s sprite is its drawing, whatever the art, and corruption, the status bar’s suns and the Heal order’s cross have one; a sprite with no drawing is the art’s own; each is there at once, drawn, at the size it’s kept',
    [
      interfaceSprite('city/food').key,
      interfaceSpriteKey('city/bulb'),
      drawnSpriteKey(CORRUPTION_SPRITE),
      interfaceSpriteKey('status/pollution_75'),
      interfaceSpriteKey('city/people_content_m') === before[1],
      await assetStore.has(drawnKey('Food')),
      kept === null ? null : imageSize(kept),
      made,
      canvases.every(({ strokes }) => strokes > 0),
    ],
    [
      drawnKey('Food'),
      drawnKey('Research'),
      drawnKey('Corruption'),
      drawnKey('Sun75'),
      true,
      true,
      [DRAWN_SIZE, DRAWN_SIZE],
      14,
      true,
    ]
  );

  const small = await assetStore.shownAtURL(drawnKey('Food'), 14),
    again = await assetStore.shownAtURL(drawnKey('Food'), 14),
    afterTwo = canvases.length,
    large = await assetStore.shownAtURL(drawnKey('Food'), 40),
    own = await assetStore.spriteURL(drawnKey('Gold'));

  expect(
    'a drawing’s URL is of a picture made for the size it’s shown at, with px to spare and never smaller than it’s kept, made once for each size, and marked as drawn',
    [small, again, afterTwo - made, large, own, DRAWN_MARK],
    [
      `png ${DRAWN_SIZE}x${DRAWN_SIZE}#drawn`,
      `png ${DRAWN_SIZE}x${DRAWN_SIZE}#drawn`,
      1,
      'png 120x120#drawn',
      `png ${DRAWN_SIZE}x${DRAWN_SIZE}#drawn`,
      '#drawn',
    ]
  );

  // Asked for again, nothing is made again; and off, the art's own are back.
  useDrawnArt(true);

  const unchanged = canvases.length;

  useDrawnArt(false);

  expect(
    'asked for again, nothing is drawn again; on the 2D map once more, each sprite is the art’s own again and the drawings are gone',
    [
      unchanged - afterTwo,
      interfaceSpriteKey('city/food') === before[0],
      drawnSpriteKey(CORRUPTION_SPRITE),
      drawnSpriteImage('city/production'),
      await assetStore.has(drawnKey('Food')),
    ],
    [2, true, null, null, false]
  );

  // A plugin's yield drawn in code (#1463): its sprite is its drawing while the 3D map is in use, from when it's
  //  registered to when its game is left, kept by a key with its version; a drawing that isn't one is refused.
  const scope = new GameScope(),
    drew: number[] = [],
    faith = {
      icon: 'city/faith',
      order: 90,
      row: false,
      drawn: {
        version: '1',
        draw: (context: CanvasRenderingContext2D): void => {
          drew.push(1);
          context.stroke();
        },
      },
    };

  scope.register(yieldKinds, 'Faith', faith);

  const offMap = drawnSpriteKey('city/faith');

  useDrawnArt(true);

  const onMap = [
    drawnSpriteKey('city/faith'),
    await assetStore.has('drawn/plugin/Faith/1'),
    drawnSpriteImage('city/faith') === null ? null : drew.length > 0,
    drawnSpriteKey('city/food'),
  ];

  scope.dispose();

  const left = [
    drawnSpriteKey('city/faith'),
    await assetStore.has('drawn/plugin/Faith/1'),
    drawnSpriteKey('city/food'),
  ];

  // Registered during a game on the 3D map, it's drawn at once.
  const later = new GameScope();

  later.register(yieldKinds, 'Faith', {
    ...faith,
    drawn: { ...faith.drawn, version: '2' },
  });

  const registered = drawnSpriteKey('city/faith');

  later.dispose();
  useDrawnArt(false);

  // One naming a built-in drawing's sprite as its icon doesn't take it over.
  const taker = new GameScope();

  useDrawnArt(true);
  taker.register(yieldKinds, 'FixtureGold', {
    ...faith,
    icon: 'city/gold',
  });

  const gold = drawnSpriteKey('city/gold');

  taker.dispose();
  useDrawnArt(false);

  let refused = '';

  try {
    yieldKinds.register('Faith', {
      ...faith,
      drawn: { version: 'one two', draw: faith.drawn.draw },
    });
  } catch (error) {
    refused = (error as Error).message;
  }

  expect(
    'a plugin’s yield drawn in code: its sprite is its drawing on the 3D map only, kept by a key with its version, there as it’s registered and gone as its game is left; one naming a built-in drawing’s sprite doesn’t take it over; one with a version that isn’t a word is refused',
    [offMap, onMap, left, registered, gold, refused, yieldKinds.has('Faith')],
    [
      null,
      ['drawn/plugin/Faith/1', true, true, drawnKey('Food')],
      [null, false, drawnKey('Food')],
      'drawn/plugin/Faith/2',
      drawnKey('Gold'),
      "Faith's drawing must have a draw function and a version of letters, digits, dots, dashes or underscores.",
      false,
    ]
  );

  // Only what's new or changed is drawn as a plugin's drawing comes or goes (#1881): each of the others is kept, and
  //  what was made of it.
  useDrawnArt(true);
  await assetStore.shownAtURL(drawnKey('Food'), 14);

  const rebuilds = new GameScope(),
    since = (before: number): number => canvases.length - before;
  let strokes = 0;

  const yieldDrawn = (version: string) => ({
    ...faith,
    drawn: {
      version,
      draw: (context: CanvasRenderingContext2D): void => {
        strokes++;
        context.stroke();
      },
    },
  });

  let count = canvases.length;

  rebuilds.register(yieldKinds, 'Faith', yieldDrawn('3'));

  const first = [since(count), strokes];

  count = canvases.length;
  rebuilds.register(yieldKinds, 'Zeal', {
    ...yieldDrawn('1'),
    icon: 'city/zeal',
  });

  const second = [since(count), strokes];

  count = canvases.length;
  await assetStore.shownAtURL(drawnKey('Food'), 14);

  const kept2 = since(count);

  rebuilds.dispose();

  const gone = since(count);

  // Registered again under the same name and version, by another drawing: drawn afresh.
  const again2 = new GameScope();

  count = canvases.length;
  again2.register(yieldKinds, 'Faith', yieldDrawn('3'));

  const afresh = since(count);

  again2.dispose();
  useDrawnArt(false);

  expect(
    'as a plugin’s drawing comes, only it is drawn, what was made of the rest kept; as one goes, none is; and one registered again is drawn afresh',
    [first, second, kept2, gone, afresh],
    [[1, 1], [1, 2], 0, 0, 1]
  );

  // A UI package's order mark drawn in code (`OrderMark.drawn`): its sprite, `order/<name>`, is its drawing while
  //  the 3D map is in use, from when it's registered to when its game is left; the built-in `heal` keeps its own.
  const markScope = new GameScope(),
    marked: number[] = [],
    promote = {
      colours: { K: '#000000' },
      small: ['K'],
      large: ['K'],
      drawn: {
        version: '1',
        draw: (context: CanvasRenderingContext2D): void => {
          marked.push(1);
          context.stroke();
        },
      },
    };

  markScope.register(orderMarks, 'promote', promote);

  const markOffMap = drawnSpriteKey('order/promote');

  useDrawnArt(true);

  const markOnMap = [
    drawnSpriteKey('order/promote'),
    await assetStore.has('drawn/plugin-order/promote/1'),
    drawnSpriteImage('order/promote') === null ? null : marked.length > 0,
    drawnSpriteKey('order/heal'),
  ];

  // Registered while the 3D map is in use, it's drawn at once.
  markScope.register(orderMarks, 'later', {
    ...promote,
    drawn: { ...promote.drawn, version: '2' },
  });

  const markLater = drawnSpriteKey('order/later');

  markScope.dispose();

  const markLeft = [
    drawnSpriteKey('order/promote'),
    await assetStore.has('drawn/plugin-order/promote/1'),
  ];

  useDrawnArt(false);

  expect(
    'a UI package’s order mark drawn in code: its sprite is its drawing on the 3D map only, there as it’s registered and gone as its game is left, the built-in cross kept',
    [markOffMap, markOnMap, markLater, markLeft, orderMarks.has('promote')],
    [
      null,
      ['drawn/plugin-order/promote/1', true, true, drawnKey('OrderHeal')],
      'drawn/plugin-order/later/2',
      [null, false],
      false,
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL drawn-art: ${
        failures.length
      } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS drawn-art (${checks} checks)\n`);
})();
