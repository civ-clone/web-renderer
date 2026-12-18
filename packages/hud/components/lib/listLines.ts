import { ListLine } from '../choiceList';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** The lines over a list, each with who said it, where somebody did, set as text (#751). */
export const listLines = (lines: ListLine[]): HTMLElement =>
  s(
    '<div class="list-lines"></div>',
    ...lines.map(({ speaker = null, text }) => {
      const line = s('<p class="list-line"></p>');

      if (speaker !== null) {
        const name = document.createElement('strong');

        name.textContent = t('Negotiation.speaker', { speaker });
        line.append(name, ' ');
      }

      line.append(text);

      return line;
    })
  );

export default listLines;
