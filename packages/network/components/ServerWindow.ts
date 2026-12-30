import {
  rememberServer,
  rememberedServer,
  serverPage,
} from '../lib/serverGame';
import AskWindow from './AskWindow';
import { t } from 'i18next';

/**
 * Asks which server to make a game on (#165), by its address: anybody's, as anybody may run one. `go` is given its page
 * to make one at. The last one chosen here is offered first.
 */
export class ServerWindow extends AskWindow {
  constructor(go: (page: string) => void) {
    let page: string | null = null;

    super({
      name: 'network-server',
      title: t('Network.Make.server.title'),
      about: t('Network.Make.server.about'),
      label: t('Network.Make.server.address'),
      value: rememberedServer(),
      answer: t('Network.Make.server.go'),
      check: (typed) => {
        page = serverPage(typed);

        if (page === null) {
          return t('Network.Make.server.wrong');
        }

        const { protocol, host } = new URL(page);

        rememberServer(protocol === 'https:' ? host : `${protocol}//${host}`);

        return null;
      },
      done: () => go(page!),
    });
  }
}

export default ServerWindow;
