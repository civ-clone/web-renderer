import { Element, s } from '@dom111/element';
import { GameDifficulty, Yield } from '@civ-clone/ui-protocol/types';
import { difficultyName } from '@civ-clone/ui-client/lib/difficulty';
import { t } from 'i18next';
import yearLabel from '@civ-clone/ui-client/lib/yearLabel';

export class GameDetails extends Element {
  #difficulty: GameDifficulty | null;
  #turn: Yield;
  #year: Yield;
  #yearsPerTurn: number | null;

  constructor(
    element: HTMLElement,
    turn: Yield,
    year: Yield,
    difficulty: GameDifficulty | null = null,
    // What the worker says of a game whose turns are parts of a year (`GameData.yearsPerTurn`).
    yearsPerTurn: number | null = null
  ) {
    super(element);

    this.#difficulty = difficulty;
    this.#turn = turn;
    this.#year = year;
    this.#yearsPerTurn = yearsPerTurn;
  }

  build(): void {
    this.empty();

    this.append(
      s(
        `<h3><span class="year">${this.year()}</span><span class="turn">${t(
          'GameDetails.turn',
          {
            turn: this.#turn.value,
          }
        )}</span></h3>`
      )
    );

    if (this.#difficulty) {
      const difficulty = document.createElement('p');

      difficulty.className = 'difficulty';
      // As text: a level's name is a translation, not markup.
      difficulty.textContent = t('GameDetails.difficulty', {
        difficulty: difficultyName(this.#difficulty.difficulty._),
      });

      this.append(difficulty);
    }
  }

  year(year = this.#year.value): string {
    return yearLabel(year, this.#yearsPerTurn);
  }
}

export default GameDetails;
