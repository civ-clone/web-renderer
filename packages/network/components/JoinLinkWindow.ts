import AskWindow from './AskWindow';
import { readGameLink } from '../lib/gameLink';
import { t } from 'i18next';

/**
 * Asks for the link to somebody's game (#162), for a player who has it to paste rather than to open: `join` is given it
 * once what is in the box is one.
 */
export class JoinLinkWindow extends AskWindow {
  constructor(join: (link: string) => void) {
    let link: string | null = null;

    super({
      name: 'network-link',
      title: t('Network.Link.title'),
      about: t('Network.Link.about'),
      label: t('Network.Link.link'),
      answer: t('Network.Link.join'),
      check: (typed) => {
        link = readGameLink(typed);

        return link === null ? t('Network.Link.wrong') : null;
      },
      done: () => join(link!),
    });
  }
}

export default JoinLinkWindow;
