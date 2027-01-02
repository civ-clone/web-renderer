import {
  IntelligenceDetails,
  IntelligenceRow,
} from '@civ-clone/ui-protocol/reports';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import Intelligence from '@civ-clone/ui-protocol/Requests/Intelligence';
import ReportTable from '@civ-clone/ui-component-report-table/ReportTable';
import Transport from '@civ-clone/ui-client/Transport';
import { advanceNames } from '@civ-clone/ui-client/lib/advances';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { button } from '@civ-clone/ui-component-button/button';
import { civilizationPlural, leaderName } from '@civ-clone/ui-client/lib/names';
import {
  OfferLine,
  betweenTurns,
  offerLines,
  redrawWithTurn,
} from '@civ-clone/ui-client/lib/offers';
import { nationCell } from './lib/nationCell';
import { s } from '@dom111/element';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import {
  RelationStatus,
  relationStatus,
} from '@civ-clone/ui-client/lib/relationStatuses';
import { Player } from '@civ-clone/ui-protocol/types';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import {
  attitudeName,
  reputationName,
  titledLeader,
  treatyRank,
} from '@civ-clone/ui-client/lib/relations';

const leaderLabel = (
  leader: string | null,
  title: string | null = null
): string =>
  leader === null
    ? t('IntelligenceReport.unknown')
    : titledLeader(leaderName(leader), title);

// How we stand: the treaty between us, or what a plugin says in its place, and how they feel toward us where the rules
//  keep it (Civ2's, Civ3's).
const relations = (
  { treaty, attitude }: IntelligenceRow,
  standing: string = t(`ReportTable.Intelligence.${treaty}`)
): string =>
  attitude === null
    ? standing
    : t('ReportTable.Intelligence.relations-attitude', {
        treaty: standing,
        attitude: attitudeName(attitude),
      });

const governmentName = (row: IntelligenceRow): string =>
  row.details?.government
    ? t(`${row.details.government}.name`, {
        defaultValue: row.details.government,
        ns: 'government',
      })
    : '';

// Whose embassy: ours tells us their details (`details`), theirs tells them ours.
const embassy = ({ details, theirEmbassy }: IntelligenceRow): string =>
  t(
    `ReportTable.Intelligence.embassy-${
      details !== null
        ? theirEmbassy
          ? 'both'
          : 'ours'
        : theirEmbassy
        ? 'theirs'
        : 'none'
    }`
  );

const nation = (row: IntelligenceRow): HTMLElement =>
  nationCell(row.colors, civilizationPlural(row.civilization));

const leader = (row: IntelligenceRow): HTMLElement => {
  const traits = row.details?.traits ?? [];

  return s(
    '<span></span>',
    leaderLabel(row.leader, row.leaderTitle),
    ...(traits.length === 0
      ? []
      : [
          s(
            '<span class="ui-report-detail"></span>',
            ` (${traits
              .map((trait) =>
                t(`IntelligenceReport.trait.${trait}`, { defaultValue: trait })
              )
              .join(', ')})`
          ),
        ])
  );
};

const line = (text: string): HTMLElement => s('<p></p>', text);

/**
 * What only an embassy tells you, under the table, for the civilization chosen in it, and a way to open talks with them
 *  where the rules let you (`talks`, Civ2's: `onTalks` sends the emissary).
 */
export const renderIntelligenceDetails = (
  row: IntelligenceRow,
  onTalks: ((row: IntelligenceRow) => void) | null = null,
  // Offers with them, where a person plays them (#1835).
  offers: OfferLine[] = []
): HTMLElement => {
  const section = s(
    '<section class="ui-report-details"></section>',
    s(
      '<h3 class="ui-report-details-title"></h3>',
      plainText('IntelligenceReport.subject', {
        nation: civilizationPlural(row.civilization),
      })
    ),
    ...(row.details === null
      ? [line(t('IntelligenceReport.no-embassy'))]
      : embassyDetails(row.details))
  );

  if (row.talks && onTalks !== null) {
    const talks = button(t('IntelligenceReport.talks'), {
      variant: 'primary',
      className: 'ui-report-talks',
    }) as HTMLButtonElement;

    talks.addEventListener('click', () => onTalks(row));
    section.append(s('<p></p>', talks));
  }

  if (row.tooSoonToTalk) {
    section.append(line(t('IntelligenceReport.too-soon')));
  }

  offers.forEach(({ text, label, does }) => {
    const offer = button(label, {
      className: 'ui-report-offer',
    }) as HTMLButtonElement;

    offer.addEventListener('click', does);

    if (text !== null) {
      section.append(line(text));
    }

    section.append(s('<p></p>', offer));
  });

  return section;
};

