import DataObject from '@civ-clone/core-data-object/DataObject';
import { GameChapter } from '@civ-clone/ui-protocol/lib/campaign';
import GameDifficulty from '@civ-clone/core-difficulty/GameDifficulty';
import Player from '@civ-clone/core-player/Player';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import Year from '@civ-clone/core-game-year/Year';

// What a poor start was given as the game was set up (#1781): a second Settlers, and the advances by class name.
export type StartHelp = { settlers: boolean; advances: string[] };

export class TransferObject extends DataObject {
  #difficulty: GameDifficulty | null;
  #player: Player;
  #turn: Turn;
  #year: Year;
  #uiPackages: string[];
  #startHelp: StartHelp | null;
  #shared: boolean;
  #yearsPerTurn: number | null;
  #campaign: GameChapter | null;

  constructor(
    player: Player,
    turn: Turn,
    year: Year,
    difficulty: GameDifficulty | null = null,
    // The UI packages the game has (#1823), whose page parts the page starts.
    uiPackages: string[] = [],
    // What the player's poor start was given (#1781), which the welcome says.
    startHelp: StartHelp | null = null,
    // Whether the game is other people's too (#162, #2128): what ends it for everyone isn't this player's to do.
    shared: boolean = false,
    // How many years a turn is, where it is part of a year (`partYearsPerTurn`), for the page to tell a year's turns
    //  apart by.
    yearsPerTurn: number | null = null,
    // Which chapter of a campaign it is, if it is one, which was introduced before it was started.
    campaign: GameChapter | null = null
  ) {
    super();

    this.#difficulty = difficulty;
    this.#player = player;
    this.#turn = turn;
    this.#year = year;
    this.#uiPackages = [...uiPackages];
    this.#startHelp = startHelp;
    this.#shared = shared;
    this.#yearsPerTurn = yearsPerTurn;
    this.#campaign = campaign;

    this.addKey('difficulty', 'player', 'turn', 'year');

    // Sent only when there are some, so a game with none sends what it always has.
    if (this.#uiPackages.length > 0) {
      this.addKey('uiPackages');
    }

    // Likewise, only for a start that was helped.
    if (this.#startHelp !== null) {
      this.addKey('startHelp');
    }

    // And only for a game that is other people's too.
    if (this.#shared) {
      this.addKey('shared');
    }

    // Likewise, only for a game whose turns are parts of a year.
    if (this.#yearsPerTurn !== null) {
      this.addKey('yearsPerTurn');
    }

    // Likewise, only for a campaign's chapter.
    if (this.#campaign !== null) {
      this.addKey('campaign');
    }
  }

  campaign(): GameChapter | null {
    return this.#campaign === null ? null : { ...this.#campaign };
  }

  shared(): boolean {
    return this.#shared;
  }

  difficulty(): GameDifficulty | null {
    return this.#difficulty;
  }

  player() {
    return this.#player;
  }

  startHelp(): StartHelp | null {
    return this.#startHelp;
  }

  turn(): Turn {
    return this.#turn;
  }

  uiPackages(): string[] {
    return [...this.#uiPackages];
  }

  year(): Year {
    return this.#year;
  }

  yearsPerTurn(): number | null {
    return this.#yearsPerTurn;
  }
}

export default TransferObject;
