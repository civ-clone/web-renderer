// How the game ends for the player (#449), moved out of `DataTransferClient`: Game → Retire and keeping playing, the
//  ending window sent whenever the game ends (or a saved game that had ended loads), our own destruction as an ending,
//  and the details the window shows. Another civilization's destruction is told in `notifications/player.ts`.

import partYearsPerTurn from '../lib/yearsPerTurn';
import { instance as gameChapterInstance } from '../lib/gameChapter';
import { instance as gameIdInstance } from '../lib/gameId';
import Advance from '@civ-clone/core-science/Advance';
import Engine from '@civ-clone/core-engine/Engine';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import Player from '@civ-clone/core-player/Player';
import endGame from '@civ-clone/core-turn-based-game/lib/endGame';
import { workerRules } from '../workerRules';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { ClientContext, Disposer, Registries } from './ClientContext';
import { TransportDisposer } from '@civ-clone/core-data-client/Transport';
import { gameOverDetails } from '../lib/gameOver';
import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import { SCENARIO_REFUSED } from '@civ-clone/ui-protocol/lib/scenario';
import { gameNeverBegan } from '../lib/unbegunGame';

export type GameEndContext = Pick<
  ClientContext,
  | 'player'
  // Which players are our own.
  | 'view'
  | 'watching'
  // What the ending window is sent on.
  | 'transport'
  // Whether we have met a player, which says whether the window names the winner.
  | 'hasMet'
  // Our Civilization Score, as `civilizationScore` sends it.
  | 'civilizationScore'
  // Each handed whole to the difficulty's level or to `endGame`.
  | 'difficulties'
  | 'gameResults'
  | 'rules'
  | 'turn'
> &
  Registries<{ playerResearches: 'getByPlayer'; year: 'value' }>;

// How the game ended, for the ending window (#176).
export const gameOver = (
  ctx: GameEndContext,
  gameResult: GameResult
): GameOverDetails => {
  const difficulty = ctx.difficulties.get();

  const chapter = gameChapterInstance.value();

  let discoveries: Advance[] = [];

  try {
    discoveries = ctx.playerResearches.getByPlayer(ctx.player()).complete();
  } catch (e) {
    // A player with no research (yet) has discovered nothing.
  }

  return {
    ...gameOverDetails(gameResult, ctx.player(), {
      difficulty: difficulty === null ? null : typeNameOf(difficulty),
      discovery:
        discoveries.length === 0
          ? null
          : typeNameOf(discoveries[discoveries.length - 1]!.sourceClass()),
      hasMet: (player: Player) => ctx.hasMet(player),
      level: workerRules().difficultyLevel(ctx.difficulties),
      score: ctx.civilizationScore(),
      year: ctx.year.value(gameResult.turn()),
      yearsPerTurn: partYearsPerTurn(ctx.year, gameResult.turn()),
    }),
    game: gameIdInstance.value(),
    ...(chapter === null ? {} : { campaign: chapter }),
  };
};

