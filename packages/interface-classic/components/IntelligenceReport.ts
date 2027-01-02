import {
  IntelligenceDetails,
  IntelligenceRow,
} from '@civ-clone/ui-protocol/reports';
import Intelligence from '@civ-clone/ui-protocol/Requests/Intelligence';
import Transport from '@civ-clone/ui-client/Transport';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { advanceNames } from '@civ-clone/ui-client/lib/advances';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';
import {
  OfferLine,
  betweenTurns,
  offerLines,
  redrawWithTurn,
} from '@civ-clone/ui-client/lib/offers';
import { civilizationPlural, leaderName } from '@civ-clone/ui-client/lib/names';
import { s } from '@dom111/element';
import { t } from 'i18next';
import {
  RelationStatus,
  relationStatus,
} from '@civ-clone/ui-client/lib/relationStatuses';
import { Player } from '@civ-clone/ui-protocol/types';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import {
  attitudeName,
  reputationName,
  titledLeader,
} from '@civ-clone/ui-client/lib/relations';

// The intelligence report (F3, #58), after v474.05's (`Overlay_14.cs` `F14_0000_1164`): every civilization you've
//  met, with what an embassy tells you about it.

const line = (html: string): HTMLElement => s(`<p>${html}</p>`);

// The same for words that are text, not markup.
const textLine = (text: string): HTMLElement => {
  const element = s('<p></p>');

  element.textContent = text;

  return element;
};

const leaderLine = (
  leader: string | null,
  traits: string[] = [],
  title: string | null = null
): HTMLElement =>
  line(
    t('IntelligenceReport.leader', {
      leader:
        leader === null
          ? t('IntelligenceReport.unknown')
          : titledLeader(leaderName(leader), title),
      context: traits.length > 0 ? 'traits' : undefined,
      traits: traits
        .map((trait) =>
          t(`IntelligenceReport.trait.${trait}`, { defaultValue: trait })
        )
        .join(', '),
    })
  );

// What only an embassy tells you; the leader's line comes before it, with the leader's personality.
const renderDetails = ({
  capital,
  government,
  gold,
  units,
  foreignAffairs,
  advances,
  reputation,
  age,
}: IntelligenceDetails): HTMLElement[] => [
  line(
    capital === null
      ? t('IntelligenceReport.no-capital')
      : t('IntelligenceReport.capital', {
          city: t('Generic.city-name', capital),
        })
  ),
  // None where the rules have no governments, as Civilization IV has civics instead.
  ...(government === null
    ? []
    : [
        line(
          t('IntelligenceReport.government', {
            government: t(`${government}.name`, {
              defaultValue: government,
              ns: 'government',
            }),
          })
        ),
      ]),
  // The Gold icon after the amount, rather than a `$` (#683).
  s(`<p>${t('IntelligenceReport.treasury', { gold })} </p>`, yieldIcon('Gold')),
  line(t('IntelligenceReport.military', { count: units })),
  // Under rules with ages (#1076).
  ...(age === null || age === undefined
    ? []
    : [
        line(
          t('IntelligenceReport.age', {
            age: t(`Age.${age}.title`, { defaultValue: age, ns: 'science' }),
          })
        ),
      ]),
  // Under rules that keep one (Civ2's).
  ...(reputation === null
    ? []
    : [
        line(
          t('IntelligenceReport.reputation', {
            reputation: reputationName(reputation),
          })
        ),
      ]),
  s(
    `<div class="foreign-affairs"><h4>${t(
      'IntelligenceReport.foreign-affairs'
    )}</h4></div>`,
    ...(foreignAffairs.length === 0
      ? [line(t('IntelligenceReport.no-foreign-affairs'))]
      : foreignAffairs.map(({ civilization, treaty }) =>
          line(
            t(`IntelligenceReport.at-${treaty}`, {
              nation:
                civilization === null
                  ? t('Generic.unknown-civilization')
                  : t('IntelligenceReport.the', {
                      nation: civilizationPlural(civilization),
                    }),
            })
          )
        ))
  ),
  s(
    `<div class="technologies"><h4>${t(
      'IntelligenceReport.technologies'
    )}</h4><p>${
      advances.length === 0
        ? t('IntelligenceReport.no-technologies')
        : advanceNames(advances).join(', ')
    }</p></div>`
  ),
];

