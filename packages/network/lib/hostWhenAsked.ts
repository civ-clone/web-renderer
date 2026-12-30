import type { HostedGuests } from '../hostGames';

/**
 * What the menu's way to host does each time it is chosen (#162): opens a room the first time, and shows the same one
 * from then on. Chosen again while one is being opened it does nothing more, and once one couldn't be, it tries again.
 *
 * `mayShow` is asked once the room is there: somebody who has gone on to something else meanwhile isn't interrupted, and
 * finds it the next time they choose to host.
 */
export const hostWhenAsked = ({
  open,
  mayShow,
  show,
  failed,
}: {
  open: () => Promise<HostedGuests>;
  mayShow: () => boolean;
  show: (hosted: HostedGuests) => void;
  failed: (error: unknown) => void;
}): (() => Promise<void>) => {
  let hosted: HostedGuests | null = null,
    opening = false;

  return async (): Promise<void> => {
    if (opening) {
      return;
    }

    if (hosted === null) {
      opening = true;

      try {
        hosted = await open();
      } catch (error) {
        failed(error);

        return;
      } finally {
        opening = false;
      }
    }

    if (mayShow()) {
      show(hosted);
    }
  };
};

export default hostWhenAsked;
