// A thing's name as a link to its Civilopedia entry (#1232): a city's improvement or Wonder, on the city screen.
import Civilopedia, { entryNamed, loadedCivilopedia } from '../Civilopedia';
import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';
import Transport from '@civ-clone/ui-client/Transport';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

/**
 * `labelHtml`, the name of what `name` names among `kinds` (its class name, as `entryNamed` finds it), as a button that
 *  opens its Civilopedia entry: reached by Tab, opened by a click, Enter or Space, as a button is. Where there's no
 *  entry for it (a plugin's improvement with none), the name alone, as plain text: known once the Civilopedia's loaded,
 *  which drawing this never asks for (a city screen shouldn't have the worker build it), and a click finds out.
 */
export const entryLink = (
  transport: Transport,
  name: string,
  kinds: CivilopediaKind[],
  labelHtml: string,
  className: string = ''
): HTMLElement => {
  const data = loadedCivilopedia(transport),
    plain = (): HTMLElement =>
      s(`<span class="${escape(className)}">${labelHtml}</span>`);

  if (data !== undefined && entryNamed(data, name, kinds) === undefined) {
    return plain();
  }

  // The windows this name has asked to hear the closing of.
  const listening = new WeakSet<Civilopedia>();

  const link = h(
    s(
      `<button type="button" class="entry-link btn-bare ${escape(
        className
      )}" title="${escape(t('Civilopedia.open-entry'))}">${labelHtml}</button>`
    ),
    {
      click: (event: Event) => {
        // Not the row's own click, where it has one.
        event.stopPropagation();

        // One with no entry is its name alone from then on. Closing the entry comes back here (#1232), on the city
        //  screen in either interface: after the window has put focus on the window under it, as a plain one does.
        Civilopedia.openNamed(transport, name, kinds).then(
          (opened) => {
            if (opened === null) {
              link.replaceWith(plain());

              return;
            }

            // Once for each window: it's reused, from here and elsewhere.
            if (listening.has(opened)) {
              return;
            }

            listening.add(opened);

            opened.on('close', () =>
              queueMicrotask(() => {
                listening.delete(opened);

                const windows = document.querySelectorAll('dialog.window');

                // Only where its own window is the one on top: not under a window opened since (a production choice).
                if (
                  link.isConnected &&
                  windows.length > 0 &&
                  windows[windows.length - 1].contains(link)
                ) {
                  link.focus();
                }
              })
            );
          },
          () => {}
        );
      },
    }
  );

  return link;
};

export default entryLink;
