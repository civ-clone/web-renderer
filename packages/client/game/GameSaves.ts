import { Player } from '@civ-clone/ui-protocol/types';
import Transport from '../Transport';
import { civilizationPlural } from '../lib/names';
import { t } from 'i18next';

/** The game as a save is taken of it, read each time, as the player is replaced when everything is rebuilt. */
export type SavedGame = {
  player(): Pick<Player, 'civilization'>;
  turn(): number;
  year(): number;
  /** How many years a turn is, where the worker says so (`GameData.yearsPerTurn`): a part of a year. */
  yearsPerTurn?(): number | null;
};

/** Saves the game in play (#2184): the worker writes it, under the name and with the details given here. */
export class GameSaves {
  #game: SavedGame;
  #transport: Pick<Transport, 'send'>;

  constructor(game: SavedGame, transport: Pick<Transport, 'send'>) {
    this.#game = game;
    this.#transport = transport;
  }

  /** Save Game, from the menu or Shift+S. */
  save(): void {
    this.#transport.send('save', this.#save());
  }

  /** For the person whose turn has come, who isn't at this page (#2128): theirs to be sent, named for them. */
  passOn(name: string | null): void {
    this.#passOn(name);
  }

  /**
   * For the person `player`, who is away from a game that has ended (#2347): a file of it that opens as them, to be
   * sent to them, named for them.
   */
  ended(player: string, name: string | null): void {
    this.#passOn(name, player);
  }

  #passOn(name: string | null, endedFor?: string): void {
    const save = this.#save();

    this.#transport.send('save', {
      ...save,
      ...(endedFor === undefined ? {} : { endedFor }),
      ...(name === null
        ? {}
        : {
            name: t('GameMenu.pass-on-name', {
              date: new Date().toISOString().slice(0, 10),
              name,
              turn: this.#game.turn(),
            }),
          }),
      passOn: true,
    });
  }

  /** As a turn starts (#653): a new game's first, or every few turns after. */
  autosave(kind: 'start' | 'autosave'): void {
    this.#transport.send('save', { ...this.#save(), autosave: kind });
  }

  #save() {
    const civilization = this.#game.player().civilization._,
      turn = this.#game.turn(),
      yearsPerTurn = this.#game.yearsPerTurn?.() ?? null;

    return {
      // What it's downloaded under too.
      name: t('GameMenu.save-name', {
        // Plain parts: i18next escapes interpolated values for HTML, so a localised date came through as
        //  `16&#x2F;09&#x2F;2026` and left `16x2F09x2F2026` in the file name once the punctuation was stripped.
        date: new Date().toISOString().slice(0, 10),
        player: civilizationPlural(civilization),
        turn,
      }),
      // What it's of, for the main menu's Continue to show (#749).
      details: {
        civilization,
        turn,
        year: this.#game.year(),
        // Only in a game whose turns are parts of a year, so any other's save says what it always has.
        ...(yearsPerTurn === null ? {} : { yearsPerTurn }),
      },
    };
  }
}

export default GameSaves;
