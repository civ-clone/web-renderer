// A thing's name as a link to its Civilopedia entry (#1232): a city's improvement or Wonder, on the city screen.
import {
  entryNamed,
  loadedCivilopedia,
} from '@civ-clone/ui-client/lib/civilopedia';
import {
  OpenedCivilopedia,
  civilopedia,
} from '@civ-clone/ui-client/lib/reports';
import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';
import { ShownEntry } from '@civ-clone/ui-client/lib/shownLines';
import Transport from '@civ-clone/ui-client/Transport';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

/**
 * `labelHtml`, the name of what `name` names among `kinds` (its class name, as `entryNamed` finds it), as a button that
 *  opens its Civilopedia entry: reached by Tab, opened by a click, Enter or Space, as a button is. Where there's no
 *  entry for it (a plugin's improvement with none), the name alone, as plain text: known once the Civilopedia's loaded,
 *  which drawing this never asks for (a city screen shouldn't have the worker build it), and a click finds out.
 *  `label` is the thing's name as text, for its title (#1957): by default, the text `labelHtml` shows.
 */
export const entryLink = (
  transport: Transport,
  name: string,
  kinds: CivilopediaKind[],
  labelHtml: string,
  className: string = '',
  label: string | null = null
): HTMLElement => {
  const data = loadedCivilopedia(transport),
    plain = (): HTMLElement =>
      s(`<span class="${escape(className)}">${labelHtml}</span>`),
    // Which link this is, to find the one drawn in its place when the screen's drawn again while its entry is open.
    key = [name, kinds.join(' '), className].join('\n');

  if (data !== undefined && entryNamed(data, name, kinds) === undefined) {
    return plain();
  }

  // The windows this name has asked to hear the closing of.
  const listening = new WeakSet<OpenedCivilopedia>();

  const link = h(
    s(
      `<button type="button" class="entry-link btn-bare ${escape(
        className
      )}">${labelHtml}</button>`
    ),
    {
      click: (event: Event) => {
        // Not the row's own click, where it has one.
        event.stopPropagation();

        // The window it's in, where the link drawn in its place is looked for: not another city's screen.
        const home = link.closest('dialog.window');

        // One with no entry is its name alone from then on. Closing the entry comes back here (#1232), on the city
        //  screen in either interface: after the window has put focus on the window under it, as a plain one does.
        civilopedia.openNamed(transport, name, kinds).then(
          (opened) => {
            if (opened === null) {
              const named = plain(),
                focused = link.contains(document.activeElement);

              // What it shows, as it is: an icon and name appended to it (`yieldEntryLink`) as well as its label, and
              //  the name a screen reader had for it, where what it shows is hidden from one (#2007).
              named.replaceChildren(...Array.from(link.childNodes));
              unlinked(named, link.getAttribute('aria-label'));
              link.replaceWith(named);

              // Where the keyboard was, rather than the top of the page (#1957): Tab goes on from it.
              if (focused) {
                named.tabIndex = -1;
                named.focus();
              }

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

                const windows = document.querySelectorAll('dialog.window'),
                  top = windows[windows.length - 1];

                // Only where its own window is the one on top: not under a window opened since (a production choice).
                //  Where the screen's been drawn again while the entry was open, the link drawn in its place (#1957).
                if (top === undefined) {
                  return;
                }

                const target = link.isConnected
                  ? link
                  : home === top
                  ? (Array.from(top.querySelectorAll('.entry-link')).find(
                      (candidate) =>
                        (candidate as HTMLElement).dataset.entry === key
                    ) as HTMLElement | undefined)
                  : undefined;

                if (target !== undefined && top.contains(target)) {
                  target.focus();
                }
              })
            );
          },
          () => {}
        );
      },
    }
  );

  link.dataset.entry = key;
  link.setAttribute(
    'title',
    t('Civilopedia.open-entry', {
      name: label ?? (s(`<span>${labelHtml}</span>`).textContent ?? '').trim(),
    }) as string
  );

  return link;
};

// One with no entry, named for a screen reader where what it shows is hidden from one: as a picture, as a unit's is.
export const unlinked = (element: HTMLElement, label: string | null): void => {
  if (label === null) {
    return;
  }

  element.setAttribute('aria-label', label);
  element.setAttribute('role', 'img');
};

/**
 * A yield's icon and name, `content`, as a link to its entry (#2003), for the city screen's yield rows
 *  (`renderYields`'s `link`): by the yield's group, as its entry is named, and named `label` for a screen reader, as
 *  `content` is hidden from one, whether it's a link or not (#2007).
 */
export const yieldEntryLink =
  (transport: Transport) =>
  (group: string, content: HTMLElement[], label: string): HTMLElement => {
    const link = entryLink(
      transport,
      group,
      ['yield'],
      '',
      'yield-link',
      label
    );

    link.append(...content);

    if (link.tagName === 'BUTTON') {
      link.setAttribute('aria-label', label);
    } else {
      unlinked(link, label);
    }

    return link;
  };

/** A fact's value in a plugin's lines (#2184), as a link to its entry. */
export const shownEntryLink =
  (transport: Transport) =>
  ({ name, kinds }: ShownEntry, label: string): HTMLElement =>
    entryLink(transport, name, kinds, escape(label), '', label);

export default entryLink;
