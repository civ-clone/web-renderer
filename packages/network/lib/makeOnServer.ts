import { ServerRefusal, makeServerGame, rememberServerKey } from './serverGame';
import ServerKeyWindow, { whyNotMade } from '../components/ServerKeyWindow';
import type { GameSetup } from '@civ-clone/ui-client/lib/gameSetup';
import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import ServerGameWindow from '../components/ServerGameWindow';
import { askedGame } from '@civ-clone/ui-client/lib/askedGame';
import { openGameLink } from './gameLink';
import { openGameSetup } from '@civ-clone/ui-client/lib/mainMenu';
import { optionValue } from '@civ-clone/ui-client/lib/gameOptions';
import { t } from 'i18next';

// Once the setup has the keyboard back where it was, on what made the game (`startFromSetup`): a window open before
//  that would give it back to the setup's close button.
const afterwards = (open: () => void): void => void setTimeout(open, 0),
  said = (why: string): void =>
    afterwards((): void => {
      const body = document.createElement('p');

      // The server's words may be among them, which are only ever text.
      body.textContent = why;

      // Over the setup, which is modal: anything else would be behind it, out of reach.
      new NotificationWindow(t('Network.Make.not.title'), body, {
        modal: true,
      });
    });

/**
 * Makes a game on the server whose page this is (#165): its key first, so that nobody sets up a game it won't have, then
 * the game setup, and then the link. What the server won't have leaves the setup as it was.
 */
export const makeOnServer = (
  join: (link: string) => void = openGameLink
): void => {
  let key = '';

  const make = async (
    setup: GameSetup,
    calledOff: AbortSignal
  ): Promise<boolean> => {
    const game = askedGame(setup, optionValue('map'));

    if (game.people === 0) {
      said(t('Network.Make.not.nobody'));

      return false;
    }

    try {
      const link = await makeServerGame(key, game, calledOff);

      afterwards(() => void new ServerGameWindow(link, join));

      return true;
    } catch (error) {
      if (calledOff.aborted) {
        return false;
      }

      // Changed since it was typed: asked for again, over the setup, to be made with next time.
      if (error instanceof ServerRefusal && error.why === 'key') {
        rememberServerKey('');
        afterwards(
          () =>
            void new ServerKeyWindow((given) => {
              key = given;
            })
        );

        return false;
      }

      said(whyNotMade(error));

      return false;
    }
  };

  new ServerKeyWindow((given) => {
    key = given;
    openGameSetup({ people: 2, elsewhere: { make } });
  });
};

export default makeOnServer;
