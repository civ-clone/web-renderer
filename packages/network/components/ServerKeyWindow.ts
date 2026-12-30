import {
  ServerRefusal,
  checkServerKey,
  rememberServerKey,
  rememberedServerKey,
} from '../lib/serverGame';
import AskWindow from './AskWindow';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/** What a server said when it wouldn't, for the player: its own words where it is theirs to put right. */
export const whyNotMade = (error: unknown): string => {
  if (!(error instanceof ServerRefusal)) {
    console.error(error);

    return t('Network.Make.not.failed');
  }

  if (error.why === 'elsewhere') {
    return plainText('Network.Make.not.elsewhere', { address: error.message });
  }

  return error.why === 'wrong' && error.message !== ''
    ? error.message
    : t(`Network.Make.not.${error.why}`);
};

/**
 * Asks for the key that games are made with on the server whose page this is (#165), which its owner has, and gives it
 * to `taken` once the server takes it. It is kept in this browser, for this server's page alone, and offered next time.
 */
export class ServerKeyWindow extends AskWindow {
  constructor(taken: (key: string) => void) {
    let key = '';

    super({
      name: 'network-server-key',
      title: t('Network.Make.key.title'),
      about: t('Network.Make.key.about', { server: window.location.host }),
      label: t('Network.Make.key.key'),
      value: rememberedServerKey(),
      secret: true,
      answer: t('Network.Make.key.next'),
      check: async (typed) => {
        key = typed.trim();

        try {
          await checkServerKey(key);
        } catch (error) {
          // The one kept, and not something mistyped in its place.
          if (
            error instanceof ServerRefusal &&
            error.why === 'key' &&
            key === rememberedServerKey()
          ) {
            rememberServerKey('');
          }

          return whyNotMade(error);
        }

        rememberServerKey(key);

        return null;
      },
      done: () => taken(key),
    });
  }
}

export default ServerKeyWindow;
