import { plainText } from '@civ-clone/ui-platform/lib/plainText';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { tell } from '@civ-clone/ui-client/lib/messages';
import GuestCopy from './GuestCopy';

/** What the page does with a copy of the game, each settling once it has, or rejecting with why it couldn't. */
export type CopyUses = {
  /** Hands the file to the player to keep, called `name`. */
  download: (name: string, file: string) => Promise<void>;
  /** Opens the file at this page, as a game of the player's own: the page is no longer anybody's guest. */
  carryOn: (file: string) => Promise<void>;
  /** Says that something couldn't be done. */
  failed: (error: unknown) => void;
};

/**
 * The host has gone, and couldn't be found again (#2128): the game is still the player's, as of their copy of it.
 * They are told, and offered the copy to keep or to carry on from: it opens as their own player, with the others
 * away, to be passed on as a file or hosted for them to join.
 *
 * Offered too while the host is still being looked for (`looking`), which takes minutes to give up: said so, and
 * closed by the caller if they are found.
 *
 * What was opened, to be closed: or null with no copy to offer, where there is only the telling, which is the
 * caller's.
 */
export const hostLost = (
  copy: GuestCopy | null,
  uses: CopyUses,
  looking: boolean = false
): { close: () => void } | null => {
  // None, where the page was sent another game after the copy was made: that one isn't the game they were playing.
  const turn = copy?.turn ?? null,
    name = plainText('Network.Lost.name', { turn: turn ?? 0 }),
    file = copy?.file(name) ?? null;

  if (file === null || turn === null) {
    return null;
  }

  let shown: Opened | null = null,
    closed = false;

  const offer = (): void => {
    if (closed) {
      return;
    }

    shown = tell({
      title: plainText('Network.Lost.title'),
      text: [
        plainText(looking ? 'Network.Lost.body.looking' : 'Network.Lost.body', {
          turn,
        }),
        plainText(looking ? 'Network.Lost.next.looking' : 'Network.Lost.next'),
      ],
      answers: [
        {
          label: plainText('Network.Lost.carryOn'),
          does: (): void =>
            void uses.carryOn(file).catch((error: unknown): void => {
              uses.failed(error);
              offer();
            }),
        },
        {
          label: plainText('Network.Lost.download'),
          does: (): void =>
            void uses.download(name, file).catch(uses.failed).then(offer),
        },
      ],
      mustAnswer: true,
      modal: true,
    });
  };

  offer();

  return {
    close: (): void => {
      closed = true;
      shown?.close();
      shown = null;
    },
  };
};

export default hostLost;
