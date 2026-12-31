import { gameLacks } from './gameLacks';
import gameKeys from './gameKeys';
import reportEntries, { ReportEntry } from './reportEntries';

// What the Game menu offers (#808), as data (#2184): an interface words it, lays it out, and carries out what's chosen.

/** Something the Game menu asks of the interface. */
export type GameMenuCommand =
  | { do: 'saveGame' }
  // An autosave (#653) or a file, its seats shown first, to reassign (#608).
  | { do: 'loadGame' }
  | { do: 'openOptions' }
  | { do: 'openReport'; report: string }
  | { do: 'openSpaceship' }
  | { do: 'findCity' }
  | { do: 'openHowToPlay' }
  // Ends the game with your score (#176).
  | { do: 'retire' }
  // Leaves the game for the main menu (#362).
  | { do: 'quit' };

export type GameMenuEntry = {
  /** The translation key of its name. */
  label: string;
  /** The key that does the same, as the player presses it (`F1`, `Shift+S`), or null. */
  key: string | null;
  /** The translation key of the question to ask first, under its name, where there's one to ask. */
  confirm?: string;
  /** One that ends the game. */
  danger?: boolean;
  command: GameMenuCommand;
};

export type GameMenuGroup = 'game' | 'reports' | 'reference' | 'end';

/** A row of the Game menu: what it says, what choosing it does, and for a menu that shows them, its key and warning. */
export interface GameMenuItem {
  label: string;
  action: () => void;
  /** The key that does the same, as the player presses it (`F1`, `Shift+S`), or nothing. */
  key?: string | null;
  /** One that ends the game. */
  danger?: boolean;
}

/** What the Game menu offers, worked out as it opens, as the cheats can be turned on mid-game. */
export type GameMenuRows = {
  game: GameMenuItem[];
  reports: GameMenuItem[];
  reference: GameMenuItem[];
  cheats: GameMenuItem[];
  // The rows that end the game.
  end: GameMenuItem[];
};

/** How the game stands as the menu opens. */
export type GameMenuState = {
  /** Whether the whole map is being watched, which is nobody's game: no civilization's own reports then. */
  nobodys: boolean;
  /** Whether the game is other people's too (#162, #2128): Retire, which ends it for everyone, isn't offered. */
  shared?: boolean;
  /** Whether it is a campaign's chapter, which retiring loses, with no score to see and no playing on. */
  chapter?: boolean;
  /** Whether the player has a spaceship. */
  spaceship: boolean;
};

// The reports in `group`, as registered (#166): the built-in ones and a game's plugins'.
const reportsIn = (
  group: ReportEntry['group'],
  nobodys: boolean
): GameMenuEntry[] =>
  reportEntries
    .entries()
    .filter(
      ([, { everyones, group: listedIn, needs }]) =>
        listedIn === group &&
        (everyones === true || !nobodys) &&
        // Not one about what this game has none of (#2353).
        !gameLacks(needs)
    )
    .map(([report, { label, key }]) => ({
      label,
      key: key ?? null,
      command: { do: 'openReport', report },
    }));

/** What the menu offers now, each group in order. */
export const gameMenuEntries = ({
  nobodys,
  shared = false,
  chapter = false,
  spaceship,
}: GameMenuState): Record<GameMenuGroup, GameMenuEntry[]> => ({
  game: [
    {
      label: 'GameMenu.save-game',
      key: `Shift+${gameKeys.saveGame}`,
      command: { do: 'saveGame' },
    },
    {
      label: 'GameMenu.load-game',
      key: null,
      confirm: 'GameMenu.load-game-confirm',
      command: { do: 'loadGame' },
    },
    {
      label: 'GameMenu.options',
      key: null,
      command: { do: 'openOptions' },
    },
  ],
  reports: [
    ...reportsIn('reports', nobodys),
    // Once there is one (M2e): under Civ2's rules the Launch orb comes only once it can go.
    ...(spaceship && !nobodys
      ? [
          {
            label: 'GameMenu.spaceship',
            key: null,
            command: { do: 'openSpaceship' } as const,
          },
        ]
      : []),
  ],
  reference: [
    {
      label: 'GameMenu.find-city',
      key: gameKeys.findCity,
      command: { do: 'findCity' },
    },
    ...reportsIn('reference', nobodys),
    {
      label: 'HowToPlay.title',
      key: null,
      command: { do: 'openHowToPlay' },
    },
  ],
  end: [
    // Retiring ends the game for everyone in it, so it isn't one player's to do in a game that is other people's too.
    ...(shared
      ? []
      : [
          {
            label: 'GameMenu.retire',
            key: null,
            confirm: chapter
              ? 'Campaigns.retire-confirm'
              : 'GameMenu.retire-confirm',
            danger: true,
            command: { do: 'retire' } as const,
          },
        ]),
    {
      label: 'GameMenu.quit',
      key: null,
      confirm: 'GameMenu.quit-confirm',
      danger: true,
      command: { do: 'quit' },
    },
  ],
});

export default gameMenuEntries;