const embassyDetails = ({
  capital,
  foreignAffairs,
  advances,
  reputation,
  age,
}: IntelligenceDetails): HTMLElement[] => [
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
  ...(reputation === null
    ? []
    : [
        line(
          t('IntelligenceReport.reputation', {
            reputation: reputationName(reputation),
          })
        ),
      ]),
  line(
    capital === null
      ? t('IntelligenceReport.no-capital')
      : plainText('IntelligenceReport.capital', {
          // As text, so `Xi'an` doesn't show as `Xi&#39;an`.
          city: cityNameText({
            name: capital.name,
            originalPlayer: { civilization: { _: capital.civilization } },
          }),
        })
  ),
  s(
    '<div></div>',
    s('<h4></h4>', t('IntelligenceReport.foreign-affairs')),
    ...(foreignAffairs.length === 0
      ? [line(t('IntelligenceReport.no-foreign-affairs'))]
      : foreignAffairs.map(({ civilization, treaty }) =>
          line(
            plainText(`IntelligenceReport.at-${treaty}`, {
              nation:
                civilization === null
                  ? t('Generic.unknown-civilization')
                  : plainText('IntelligenceReport.the', {
                      nation: civilizationPlural(civilization),
                    }),
            })
          )
        ))
  ),
  s(
    '<div></div>',
    s('<h4></h4>', t('IntelligenceReport.technologies')),
    line(
      advances.length === 0
        ? t('IntelligenceReport.no-technologies')
        : advanceNames(advances).join(', ')
    )
  ),
];

/**
 * The Intelligence Report (F3) under the new interface (#744): a row for each civilization we've met, with its leader,
 *  our relations, the embassies between us and, where we have one, its government, treasury and units. A row opens
 *  what our embassy tells us of its foreign affairs and technologies, under the table, and a window about it where a
 *  plugin has one (`relationStatuses`), which also says how we stand.
 */
