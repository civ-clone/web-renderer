import {
  CivilizationScore,
  GameOverDetails,
} from '@civ-clone/ui-protocol/reports';
import {
  HallOfFameEntry,
  enterHallOfFame,
  hallOfFameEntry,
} from './hallOfFame';
import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import { civilizationPlural, leaderName } from './names';
import Transport from '../Transport';
import { gameWindows } from './gameWindows';
import hosting from './hosting';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { returnToMainMenu } from './mainMenu';
import yearLabel from './yearLabel';

// How the game ended (#176), as what's to be shown of it (#2237): the ending, your Civilization Score and rating, and the
//  Hall of Fame (#179), which it's entered in whatever draws it. You can keep playing after every ending but your own
//  destruction, with no further score; or go back to the main menu. The engine works it all out.

export type ShownEnding = {
  /** Which ending it is, for an interface that shows each its own way. */
  reason: string;
  title: string;
  text: string;
  score: CivilizationScore | null;
  rating: string | null;
  /** Whether the score was final already, from an ending before this one. */
  scoringComplete: boolean;
  /** The Hall of Fame with this game in it, best first, and which one is this game: empty where it earned no entry. */
  hallOfFame: { entries: HallOfFameEntry[]; current: string | null };
  /** Goes on with the game, and closes this: `null` where it can't go on. */
  keepPlaying: (() => void) | null;
  /**
   * Closes this and stays to watch, where the player's civilization is destroyed and the game goes on for the other
   * people in it (#2347): `null` otherwise.
   */
  keepWatching: (() => void) | null;
  /**
   * The people who are away from the game (#2347), who see its ending only from a file: each by who they are, with
   * what downloads the file that opens as them, to be sent to them. Empty where there is nobody.
   */
  passOn: { to: string; download: () => void }[];
  /** Leaves the game for the main menu. */
  toMainMenu: () => void;
};

/** Somebody away from a game that has ended, as the worker says them (`endedAway`). */
export type EndedAway = TransportDataMap['endedAway']['send'][number];

// The ending's text: who won, if anyone did and you know them. A spaceship landing reads differently for you, for a
//  civilization you know and for one you don't.
const endingText = ({
    discovery,
    reason,
    winner,
    you,
    year,
    yearsPerTurn,
  }: GameOverDetails): string =>
    plainText(`GameOver.${reason}.body`, {
      // An ending the page has no words of its own for (a scenario's, #2353) is said in its package's, and without
      //  those plainly: that the game has ended, and when.
      defaultValue: plainText('GameOver.ended.body', {
        leader: you.leader === null ? '' : leaderName(you.leader),
        nation: civilizationPlural(you.civilization),
        year: yearLabel(year, yearsPerTurn ?? null),
        context: you.leader === null ? 'no-leader' : undefined,
      }),
      context:
        reason === 'destroyed' && discovery === null
          ? 'none'
          : winner === null
          ? undefined
          : winner.you
          ? 'you'
          : winner.known
          ? 'known'
          : 'unknown',
      discovery:
        discovery === null
          ? ''
          : plainText(`${discovery}.name`, {
              defaultValue: discovery,
              ns: 'science',
            }),
      leader: you.leader === null ? '' : leaderName(you.leader),
      nation: civilizationPlural(you.civilization),
      winner:
        winner === null || !winner.known
          ? ''
          : civilizationPlural(winner.civilization),
      year: yearLabel(year, yearsPerTurn ?? null),
    }),
  // Under rules that rank by titles (Civ2's, M2e), the title the rating earns; under the others, the leader it's like.
  ratingText = ({ famousLeader, rating, title }: GameOverDetails): string =>
    title !== undefined && title !== null
      ? plainText('GameOver.rating', {
          context: 'title',
          title: plainText(`RatingTitle.${title}`, { defaultValue: title }),
          rating,
        })
      : plainText('GameOver.rating', {
          context: famousLeader === null ? 'none' : undefined,
          famousLeader:
            famousLeader === null
              ? ''
              : plainText(`FamousLeader.${famousLeader}`, {
                  defaultValue: famousLeader,
                }),
          rating,
        });

