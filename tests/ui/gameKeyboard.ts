// What each key does in a game, as commands for the interface (#2183). No page is needed: `inputController` has the page
//  reading the keys and carrying the commands out.

import { PlayerAction, Tile, Unit } from '@civ-clone/ui-protocol/types';
import GameKeyboard, {
  KeyPress,
  KeyState,
} from '@civ-clone/ui-client/game/GameKeyboard';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL gameKeyboard: stopped before the end\n');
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

const tile = { x: 3, y: 4 } as Tile,
  action = (name: string) => ({ _: name } as unknown as PlayerAction),
  pressOf = (key: string, changes: Partial<KeyPress> = {}): KeyPress => ({
    key,
    typed: key,
    code: '',
    shift: false,
    modified: false,
    repeat: false,
    into: { takesEnter: false, takesText: false, nextTurn: false },
    ...changes,
  }),
  stateOf = (changes: Partial<KeyState> = {}): KeyState => ({
    picking: () => false,
    modalOpen: () => false,
    windowOpen: () => false,
    focus: () => 'page',
    nobodys: () => false,
    pressUnitKey: () => false,
    activeUnit: () => ({ id: 'unit', tile } as unknown as Unit),
    nextTurn: () => null,
    waiting: () => false,
    player: () => ({
      actions: [action('AdjustTradeRates')],
      mandatoryActions: [action('EndTurn')],
    }),
    hasFirstAction: () => true,
    ...changes,
  }),
  // What `keys` do one after another, in a word each: the commands, and whether the browser and the page get the key.
  played = (
    keys: KeyPress[],
    state: KeyState = stateOf(),
    keyboard = new GameKeyboard()
  ): string[] =>
    keys.map((press) => {
      const { commands, prevent, stop } = keyboard.press(press, state);

      return [
        commands.map((command) => command.do).join('+') || '-',
        ...(prevent ? ['prevent'] : []),
        ...(stop ? ['stop'] : []),
      ].join(' ');
    }),
  modal = stateOf({ modalOpen: () => true, windowOpen: () => true });

expect(
  'each key’s command, and whether the browser and the page still get it',
  played(
    ['F2', 'S', '/', 'Escape', 'Enter', 'Tab', 'c', 'w', 't', 'y', 'g'].map(
      (key) => pressOf(key, { shift: key === 'S' })
    )
  ),
  [
    'openReport prevent',
    'saveGame prevent',
    'findCity prevent',
    'blur',
    'endTurn prevent stop',
    'focusFirstAction prevent stop',
    'centre',
    'wait prevent stop',
    'toggleUnits',
    'toggleYields',
    'toggleGrid',
  ]
);

expect(
  'and what some of them carry',
  ['F2', 'c', 'x', ']', '\\', '+'].map(
    (key) => new GameKeyboard().press(pressOf(key), stateOf()).commands
  ),
  [
    [{ do: 'openReport', report: 'militaryReport' }],
    [{ do: 'centre', tile }],
    [{ do: 'zoom', steps: -1 }],
    [{ do: 'turnMap', by: 1 }],
    [{ do: 'turnMap', by: 'north' }],
    [{ do: 'openTradeRates', action: action('AdjustTradeRates') }],
  ]
);

expect(
  'with Ctrl, Cmd or Alt, a key is the browser’s',
  played([pressOf('F5', { modified: true }), pressOf('r', { modified: true })]),
  ['-', '-']
);

expect(
  'over a modal window, a key goes to it while the page has the focus, and otherwise only those that don’t need the map do anything',
  [
    played([pressOf('F2'), pressOf('S', { shift: true }), pressOf('z')], modal),
    played(
      [
        pressOf('F2'),
        pressOf('S', { shift: true }),
        pressOf('z'),
        pressOf('+'),
      ],
      { ...modal, focus: () => 'element' }
    ),
  ],
  [Array(3).fill('passToWindow prevent'), ['-', '-', '-', '-']]
);

expect(
  'Escape gives up choosing a tile, but not from under a modal window',
  [
    played([pressOf('Escape')], stateOf({ picking: () => true })),
    played([pressOf('Escape')], { ...modal, picking: () => true }),
  ],
  [['endPicking prevent'], ['passToWindow prevent']]
);

