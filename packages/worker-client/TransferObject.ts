import DataObject from '@civ-clone/core-data-object/DataObject';
import GameDifficulty from '@civ-clone/core-difficulty/GameDifficulty';
import Player from '@civ-clone/core-player/Player';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import Year from '@civ-clone/core-game-year/Year';

export class TransferObject extends DataObject {
  #difficulty: GameDifficulty | null;
  #player: Player;
  #turn: Turn;
  #year: Year;
  #uiPackages: string[];

  constructor(
    player: Player,
    turn: Turn,
    year: Year,
    difficulty: GameDifficulty | null = null,
    // The UI packages the game has (#1823), whose page parts the page starts.
    uiPackages: string[] = []
  ) {
    super();

    this.#difficulty = difficulty;
    this.#player = player;
    this.#turn = turn;
    this.#year = year;
    this.#uiPackages = [...uiPackages];

    this.addKey('difficulty', 'player', 'turn', 'uiPackages', 'year');
  }

  difficulty(): GameDifficulty | null {
    return this.#difficulty;
  }

  player() {
    return this.#player;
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
}

export default TransferObject;
