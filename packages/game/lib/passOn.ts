import { plainText } from '@civ-clone/ui-platform/lib/plainText';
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
};

/**
 * The game stops to be passed on (#2128): the file is offered until the player says they have it, as a download
 * can't say whether it was kept and nothing else has the next player's turn in it. Or the next player takes their
 * turn at this page (#161): whoever was playing has nothing of theirs left to see while they change places, and the
 * next player's game isn't opened until they say they are there.
 */
export const offerPassOn = (to: PassingOnTo, uses: PassOnUses): void => {
  const offer = (downloaded: boolean): void => {
    tell({
      title: plainText('PassOn.title'),
      text: [
        to.name !== null
          ? plainText('PassOn.turn.named', { name: to.name })
          : to.civilization !== null
          ? plainText('PassOn.turn.civilization', {
              civilization: to.civilization,
            })
          : plainText('PassOn.turn.unknown'),
        plainText('PassOn.body'),
        plainText('PassOn.only-copy'),
      ],
      answers: [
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
      ],
      mustAnswer: true,
      modal: true,
    });
  };

  const handOver = (downloaded: boolean): void => {
    tell({
      title:
        to.name !== null
          ? plainText('PassOn.here.title.named', { name: to.name })
          : plainText('PassOn.here.title'),
      text: plainText('PassOn.here.body'),
      answers: [
        {
          label: plainText('PassOn.here.start'),
          does: (): void => {
            // Still covered until the game that was open is taken down, which closes this with it.
            const cover = tell({
                title: plainText('PassOn.here.opening'),
                text: [],
                mustAnswer: true,
                modal: true,
                name: 'hand-over',
              }),
              // The game here is taken down before theirs is known to open, and nothing else has their turn in it:
              //  the file is kept first, with the browser's saves, or handed to them where the browser won't keep it.
              // Offered again where it can't be kept or opened: the game waits on it. Still covered, as it may be
              //  the next player who is looking by now.
              again = (have: boolean): void => {
                cover.close();
                handOver(have);
              },
              // The game here is taken down before theirs is known to open, and nothing else has their turn in it:
              //  the file is kept first, with the browser's saves, or handed to them where the browser won't keep it.
              kept = downloaded
                ? Promise.resolve(true)
                : uses
                    .keep()
                    .catch((): boolean => false)
                    .then(
                      (inBrowser): Promise<boolean> | boolean =>
                        inBrowser || uses.download().then((): boolean => true)
                    );

            kept.then(
              (): void =>
                // Whatever couldn't open it has said so.
                void uses.open().catch((): void => again(true)),
              (error: unknown): void => {
                uses.notWritten(error);
                again(false);
              }
            );
          },
        },
        // Only by asking: a stray Escape after they have changed places would show the next player the game that
        //  is still open.
        {
          label: plainText('PassOn.here.back'),
          does: (): void => offer(downloaded),
        },
      ],
      mustAnswer: true,
      modal: true,
      name: 'hand-over',
    });
  };

  offer(false);
};

export default offerPassOn;
