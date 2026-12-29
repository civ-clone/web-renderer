// The options a player can choose (#2183): what each can be, what it is until they choose, and where Options shows it. An
//  interface builds its screen from these, and the game takes its defaults from them. Kept by `GameOptionsRegistry`,
//  under the names here.
//
// The zoom, the interface and the theme aren't here, as what they can be depends on the art and the interfaces the page
//  has: the screen (`optionScreen`) only says where they go.

import {
  COLOURS,
  MAP_CHOICES,
  QUALITIES,
  UNIT_SIZES,
  WALK_SPEEDS,
} from './map3dOptions';
import { AUTOSAVE_CHOICES } from './browserSaves';
import { hasFeature } from '@civ-clone/ui-platform/lib/interfaceMode';
import { hasLandmarks } from './landmarks';
import { hasTileMarks } from './tileMarks';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { map3dOptionsApply } from './map3dChoice';

type Shared<T> = {
  /** Its label's key, in `GameOptions`. */
  label: string;
  /** What it is until the player chooses. */
  initial: T;
  /** Whether it does anything as things stand: one that doesn't isn't shown. */
  offered: () => boolean;
};

/** On or off. */
export type FlagOption = Shared<boolean> & { kind: 'flag' };

/** One of a few: `choiceLabels` is the key their labels are under, in `GameOptions`. */
export type ChoiceOption = Shared<string> & {
  kind: 'choice';
  choices: readonly string[];
  choiceLabels: string;
};

/** A number from `min` to `max`, in steps of `step`. */
export type NumberOption = Shared<number> & {
  kind: 'number';
  min: number;
  max: number;
  step: number;
};

export type GameOption = FlagOption | ChoiceOption | NumberOption;

const always = (): boolean => true,
  flag = (
    label: string,
    initial: boolean,
    offered: () => boolean = always
  ): FlagOption => ({ kind: 'flag', label, initial, offered }),
  choice = (
    label: string,
    choices: readonly string[],
    initial: string,
    offered: () => boolean = always
  ): ChoiceOption => ({
    kind: 'choice',
    label,
    choices,
    choiceLabels: `${label}-choice`,
    initial,
    offered,
  }),
  number = (
    label: string,
    { min, max, step }: { min: number; max: number; step: number },
    initial: number,
    offered: () => boolean = always
  ): NumberOption => ({
    kind: 'number',
    label,
    min,
    max,
    step,
    initial,
    offered,
  });

export const gameOptions = {
  autoEndOfTurn: flag('auto-end-turn', true),
  // The game's help as it plays (#1295), each tip once a game: see `GameTips`.
  showHelp: flag('show-help', true),
  // As a new game starts, and then every 5 turns (#653).
  autosave: choice('autosave', AUTOSAVE_CHOICES, '5'),
  // Which map games are drawn on: 2D or 3D. See `MAP_OPTION`. Whether the browser can draw the 3D map is the page's to
  //  ask (`hasWebGL2`), and one that can't isn't shown this unless 3D is chosen already.
  map: choice('map', MAP_CHOICES, '2d'),
  // How many tiles from the map's edge the unit awaiting orders can be before the map moves to it.
  unitEdgeMargin: number('unit-edge-margin', { min: 0, max: 10, step: 1 }, 2),
  lockVerticalEdges: flag('lock-vertical-edges', false),
  // How the unit awaiting orders is marked (#753): the theme's way, or one of the three for every theme. See
  //  `unitMarkerMode`.
  unitMarker: choice(
    'unit-marker',
    ['theme', 'blink', 'ring', 'both'],
    'theme'
  ),
  // Whether every mark a game's plugins put on a tile has its icon, in a game that has any. See `tileIcons`.
  tileIcons: flag('tile-icons', false, hasTileMarks),
  // Whether the landmarks' names are written on the map (#2124), in a game whose map has any. See `landmarkNames`.
  landmarkNames: flag('landmark-names', true, hasLandmarks),
  // The tooltip for the tile under the mouse (#748), where the interface has it.
  squareTooltips: flag('square-tooltips', true, () =>
    hasFeature('squareTooltips')
  ),
  // The 3D map's own, each described with its name in `map3dOptions`: its units' size and how they move, how much it
  //  draws, in what colours, and whether it draws its grid's lines.
  map3dUnitSize: number('unit-size', UNIT_SIZES, 1, map3dOptionsApply),
  map3dWalks: choice('walks', WALK_SPEEDS, 'normal', map3dOptionsApply),
  map3dRivalsWalk: flag('rivals-walk', true, map3dOptionsApply),
  map3dQuality: choice('quality', QUALITIES, 'high', map3dOptionsApply),
  map3dColours: choice('colours', COLOURS, 'neutral', map3dOptionsApply),
  map3dGrid: flag('grid-lines', false, map3dOptionsApply),
  map3dUnitBases: flag('unit-bases', true, map3dOptionsApply),
  // The interface's colours (#706): `system` follows the browser or the system, and keeps following it.
  colourScheme: choice('colour-scheme', ['system', 'light', 'dark'], 'system'),
  // Civilization's music, with an ASOUND.CVL imported (#126): on, and its volume. See `soundGain`.
  sound: flag('sound', true),
  soundVolume: number('sound-volume', { min: 0, max: 100, step: 5 }, 70),
};

