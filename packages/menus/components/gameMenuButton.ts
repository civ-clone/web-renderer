import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** The button that opens the Game menu. What it opens is the interface's (#860). */
export const gameMenuButton = (): HTMLButtonElement => {
  const button = s<HTMLButtonElement>(
    `<button class="btn-bare" aria-label="${t('GameMenu.label')}">${glyph(
      'menu'
    )}</button>`
  );

  button.setAttribute('aria-haspopup', 'menu');

  return button;
};

export default gameMenuButton;
