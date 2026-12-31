import {
  GameChapter as Chapter,
  gameChapterFrom,
} from '@civ-clone/ui-protocol/lib/campaign';

// Which chapter of a campaign this game is, where it is one: said by the page as it starts the game (the `campaign`
//  option), written into its saves beside the game (`Game#file`) and sent with its ending. A campaign's chapters can
//  share a scenario, so neither the set nor the seats would tell which it was. The worker makes nothing else of it.

export class GameChapter {
  #value: Chapter | null = null;

  value(): Chapter | null {
    return this.#value;
  }

  /** Another game's: the one given, by the page or by its save, or none. */
  restore(given?: unknown): void {
    this.#value = gameChapterFrom(given);
  }
}

export const instance: GameChapter = new GameChapter();
