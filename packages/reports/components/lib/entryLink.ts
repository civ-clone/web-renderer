// A thing's name as a link to its Civilopedia entry (#1232): a city's improvement or Wonder, on the city screen.
import Civilopedia, { entryNamed, loadCivilopedia } from '../Civilopedia';
import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';
import Transport from '@civ-clone/ui-client/Transport';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

/**
 * `labelHtml`, the name of what `name` names among `kinds` (its class name, as `entryNamed` finds it), as a button that
 *  opens its Civilopedia entry: reached by Tab, opened by a click, Enter or Space, as a button is. Where there's no
 *  entry for it (a plugin's improvement with none), once the Civilopedia's loaded, the name alone, as plain text.
 */
export const entryLink = (
  transport: Transport,
  name: string,
  kinds: CivilopediaKind[],
  labelHtml: string,
  className: string = ''
): HTMLElement => {
  const link = h(
    s(
      `<button type="button" class="entry-link ${escape(
        className
      )}" title="${escape(t('Civilopedia.open-entry'))}">${labelHtml}</button>`
    ),
    {
      click: (event: Event) => {
        // Not the row's own click, where it has one.
        event.stopPropagation();

        Civilopedia.openNamed(transport, name, kinds).catch(() => {});
      },
    }
  );

  loadCivilopedia(transport).then(
    (data) => {
      if (entryNamed(data, name, kinds) === undefined) {
        link.replaceWith(
          s(`<span class="${escape(className)}">${labelHtml}</span>`)
        );
      }
    },
    () => {}
  );

  return link;
};

export default entryLink;