// `onTalks` sends an emissary, where the rules let the player open talks with them (`talks`, Civ2's, M2d).
export const renderIntelligenceRow = (
  row: IntelligenceRow,
  onTalks: ((row: IntelligenceRow) => void) | null = null,
  // Offers with them, where a person plays them (#1835).
  offers: OfferLine[] = [],
  // How we stand, where a plugin says it rather than the treaty (`relationStatuses`), and what opens its window.
  status: RelationStatus | null = null,
  onStatus: (status: RelationStatus) => void = () => {}
): HTMLElement => {
  const element = s(
    `<section class="civilization${
      row.details === null ? ' no-embassy' : ''
    }"><h3>${t('IntelligenceReport.subject', {
      nation: civilizationPlural(row.civilization),
    })}</h3></section>`,
    // What you know of anyone you've met, embassy or not (#419).
    leaderLine(row.leader, row.details?.traits, row.leaderTitle),
    status === null
      ? line(t(`IntelligenceReport.relations-${row.treaty}`))
      : textLine(
          plainText('IntelligenceReport.relations-status', {
            status: status.text,
          })
        ),
    // How they feel toward us, where the rules keep it (Civ2's, Civ3's).
    ...(row.attitude === null
      ? []
      : [
          line(
            t('IntelligenceReport.attitude', {
              attitude: attitudeName(row.attitude),
            })
          ),
        ]),
    ...(row.theirEmbassy ? [line(t('IntelligenceReport.their-embassy'))] : []),
    ...(row.details === null
      ? [line(t('IntelligenceReport.no-embassy'))]
      : renderDetails(row.details))
  );

  if (status?.window !== undefined) {
    const about = s<HTMLButtonElement>(
      '<button type="button" class="btn-secondary about"></button>'
    );

    about.textContent = status.window.label;
    about.addEventListener('click', () => onStatus(status));
    element.append(s('<p></p>', about));
  }

  if (row.talks && onTalks !== null) {
    const talks = s(
      `<button type="button" class="btn-secondary send-emissary">${t(
        'IntelligenceReport.talks'
      )}</button>`
    );

    talks.addEventListener('click', () => onTalks(row));
    element.append(s('<p></p>', talks));
  }

  offers.forEach(({ text, label, does }) => {
    const offer = s<HTMLButtonElement>(
      '<button type="button" class="btn-secondary offer"></button>'
    );

    offer.textContent = label;
    offer.addEventListener('click', does);

    if (text !== null) {
      element.append(textLine(text));
    }

    element.append(s('<p></p>', offer));
  });

  if (row.colors) {
    const [primary, secondary] = row.colors;

    element.style.setProperty('--owner-primary', primary);
    element.style.setProperty('--owner-secondary', secondary);
  }

  return element;
};

export class IntelligenceReport extends FilterableWindow {
  #civilization: string | null;
  #player: Player | null;
  // As the engine last sent them.
  #rows: IntelligenceRow[] = [];
  #transport: Transport;

  /** Every civilization you've met, or only `civilization`'s when it's given (as when an embassy is established). */
  constructor(
    transport: Transport,
    civilization: string | null = null,
    player: Player | null = null
  ) {
    super(t('IntelligenceReport.title'), s('<div></div>'), {
      classes: 'intelligence-report',
      rowSelector: 'section.civilization',
    });

    this.#civilization = civilization;
    this.#player = player;
    this.#transport = transport;

    redrawWithTurn(this, () => {
      // Nothing in it to send, as in a game with no talks and nobody else playing: it stays as it was.
      if (
        !this.#rows.some(
          ({ mayDeclareWar, offers, talks }) =>
            mayDeclareWar !== undefined || offers || talks
        )
      ) {
        return;
      }

      if (betweenTurns()) {
        this.#show(this.#rows, null);
      } else {
        this.update();
      }
    });

    this.update();
  }

  // Asked for afresh each time the report opens; it doesn't follow the game while it's open.
  override update(): void {
    this.#draw(null);
  }

  // With the keyboard left on what can be done now about offers with `focused`, as the button pressed is gone.
  #draw(focused: string | null): void {
    this.#transport
      .request(new Intelligence())
      .then((rows: IntelligenceRow[]) => this.#show(rows, focused))
      // Not answered: the player has been told, and an empty report would only be in the way (#580).
      .catch((error) => {
        if (this.element().isConnected) {
          this.close();
        }

        unlessRequestFailed(error);
      });
  }

  #show(rows: IntelligenceRow[], focused: string | null): void {
    const shown =
        this.#civilization === null
          ? rows
          : rows.filter((row) => row.civilization === this.#civilization),
      within = this.element()
        .querySelector(':scope > .body')
        ?.contains(document.activeElement);

    this.#rows = rows;

    super.update(
      shown.length === 0
        ? s(`<p>${t('IntelligenceReport.empty')}</p>`)
        : s(
            '<div></div>',
            ...shown.map((row) =>
              renderIntelligenceRow(
                row,
                betweenTurns()
                  ? null
                  : (chosen) => {
                      this.#transport.send('action', {
                        name: 'OpenTalks',
                        civilization: chosen.civilization,
                      });

                      this.close();
                    },
                offerLines(row, this.#transport, () =>
                  this.#draw(row.civilization)
                ),
                this.#player === null
                  ? null
                  : relationStatus(row.civilization, {
                      player: this.#player,
                      transport: this.#transport,
                    }),
                (status) => status.window?.open(this)
              )
            )
          )
    );

    if (focused !== null) {
      this.element()
        .querySelectorAll('section.civilization')
        .item(shown.findIndex(({ civilization }) => civilization === focused))
        ?.querySelector<HTMLElement>('button.offer')
        ?.focus();
    } else if (within) {
      // On a button that's gone: the keys stay the report's.
      this.element().focus();
    }
  }
}

export default IntelligenceReport;
