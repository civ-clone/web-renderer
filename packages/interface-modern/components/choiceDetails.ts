import {
  drawYieldIcons,
  entryHtml,
} from '@civ-clone/ui-reports/components/Civilopedia';
import { civilopedia } from '@civ-clone/ui-client/lib/reports';
import {
  entryNamed,
  loadCivilopedia,
} from '@civ-clone/ui-client/lib/civilopedia';
import {
  CivilopediaEntry,
  CivilopediaEntryInForce,
  CivilopediaKind,
} from '@civ-clone/ui-protocol/civilopedia';
import CivilopediaInForce from '@civ-clone/ui-protocol/Requests/CivilopediaInForce';
import Transport from '@civ-clone/ui-client/Transport';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

// `entry` with only what is so for the player now (#2335), its effects and what it leads to, as its own page starts out (`CivilopediaModel`):
//  every one where no one is playing, or there's no answer.
const inForce = (
  transport: Transport,
  entry: CivilopediaEntry
): Promise<CivilopediaEntry> =>
  transport.request(new CivilopediaInForce(entry.key)).then(
    (inForce: CivilopediaEntryInForce | null) => ({ ...entry, ...inForce }),
    () => entry
  );

/**
 * A choice's Civilopedia entry (#183), for the pane beside a choice list (#745): what it costs, what it needs and what
 *  it leads to, each linked to its own entry, and a link to the entry itself. Found by its save key, or by its class
 *  name among `kinds`, which is how a build list names what it offers. `null`, for an empty pane, where there's none.
 */
export const entryDetails = (
  transport: Transport,
  name: string,
  kinds: CivilopediaKind[]
): Promise<HTMLElement | null> =>
  loadCivilopedia(transport).then(async (data) => {
    const named = entryNamed(data, name, kinds);

    if (named === undefined) {
      return null;
    }

    const entry = await inForce(transport, named),
      details = s('<div class="ui-choice-entry"></div>');

    details.innerHTML = `${entryHtml(
      entry,
      data
    )}<p class="ui-choice-entry-more"><a href="#" class="civilopedia-link" data-key="${escape(
      entry.key
    )}">${t('ChoiceWindow.civilopedia')}</a></p>`;

    // Each yield it names with its icon (#1936), as in the Civilopedia.
    drawYieldIcons(details);

    return h(details, {
      click: (event: Event) => {
        const link = (event.target as HTMLElement).closest?.(
          'a.civilopedia-link'
        ) as HTMLElement | null;

        if (!link) {
          return;
        }

        event.preventDefault();

        civilopedia.open(transport, link.dataset.key!);
      },
    });
  });

export default entryDetails;