// The `retire` and `gameContinue` receivers, then the `game:over`, `game:loaded` and `player:defeated` listeners, in
//  that order.
export const registerGameEnd = (
  engine: Pick<Engine, 'on' | 'off' | 'emit'>,
  ctx: GameEndContext,
  // An observer's client (#607) is told how the game ended, but can neither retire nor keep playing.
  {
    readOnly = false,
    destroyed = (): void => {},
    ended = (): void => {},
    shared = false,
  }: {
    readOnly?: boolean;
    // Called when our civilization is destroyed and the game goes on without us (#2347), with what the page was
    //  told, to be told again if it wasn't there to hear it.
    destroyed?: (ending: GameOverDetails) => void;
    // Called with the ending of the others' game, told to somebody destroyed before it, to be told again likewise.
    ended?: (ending: GameOverDetails) => void;
    // Whether the game is other people's too: only then can it go on without us.
    shared?: boolean;
  } = {}
): Disposer => {
  const { transport } = ctx,
    disposers: TransportDisposer[] = [],
    listeners: [string, (...args: any[]) => void][] = [],
    timers: ReturnType<typeof setTimeout>[] = [],
    // Keeping playing after the ending isn't offered where it wouldn't be listened for: a watcher's, and a game that
    //  is other people's too (#2128), where it isn't one player's to say.
    over = (gameResult: GameResult): GameOverDetails => ({
      ...gameOver(ctx, gameResult),
      ...(readOnly ? { keepPlaying: false } : {}),
    }),
    on = (event: string, listener: (...args: any[]) => void): void => {
      engine.on(event, listener);

      listeners.push([event, listener]);
    };

  // Game → Retire: the game ends now, with your score (#176, #362).
  //  Once the game has ended, the ending shows again instead.
  if (!readOnly) {
    disposers.push(
      transport.receive('retire', () => {
        const gameResult =
          endGame('retired', null, ctx.gameResults, ctx.rules, ctx.turn) ??
          ctx.gameResults.get();

        // A new result has already been sent, by `game:over`.
        if (gameResult !== null && gameResult.scoringComplete()) {
          transport.send('gameOver', over(gameResult));
        }
      })
    );

    // Keep playing after the game has ended: the score is final, and a turn loop waiting at the end of the turn goes
    //  on (#176).
    disposers.push(
      transport.receive('gameContinue', () => {
        const gameResult = ctx.gameResults.get();

        // Nor a game that never began, its scenario's opening refused (#2370).
        if (
          gameResult === null ||
          gameResult.reason() === 'destroyed' ||
          gameResult.reason() === SCENARIO_REFUSED ||
          gameNeverBegan()
        ) {
          return;
        }

        gameResult.completeScoring();

        engine.emit('game:continue');
      })
    );
  }

  // Whether we have been told our civilization is destroyed while the game went on for the others (#2347).
  let outOfIt = false;
  // Whether it has been destroyed in a game that is other people's too, which may yet go on without us.
  let defeated = false;

  // However the game ends, the ending window says so (#176). Our own destruction is one of the endings. Somebody
  //  already told theirs is told that the others' game has ended, which isn't theirs a second time.
  on('game:over', (gameResult: GameResult) => {
    // Destroyed before, or just now by whoever's game this then ended as something else: it isn't our ending, and
    //  nothing of it is ours to be scored on.
    if (outOfIt || (defeated && gameResult.reason() !== 'destroyed')) {
      outOfIt = true;

      const ending: GameOverDetails = {
        ...over(gameResult),
        score: null,
        rating: null,
        famousLeader: null,
        title: null,
        keepPlaying: false,
        afterYours: true,
      };

      transport.send('gameOver', ending);
      ended(ending);

      return;
    }

    transport.send('gameOver', over(gameResult));
  });

  // A game saved after it ended, and before the players chose to keep playing, ends again as it loads.
  on('game:loaded', () => {
    const gameResult = ctx.gameResults.get();

    if (gameResult !== null && !gameResult.scoringComplete()) {
      transport.send('gameOver', over(gameResult));
    }
  });

  // Our destruction is the game's end. Another civilization's is told in `notifications/player.ts`.
  on('player:defeated', (defeatedPlayer: Player) => {
    // The ending window tells us (`game:over`). After you've kept playing from an earlier ending the game can't end
    //  again, so the destruction is sent as an ending of its own. Not to a watcher, for whom the game goes on (#1854).
    if (ctx.view.owns(defeatedPlayer) && !ctx.watching) {
      const gameResult = ctx.gameResults.get();

      if (gameResult !== null && gameResult.scoringComplete()) {
        transport.send(
          'gameOver',
          over(new GameResult('destroyed', null, ctx.turn.value()))
        );

        return;
      }

      // With other people still in it the game doesn't end (#2347), which the rules say once the defeat has been
      //  seen to: then it is an ending for us alone, and the game goes on.
      if (gameResult === null && shared) {
        const turn = ctx.turn.value();

        defeated = true;

        const timer = setTimeout((): void => {
          if (ctx.gameResults.get() !== null || outOfIt) {
            return;
          }

          outOfIt = true;

          const ending: GameOverDetails = {
            ...over(new GameResult('destroyed', null, turn)),
            keepPlaying: false,
            goesOn: true,
          };

          transport.send('gameOver', ending);

          destroyed(ending);
        });

        timers.push(timer);
      }
    }
  });

  return () => {
    disposers.forEach((dispose) => dispose());
    // Nothing is said by a client done with, of a defeat it was still to look at.
    timers.forEach((timer) => clearTimeout(timer));
    listeners.forEach(([event, listener]) => engine.off(event, listener));
  };
};

export default registerGameEnd;