export class IntelligenceTable extends FilterableWindow {
  // The civilization shown under the table, once an offer has been made, withdrawn or answered there.
  #chosen: string | null = null;
  // Whether the report is being asked for again as something was done about an offer.
  #focusOffer = false;
  #civilization: string | null;
  // As the engine last sent them.
  #rows: IntelligenceRow[] = [];
  // The row whose details are under the table.
  #detailed: IntelligenceRow | null = null;
  #details: HTMLElement = s(
    '<div class="ui-report-details-area" aria-live="polite"></div>'
  );
  #empty: HTMLElement = s(
    `<p class="ui-report-note" hidden>${t('IntelligenceReport.empty')}</p>`
  );
  #player: Player | null;
  // How we stand with those a plugin answers for, by civilization, as the rows were last drawn.
  #statuses = new Map<string, RelationStatus>();
  #table: ReportTable<IntelligenceRow>;
  #transport: Transport;

  /** Every civilization you've met, or only `civilization`'s when it's given (as when an embassy is established). */
  constructor(
    transport: Transport,
    civilization: string | null = null,
    player: Player | null = null
  ) {
    // `intelligence-report` for the window's eyebrow, as the classic report has.
    super(t('IntelligenceReport.title'), s('<div></div>'), {
      classes: ['intelligence-report', 'ui-report'],
      rowSelector: 'tbody tr',
    });

    this.#civilization = civilization;
    this.#player = player;
    this.#transport = transport;
    this.#table = new ReportTable<IntelligenceRow>({
      columns: [
        {
          key: 'civilization',
          heading: t('ReportTable.Intelligence.civilization'),
          header: true,
          cell: nation,
          sortValue: ({ civilization }) => civilizationPlural(civilization),
        },
        {
          key: 'leader',
          heading: t('ReportTable.Intelligence.leader'),
          cell: leader,
          sortValue: ({ leader, leaderTitle }) =>
            leaderLabel(leader, leaderTitle),
        },
        {
          key: 'relations',
          heading: t('ReportTable.Intelligence.relations'),
          cell: (row) =>
            relations(row, this.#statuses.get(row.civilization)?.text),
          sortValue: ({ civilization, treaty }) =>
            this.#statuses.get(civilization)?.rank ?? treatyRank(treaty),
          sortFirst: 'ascending',
          tone: ({ civilization, treaty }) => {
            const status = this.#statuses.get(civilization);

            return status !== undefined
              ? status.tone ?? null
              : treaty === 'war'
              ? 'negative'
              : null;
          },
        },
        {
          key: 'embassy',
          heading: t('ReportTable.Intelligence.embassy'),
          cell: embassy,
          sortValue: embassy,
        },
        {
          key: 'government',
          heading: t('ReportTable.Intelligence.government'),
          cell: governmentName,
          sortValue: governmentName,
        },
        {
          key: 'treasury',
          heading: t('ReportTable.Intelligence.treasury'),
          kind: 'number',
          // Unknown without an embassy: nothing, rather than 0.
          cell: ({ details }) => details?.gold ?? null,
          sortValue: ({ details }) => details?.gold ?? -1,
        },
        {
          key: 'units',
          heading: t('ReportTable.Intelligence.units'),
          kind: 'number',
          cell: ({ details }) => details?.units ?? null,
          sortValue: ({ details }) => details?.units ?? -1,
        },
      ],
      label: t('IntelligenceReport.title'),
      rowKey: ({ civilization }) => civilization,
      open: (row) => {
        this.#showDetails(row);
        this.#statuses.get(row.civilization)?.window?.open(this);
      },
    });

    super.update(
      s('<div></div>', this.#empty, this.#table.element(), this.#details)
    );

    redrawWithTurn(this, () => this.#turnChanged());

    this.update();
  }

  table(): ReportTable<IntelligenceRow> {
    return this.#table;
  }

  /** Draws `rows`: what the engine sent. */
  show(rows: IntelligenceRow[]): void {
    const shown =
      this.#civilization === null
        ? rows
        : rows.filter((row) => row.civilization === this.#civilization);

    this.#rows = shown;
    this.#statuses.clear();
    shown.forEach(({ civilization }) => {
      const status =
        this.#player === null
          ? null
          : relationStatus(civilization, {
              player: this.#player,
              transport: this.#transport,
            });

      if (status !== null) {
        this.#statuses.set(civilization, status);
      }
    });

    this.#empty.hidden = shown.length > 0;
    this.#table.element().hidden = shown.length === 0;
    this.#table.update(shown);

    // An embassy just established: what it tells us, straight away. Or the one whose offers have changed.
    const chosen = shown.find(
      ({ civilization }) =>
        civilization ===
        (this.#chosen ?? this.#detailed?.civilization ?? this.#civilization)
    );

    if (chosen !== undefined) {
      this.#showDetails(chosen);
    }

    // The button pressed is gone, with what can be done now in its place.
    if (this.#focusOffer) {
      this.#focusOffer = false;
      this.#details
        .querySelector<HTMLElement>('button.ui-report-offer')
        ?.focus();
    }

    this.reread();
  }

  // What can be sent from the details goes as the turn ends, and is asked for afresh as the next starts (#2344): for
  //  every row, whichever's details are shown, as any may be opened then.
  #turnChanged(): void {
    const sends = ({
        mayDeclareWar,
        offers,
        talks,
      }: IntelligenceRow): boolean =>
        Boolean(mayDeclareWar !== undefined || offers || talks),
      row = this.#detailed;

    if (!betweenTurns()) {
      if (this.#rows.some(sends)) {
        // Whichever's details are shown once it's answered.
        this.#chosen = null;
        this.update();
      }

      return;
    }

    if (row === null || !sends(row)) {
      return;
    }

    const within = this.#details.contains(document.activeElement);

    this.#showDetails(row);

    // On a button that's gone: back to the row it was about.
    if (within) {
      this.#table.rowElement(row.civilization)?.focus();
    }
  }

  #showDetails(row: IntelligenceRow): void {
    this.#detailed = row;
    this.#details.replaceChildren(
      renderIntelligenceDetails(
        row,
        betweenTurns() ? null : (chosen) => this.#openTalks(chosen),
        offerLines(row, this.#transport, () => this.#offersChanged(row))
      )
    );
  }

  // Asks again for what an offer made, withdrawn or answered has changed, with the same civilization shown.
  #offersChanged({ civilization }: IntelligenceRow): void {
    this.#chosen = civilization;
    this.#focusOffer = true;
    this.update();
  }

  // Sends an emissary (M2d): the talks open in their own window, so the report makes way for them.
  #openTalks(row: IntelligenceRow): void {
    this.#transport.send('action', {
      name: 'OpenTalks',
      civilization: row.civilization,
    });

    this.close();
  }

  // Asked for afresh each time the report opens; it doesn't follow the game while it's open.
  override update(): void {
    this.#transport
      .request(new Intelligence())
      .then((rows: IntelligenceRow[]) => this.show(rows))
      // Not answered: the player has been told, and an empty report would only be in the way (#580).
      .catch((error) => {
        if (this.element().isConnected) {
          this.close();
        }

        unlessRequestFailed(error);
      });
  }
}

export default IntelligenceTable;