export type GameOptionId = keyof typeof gameOptions;

/** What Options shows that isn't declared here: the page says what each can be. */
export type PageOptionId = 'zoom' | 'interface' | 'uiTheme' | 'library';

/** Options' tabs, and what's on each, in order. A tab with nothing offered isn't shown. */
export const optionScreen: readonly {
  id: string;
  options: readonly (GameOptionId | PageOptionId)[];
}[] = [
  { id: 'game', options: ['autoEndOfTurn', 'showHelp', 'autosave'] },
  {
    id: 'map',
    options: [
      'map',
      'zoom',
      'unitEdgeMargin',
      'lockVerticalEdges',
      'unitMarker',
      'tileIcons',
      'landmarkNames',
      'squareTooltips',
    ],
  },
  {
    id: 'map3d',
    options: [
      'map3dUnitSize',
      'map3dUnitBases',
      'map3dWalks',
      'map3dRivalsWalk',
      'map3dQuality',
      'map3dColours',
      'map3dGrid',
    ],
  },
  { id: 'interface', options: ['interface', 'uiTheme', 'colourScheme'] },
  { id: 'sound', options: ['sound', 'soundVolume'] },
  { id: 'art-and-sound', options: ['library'] },
];

/** What each option is until the player chooses, by name. */
export const optionDefaults = (): {
  [key: string]: boolean | string | number;
} =>
  Object.fromEntries(
    Object.entries(gameOptions).map(([id, { initial }]) => [id, initial])
  );

/** What `value` stands for as `option`: the nearest it can be, for a number, or what it starts as for anything else. */
export const optionValueFor = <T extends GameOption>(
  option: T,
  value: unknown
): T['initial'] => {
  const known: GameOption = option;

  switch (known.kind) {
    case 'flag':
      return typeof value === 'boolean' ? value : known.initial;

    case 'choice':
      return typeof value === 'string' && known.choices.includes(value)
        ? value
        : known.initial;

    case 'number': {
      const { initial, max, min, step } = known;

      return typeof value === 'number' && Number.isFinite(value)
        ? Math.min(
            max,
            Math.max(min, min + Math.round((value - min) / step) * step)
          )
        : initial;
    }
  }
};

/** What the option is now. */
export const optionValue = <Id extends GameOptionId>(
  id: Id,
  kept: Pick<typeof options, 'get'> = options
): (typeof gameOptions)[Id]['initial'] =>
  optionValueFor(gameOptions[id], kept.get(id, gameOptions[id].initial));

export default gameOptions;
