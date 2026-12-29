import { plainText } from '@civ-clone/ui-platform/lib/plainText';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { tell } from '@civ-clone/ui-client/lib/messages';

/** Whose turn the game waits on, as the worker says it (`passOn`). */
export type PassingOnTo = TransportDataMap['passOn']['send'];

/** What the page does with the file that passes the game on. Each settles once done, or rejects with why not. */
export type PassOnUses = {
  /** Hands the file to the player, to send on. */
  download: () => Promise<void>;
  /** Keeps the file in the browser, with its saves. Whether it was kept. */
  keep: () => Promise<boolean>;
  /** Opens the file at this page, in place of the game that is open. Rejects where it hasn't, and won't. */
  open: () => Promise<void>;
  /** Leaves the game for the main menu. */
  toMenu: () => void;
  /** Says that the file couldn't be written. */
  notWritten: (error: unknown) => void;
  /** Has the computer play for whoever the game waits on, until they are back: `absent`, whom the offer was about. */
  playFor: (absent: string) => void;
};

// Who has started their turn at this page, in each game: they share it, so that their next turn is theirs to start, with
//  nobody asked where they are. For as long as the tab is open, as opening a game may load the page again.
const PLAYING_HERE = 'civ.one.playingHere',
  playingHere = (): { [game: string]: string[] } => {
    // With nothing of its own to be found by a game's id, which a save may say is anything.
    const here = Object.create(null);

    try {
      return Object.assign(
        here,
        JSON.parse(sessionStorage.getItem(PLAYING_HERE) ?? '{}')
      );
    } catch {
      return here;
    }
  },
  playsHere = ({ between, gone }: PassingOnTo): boolean =>
    gone !== true &&
    between !== undefined &&
    playingHere()[between.game]?.includes(between.to) === true,
  keepPlayingHere = (now: { [game: string]: string[] }): void => {
    // Where the browser keeps nothing, they are asked each time.
    try {
      sessionStorage.setItem(PLAYING_HERE, JSON.stringify(now));
    } catch (error) {
      console.warn(error);
    }
  },
  // Whoever handed it to them is here as well, and will be handed it back.
  bothHere = ({ between }: PassingOnTo): void => {
    const before = playingHere();

    if (between !== undefined) {
      keepPlayingHere({
        ...before,
        [between.game]: [
          ...new Set([
            ...(before[between.game] ?? []),
            between.from,
            between.to,
          ]),
        ],
      });
    }
  },
  // Gone back from: they aren't here after all, and are asked about until they take a turn here again.
  notHere = ({ between }: PassingOnTo): void => {
    const before = playingHere(),
      here = between === undefined ? undefined : before[between.game];

    if (between !== undefined && here !== undefined) {
      keepPlayingHere({
        ...before,
        [between.game]: here.filter((id) => id !== between.to),
      });
    }
  };

/**
 * The game stops to be passed on (#2128): the file is offered until the player says they have it, as a download
 * can't say whether it was kept and nothing else has the next player's turn in it. Or the next player takes their
 * turn at this page (#161): whoever was playing has nothing of theirs left to see while they change places, and the
 * next player's game isn't opened until they say they are there. Once they have, they are taken to be there at each of
 * their turns, until somebody goes back from that, which is how to pass the game on after all.
 */
