// The title screen's offer of a personality somebody shared (civ-clone/web-renderer#2361): opened from its link, the
//  page asks whether to keep it, and then says where it's chosen. Not offered yet: only where the page's address asks
//  for every scale, which the link does.

import {
  freePersonalityName,
  keepPersonality,
  personalityFromLink,
} from '@civ-clone/ui-client/lib/keptPersonalities';
import { canOpenNewGame } from '@civ-clone/ui-client/lib/mainMenu';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { h } from '@civ-clone/ui-widgets/lib/html';
import leadersAsked from '@civ-clone/ui-client/lib/leadersAsked';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { s } from '@dom111/element';

// A link opened in a tab that has the page already changes only what follows the `#`, which loads nothing by itself: the
//  page is loaded again for it, where the menu is up with nothing open over it: no game or setup is lost.
let listening = false;

const listen = (): void => {
  if (listening) {
    return;
  }

  listening = true;
  globalThis.addEventListener?.('hashchange', () => {
    if (
      canOpenNewGame() &&
      document.querySelector('dialog[open]') === null &&
      leadersAsked() &&
      personalityFromLink(globalThis.location.hash) !== null
    ) {
      globalThis.location.reload();
    }
  });
};

/** The offer, or `null` where the page's address has none in it. */
export const sharedPersonalityPrompt = (
  location:
    | Pick<Location, 'hash' | 'pathname' | 'search'>
    | undefined = globalThis.location,
  history: Pick<History, 'replaceState' | 'state'> = globalThis.history
): HTMLElement | null => {
  if (location === undefined || !leadersAsked(location.search)) {
    return null;
  }

  listen();

  const shared = personalityFromLink(location.hash);

  if (shared === null) {
    return null;
  }

  const name = freePersonalityName(
      shared.name || plainText('SharedPersonality.unnamed')
    ),
    // Drawn as the line above it is, which asks a newcomer whether to learn the game.
    element = s(
      '<p class="how-to-play-prompt shared-personality-prompt" role="status"></p>'
    ),
    said = document.createElement('span'),
    // Out of the address, so the page loaded again doesn't ask again.
    answered = (): void =>
      history.replaceState(
        history.state,
        '',
        `${location.pathname}${location.search}`
      ),
    keep = h(
      s<HTMLButtonElement>(
        '<button type="button" class="btn-bare how-to-play-prompt-open"></button>'
      ),
      {
        click: (): void => {
          const kept = keepPersonality(name, shared.code);

          said.textContent = plainText(
            kept ? 'SharedPersonality.kept' : 'SharedPersonality.not-kept',
            { name }
          );

          if (kept) {
            answered();
          }

          // Its button would go with the focus on it.
          dismiss.focus();
          keep.remove();
        },
      }
    ),
    dismiss = h(
      s<HTMLButtonElement>(
        `<button type="button" class="btn-bare how-to-play-prompt-dismiss">${glyph(
          'close'
        )}</button>`
      ),
      {
        click: (): void => {
          const host = element.parentElement;

          answered();
          element.remove();
          // The focus back on the menu it was in, for its keys.
          host
            ?.querySelector<HTMLButtonElement>('button:not([hidden])')
            ?.focus();
        },
      }
    );

  said.textContent = plainText('SharedPersonality.offer', { name });
  keep.textContent = plainText('SharedPersonality.keep');
  dismiss.setAttribute('aria-label', plainText('SharedPersonality.dismiss'));
  dismiss.title = plainText('SharedPersonality.dismiss');

  element.append(said, ' ', keep, ' ', dismiss);

  return element;
};

export default sharedPersonalityPrompt;