/**
 * Says how the game ended. `leaving` is called before the page goes back to the main menu, as the player has chosen to,
 *  and `playingOn` as they keep playing instead.
 *  A watched game's ending (#607) is nobody's own: no Hall of Fame entry, and no keeping playing.
 */
export const openGameOver = (
  details: GameOverDetails,
  transport: Transport,
  {
    observer = false,
    leaving,
    playingOn = (): void => {},
    away = [],
    sendTo = (): void => {},
  }: {
    observer?: boolean;
    leaving: () => void;
    playingOn?: () => void;
    // Who is away from the game, and what downloads the file of its ending for one of them (#2347).
    away?: EndedAway[];
    sendTo?: (player: string, name: string) => void;
  }
): Opened => {
  const entry = observer ? null : hallOfFameEntry(details, Date.now()),
    opened: Opened = closesWithGame(
      gameWindows.current().gameOver({
        reason: details.reason,
        // The others' game ending, after our own destruction (#2347), isn't ours a second time.
        title:
          details.afterYours === true
            ? plainText('GameOver.ended.title')
            : plainText(`GameOver.${details.reason}.title`, {
                defaultValue: plainText('GameOver.ended.title'),
              }),
        // Destroyed with other people still playing (#2347): the game is theirs to go on with.
        text:
          details.goesOn === true
            ? `${endingText(details)} ${plainText(
                // Whoever has joined this page's game loses it if the page leaves: said where anybody has.
                (hosting()?.guests().length ?? 0) > 0
                  ? 'GameOver.goes-on.hosting'
                  : 'GameOver.goes-on.others'
              )}`
            : details.afterYours === true
            ? plainText(
                details.reason === 'destroyed'
                  ? 'GameOver.after-yours.destroyed'
                  : 'GameOver.after-yours.ended'
              )
            : endingText(details),
        score: details.score,
        rating: details.rating === null ? null : ratingText(details),
        scoringComplete: details.scoringComplete,
        hallOfFame: {
          entries: entry === null ? [] : enterHallOfFame(entry),
          current: entry?.id ?? null,
        },
        keepPlaying:
          details.keepPlaying && !observer
            ? (): void => {
                playingOn();
                transport.send('gameContinue', null);

                opened.close();
              }
            : null,
        keepWatching:
          details.goesOn === true ? (): void => opened.close() : null,
        // Not from a game that goes on, which has no ending to send.
        passOn:
          details.goesOn === true
            ? []
            : away.map(({ player, name, civilization }, index) => {
                const to =
                  name ??
                  (civilization !== null
                    ? civilizationPlural(civilization)
                    : plainText('GameOver.pass-on.unknown', {
                        number: index + 1,
                      }));

                return { to, download: (): void => sendTo(player, to) };
              }),
        toMainMenu: (): void => {
          leaving();
          // On this page, where the game can be taken down and the menu opened again (#673).
          returnToMainMenu();
        },
      })
    );

  return opened;
};

/**
 * Says that a scenario couldn't be set up (#2370): its opening was refused, so the game ended before it began. It is
 *  no ending: there is no score, no Hall of Fame entry and nothing to keep playing, only the way back to the main
 *  menu, which closing it takes too, as there is no game behind it. In the scenario's own words where its package
 *  gives them (`GameOver.scenario-refused`), and otherwise the page's.
 */
export const openScenarioRefused = (
  details: GameOverDetails,
  { leaving }: { leaving: () => void }
): Opened => {
  let left = false;

  const toMainMenu = (): void => {
      if (left) {
        return;
      }

      left = true;

      leaving();
      returnToMainMenu();
    },
    opened: Opened = closesWithGame(
      gameWindows.current().gameOver({
        reason: details.reason,
        title: plainText(`GameOver.${details.reason}.title`, {
          defaultValue: plainText('ScenarioRefused.title'),
        }),
        text: plainText(`GameOver.${details.reason}.body`, {
          defaultValue: plainText('ScenarioRefused.body'),
        }),
        score: null,
        rating: null,
        scoringComplete: false,
        hallOfFame: { entries: [], current: null },
        keepPlaying: null,
        keepWatching: null,
        passOn: [],
        toMainMenu,
      })
    );

  opened.on('close', toMainMenu);

  return opened;
};

export default openGameOver;