export const offerPassOn = (
  passingOnTo: PassingOnTo,
  uses: PassOnUses
): {
  close: () => void;
  /** How the others stand has changed: what the offer says of it follows, with the same file. */
  counted: (votes: NonNullable<PassingOnTo['votes']>) => void;
} => {
  // Whichever of these is open.
  let shown: Opened | null = null,
    // Whether whoever the game waited on is back: nothing more is offered, whatever was under way.
    over = false,
    to = passingOnTo,
    // The offer itself, while it is what is open and unanswered, and whether the file has been downloaded from it:
    //  what it is shown again with when only the count changes. Not once an answer is pressed, as what that leads to
    //  shows whatever comes next, with what the count then is.
    offered: { downloaded: boolean } | null = null;

  const offer = (downloaded: boolean): void => {
    if (over) {
      return;
    }

    // In place of whatever of this was open: the offer as it was counted while a download was under way, say.
    shown?.close();
    offered = { downloaded };
    shown = tell({
      title: plainText('PassOn.title'),
      text: [
        to.name !== null
          ? plainText('PassOn.turn.named', { name: to.name })
          : to.civilization !== null
          ? plainText('PassOn.turn.civilization', {
              civilization: to.civilization,
            })
          : plainText('PassOn.turn.unknown'),
        // Somebody whose connection has gone may yet be back, and the game then goes on by itself.
        ...(to.gone === true ? [plainText('PassOn.gone')] : []),
        plainText('PassOn.body'),
        plainText('PassOn.only-copy'),
        // How the others stand on the computer's playing for them, where that takes more than one.
        ...(to.votes !== undefined && to.votes.needed > 1
          ? [
              plainText(
                to.votes.agreed > 0 ? 'PassOn.votes' : 'PassOn.votes.none',
                { agreed: to.votes.agreed, needed: to.votes.needed }
              ),
            ]
          : []),
      ],
      answers: (
        [
          {
            label: plainText(
              downloaded ? 'PassOn.download-again' : 'PassOn.download'
            ),
            does: (): void => {
              // Only a download that was made lets the player say they have it.
              uses.download().then(
                (): void => offer(true),
                (error: unknown): void => {
                  uses.notWritten(error);
                  offer(downloaded);
                }
              );
            },
          },
          ...(downloaded
            ? [
                {
                  label: plainText('PassOn.done'),
                  does: (): void => uses.toMenu(),
                },
              ]
            : []),
          // Or they take their turn at this page: the same file, opened here in place of this game.
          {
            label: plainText('PassOn.here'),
            does: (): void => handOver(downloaded),
          },
          // Or the computer plays for them until they are back: this player's to say alone with two people in the
          //  game, and otherwise to ask the others for, each of whom says once.
          ...(to.votes !== undefined && !to.votes.mine
            ? [
                {
                  label: plainText(
                    to.votes.needed === 1
                      ? 'PassOn.computer'
                      : to.votes.agreed > 0
                      ? 'PassOn.agree'
                      : 'PassOn.vote'
                  ),
                  does: (): void => uses.playFor(to.votes!.for),
                },
              ]
            : []),
        ] as { label: string; does: () => void }[]
      ).map(({ label, does }) => ({
        label,
        does: (): void => {
          offered = null;
          does();
        },
      })),
      mustAnswer: true,
      modal: true,
    });
  };

  const handOver = (downloaded: boolean): void => {
    if (over) {
      return;
    }

    shown?.close();
    offered = null;
    shown = tell({
      title:
        to.name !== null
          ? plainText('PassOn.here.title.named', { name: to.name })
          : plainText('PassOn.here.title'),
      text: plainText('PassOn.here.body'),
      answers: [
        {
          label: plainText('PassOn.here.start'),
          // Enter ends a turn, and may be pressed once more by whoever has just ended theirs.
          onlyChosen: true,
          does: (): void => {
            // Still covered until the game that was open is taken down, which closes this with it.
            // Whether the player has been handed the file, now or before: what lets them say they have it.
            let have = downloaded;

            const cover = (shown = tell({
                title: plainText('PassOn.here.opening'),
                text: [],
                mustAnswer: true,
                modal: true,
                name: 'hand-over',
              })),
              // Offered again where it can't be kept or opened: the game waits on it. Still covered, as it may be
              //  the next player who is looking by now.
              again = (have: boolean): void => {
                cover.close();
                handOver(have);
              },
              // Whoever it waited on is back meanwhile: the game that is open goes on, and is not taken down.
              unlessOver = <Result>(does: () => Promise<Result>) =>
                over ? new Promise<Result>((): void => {}) : does(),
              // The game here is taken down before theirs is known to open, and nothing else has their turn in it:
              //  the file is kept first, with the browser's saves, or handed to them where the browser won't keep it.
              //  One downloaded already may not have been kept, as a download can't say, so it is kept here too, and
              //  counts only where the browser won't.
              kept = uses
                .keep()
                .catch((): boolean => false)
                .then(
                  (inBrowser): Promise<boolean> | boolean =>
                    inBrowser ||
                    have ||
                    unlessOver(() => uses.download()).then(
                      (): boolean => (have = true)
                    )
                );

            kept.then(
              (): void =>
                void unlessOver((): Promise<void> => {
                  // First, as opening it may load the page again.
                  bothHere(passingOnTo);

                  // Whatever couldn't open it has said so.
                  return uses.open().catch((): void => again(have));
                }),
              (error: unknown): void => {
                uses.notWritten(error);
                again(have);
              }
            );
          },
        },
        // Only by asking: a stray Escape after they have changed places would show the next player the game that
        //  is still open.
        {
          label: plainText('PassOn.here.back'),
          does: (): void => {
            notHere(passingOnTo);
            offer(downloaded);
          },
        },
      ],
      mustAnswer: true,
      modal: true,
      name: 'hand-over',
    });
  };

  if (playsHere(passingOnTo)) {
    handOver(false);
  } else {
    offer(false);
  }

  return {
    close: (): void => {
      over = true;
      shown?.close();
      shown = null;
    },
    counted: (votes): void => {
      to = { ...to, votes };

      // Where the next player is taking their turn at this page, what it says is read when they go back to it.
      if (!over && offered !== null) {
        offer(offered.downloaded);
      }
    },
  };
};

/** Who the others are asked about, and how they stand (`playForAsked`). */
export type PlayForAsked = NonNullable<
  TransportDataMap['playForAsked']['send']
>;

/**
 * Somebody has asked for the computer to play for a player the game is waiting on (#2128), and this player hasn't
 * said: they agree, or leave it. Or nobody has yet (`agreed` of none), and it is theirs to ask for, or to decide
 * where theirs is the only say. What was opened, to be closed when there is nothing to say any more.
 */
export const askPlayFor = (asked: PlayForAsked, agree: () => void): Opened =>
  tell({
    title: plainText('PlayFor.title'),
    text: [
      asked.name !== null
        ? plainText('PlayFor.who.named', { name: asked.name })
        : asked.civilization !== null
        ? plainText('PlayFor.who.civilization', {
            civilization: asked.civilization,
          })
        : plainText('PlayFor.who.unknown'),
      plainText(
        asked.agreed > 0
          ? 'PlayFor.body'
          : asked.needed === 1
          ? 'PlayFor.body.alone'
          : 'PlayFor.body.none',
        { agreed: asked.agreed, needed: asked.needed }
      ),
    ],
    answers: [
      {
        label: plainText(
          asked.agreed > 0
            ? 'PlayFor.agree'
            : asked.needed === 1
            ? 'PassOn.computer'
            : 'PlayFor.ask'
        ),
        does: agree,
      },
      {
        label: plainText('PlayFor.not-now'),
        does: (): void => {},
        cancel: true,
      },
    ],
  });

export default offerPassOn;