const asked: string[] = [];

expect(
  'a unit’s order comes before the map’s keys, in the case Shift gives it whatever Caps Lock does',
  [
    played(
      [pressOf('T'), pressOf('d', { shift: true }), pressOf('y')],
      stateOf({
        pressUnitKey: (key) => {
          asked.push(key);

          return key !== 'y';
        },
      })
    ),
    asked,
  ],
  [
    ['- prevent stop', '- prevent stop', 'toggleYields'],
    ['t', 'D', 'y'],
  ]
);

const button = (meeting: boolean, waiting: boolean) =>
    stateOf({ nextTurn: () => ({ meeting }), waiting: () => waiting }),
  onButton = {
    into: { takesEnter: true, takesText: false, nextTurn: true },
  };

expect(
  'Enter presses the Next Turn button and Shift+Enter skips; while waiting, only for talks; not into something that takes Enter, nor held down',
  [
    played(
      [
        pressOf('Enter'),
        pressOf('Enter', { shift: true }),
        pressOf('Enter', { repeat: true }),
        pressOf('Enter', onButton),
        pressOf('Enter', { ...onButton, shift: true }),
      ],
      button(false, false)
    ),
    played([pressOf('Enter')], button(false, true)),
    played([pressOf('Enter')], button(true, true)),
  ],
  [
    [
      'pressNextTurn prevent stop',
      'skipNextTurn prevent stop',
      '-',
      '-',
      'skipNextTurn prevent stop',
    ],
    ['-'],
    ['pressNextTurn prevent stop'],
  ]
);

expect(
  'without the button, Enter ends the turn only when it can be, and the game isn’t waiting',
  [
    played([pressOf('Enter')], stateOf({ waiting: () => true })),
    played(
      [pressOf('Enter')],
      stateOf({ player: () => ({ actions: [], mandatoryActions: [] }) })
    ),
  ],
  [['-'], ['-']]
);

expect(
  'watching the whole map, only the reports on everyone open, and none of their keys reload the page',
  played([pressOf('F5'), pressOf('F7')], stateOf({ nobodys: () => true })),
  ['- prevent', 'openReport prevent']
);

const zoomed = new GameKeyboard();

expect(
  'held down, a zoom key carries on only if it zoomed when first pressed, and other keys act once',
  [
    played([pressOf('z', { repeat: true })]),
    played([pressOf('z'), pressOf('z', { repeat: true })], stateOf(), zoomed),
    (zoomed.release(),
    played([pressOf('z', { repeat: true })], stateOf(), zoomed)),
    played(
      ['S', '/', '+', ']', 'g'].map((key) =>
        pressOf(key, { repeat: true, shift: key === 'S' })
      )
    ),
  ],
  [
    ['-'],
    ['zoom prevent', 'zoom prevent'],
    ['-'],
    ['- prevent', '- prevent', '- prevent', '-', '-'],
  ]
);

expect(
  'typed into a field, the map neither zooms nor turns; and a key where `[` is turns it, unless it types one of the game’s',
  [
    played(
      [pressOf('z'), pressOf(']')].map((press) => ({
        ...press,
        into: { takesEnter: true, takesText: true, nextTurn: false },
      }))
    ),
    played([
      pressOf('ü', { code: 'BracketLeft' }),
      pressOf('9', { code: 'BracketLeft' }),
    ]),
  ],
  [
    ['-', '-'],
    ['turnMap prevent', '-'],
  ]
);

const five = pressOf('%', { code: 'Digit5', shift: true }),
  six = pressOf('^', { code: 'Digit6', shift: true });

expect(
  'Shift+5 then Shift+6 turns the cheats on, with Shift pressed again between, but not another key or a save',
  [
    played([five, pressOf('Shift', { shift: true }), six]),
    played([five, pressOf('q'), six]),
    played([five, pressOf('S', { shift: true }), six]),
  ],
  [
    ['-', '-', 'enableCheats'],
    ['-', '-', '-'],
    ['-', 'saveGame prevent', '-'],
  ]
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL gameKeyboard (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS gameKeyboard (${checks} checks)\n`);
process.exit(0);
