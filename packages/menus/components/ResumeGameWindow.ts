import AIClients from '@civ-clone/ui-protocol/Requests/AIClients';
import {
  SavedSeat,
  SeatChanges,
  savedSeats,
} from '@civ-clone/ui-protocol/lib/savedSeats';
import { Seat } from '@civ-clone/ui-protocol/lib/seats';
import {
  Handover,
  HandoversCompared,
  compareHandovers,
  handovers,
  opensAs,
} from '@civ-clone/ui-protocol/lib/passedOn';
import {
  handoversSeen,
  seeHandovers,
} from '@civ-clone/ui-client/lib/handovers';
import Transport from '@civ-clone/ui-client/Transport';
import Window from '@civ-clone/ui-component-window/Window';
import {
  cell,
  civilizationName,
  leaderName,
  option,
  select,
} from '../lib/setupControls';
import { h } from '@civ-clone/ui-widgets/lib/html';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import severalPeopleAsked from '@civ-clone/ui-client/lib/severalPeople';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** A seat as the window holds it: the file's, and who plays it now. */
type SeatState = {
  saved: SavedSeat;
  kind: Seat['kind'];
  name: string;
  ai: string;
};

/** What the window gives back: the seats changed, by player id, or `null` when the window was closed instead. */
export type ResumeHandler = (changes: SeatChanges | null) => void;

/**
 * Loading a save shows its seats first (#608): each civilization in the game and who plays it, for a person to take
 * over a computer seat or hand theirs to the computer before the game goes on. City states aren't listed (#2299): only
 * the computer plays one, so there's nothing to choose. The world is as it was saved, so nothing of it is offered; one
 * human seat (#161), unless the game is passed between people (#2128), which isn't offered yet: the window then says
 * whose seat the file opens at. Resume hands back only the seats that changed; closing the window hands back nothing,
 * and no game loads.
 */
export class ResumeGameWindow extends Window {
  #aiClients: string[];
  #done = false;
  #onDone: ResumeHandler;
  // Says who the file opens as, in a game with more than one person in it (#2128).
  #opensAs: HTMLParagraphElement = document.createElement('p');
  #opensAsOf: (people: string[]) => string | undefined;
  // Who the file is for, as it was saved, in a game with more than one person in it.
  #savedFor: string | undefined;
  #seats: SeatState[];
  // What is said of the file beside what this browser has seen of its game: that it is old, or has split.
  #warning: string | null;
  #seatsBody!: HTMLTableSectionElement;

  constructor(
    seats: SavedSeat[],
    aiClients: string[],
    onDone: ResumeHandler,
    // Who the file opens as, of the people given by player id: the file's to say (`opensAs`), as the worker asks it.
    opensAsOf: (people: string[]) => string | undefined = (people) =>
      seats.find(
        ({ current, playerId }) => current && people.includes(playerId)
      )?.playerId ?? people[0],
    warning: string | null = null
  ) {
    super(
      t('ResumeGame.title'),
      s('<div class="game-setup resume-game"></div>'),
      {
        classes: 'resume-game-window',
        modal: true,
      }
    );

    this.#aiClients = aiClients;
    this.#onDone = onDone;
    this.#opensAsOf = opensAsOf;
    this.#warning = warning;
    this.#seats = seats
      .filter(({ seat }) => seat.cityState !== true)
      .map(
        (saved): SeatState => ({
          saved,
          kind: saved.seat.kind,
          name: saved.seat.name ?? '',
          ai: saved.seat.ai ?? aiClients[0] ?? '',
        })
      );

    const people = this.#seats
      .filter((seat) => seat.kind === 'human')
      .map((seat) => seat.saved.playerId);

    this.#savedFor = people.length > 1 ? opensAsOf(people) : undefined;

    this.#build();
  }

  /**
   * What to say of a file whose history of being passed on is `compared` with what this browser remembers, whose last
   *  is `latest`: nothing, unless it is older or the game has split. Names are a file's own, and go in as text.
   */
  static warning(
    compared: HandoversCompared,
    latest: Handover | undefined
  ): string | null {
    const by = ({ computer, name }: Handover): string =>
      computer
        ? name === undefined
          ? plainText('ResumeGame.by-computer-unnamed')
          : plainText('ResumeGame.by-computer', { name })
        : name ?? plainText('ResumeGame.somebody');

    if (compared.is === 'split') {
      return plainText('ResumeGame.split', {
        mine: by(compared.mine),
        mineTurn: compared.mine.turn,
        theirs: by(compared.theirs),
        theirsTurn: compared.theirs.turn,
      });
    }

    return compared.is === 'older' && latest !== undefined
      ? plainText('ResumeGame.old-file', {
          name: by(latest),
          turn: latest.turn,
        })
      : null;
  }

  /** Asks the worker which AI clients there are, shows the file's seats, and settles with what Resume or Close said. */
  static async ask(
    transport: Transport,
    file: Parameters<typeof savedSeats>[0]
  ): Promise<SeatChanges | null> {
    const aiClients = await transport.request(new AIClients());

    // The file's history of being passed on (#2128), beside what this browser has seen of the same game.
    const { game, handovers: filed } = file as {
        game?: unknown;
        handovers?: unknown;
      },
      history = handovers(filed),
      seen = handoversSeen(game),
      compared = compareHandovers(seen, history);

    return new Promise((resolve) => {
      new ResumeGameWindow(
        savedSeats(file),
        aiClients,
        (changes): void => {
          // Played on from here, it is what this browser has seen: a newer file, or the side of a split that was
          //  kept. An old file isn't, so that it is still said to be old the next time.
          if (
            changes !== null &&
            (compared.is === 'newer' || compared.is === 'split')
          ) {
            seeHandovers(game, history);
          }

          resolve(changes);
        },
        (people) => opensAs(file, people),
        ResumeGameWindow.warning(compared, seen.latest[seen.latest.length - 1])
      );
    });
  }

  override close(): void {
    super.close();

    if (!this.#done) {
      this.#done = true;

      this.#onDone(null);
    }
  }

  // The AI clients to choose from: this build's, and the one the file names when this build lacks it, so a seat isn't
  //  changed by being shown.
  #aiOptions(seat: SeatState): string[] {
    return this.#aiClients.includes(seat.ai) || seat.ai === ''
      ? this.#aiClients
      : [...this.#aiClients, seat.ai];
  }

  #build(): void {
    const table = document.createElement('table'),
      head = document.createElement('thead'),
      headRow = document.createElement('tr'),
      showAI =
        this.#aiClients.length > 1 ||
        this.#seats.some((seat) => !this.#aiClients.includes(seat.ai));

    table.className = 'seats';
    headRow.append(
      ...[
        'GameSetup.seat',
        'GameSetup.civilization',
        'GameSetup.leader',
        'GameSetup.kind',
        'GameSetup.name',
        ...(showAI ? ['GameSetup.ai'] : []),
      ].map((key) => {
        const column = document.createElement('th');

        column.scope = 'col';
        column.textContent = t(key);

        return column;
      })
    );
    head.append(headRow);
    this.#seatsBody = document.createElement('tbody');
    table.append(head, this.#seatsBody);

    this.update(
      s(
        '<div class="game-setup resume-game"></div>',
        s(`<p>${t('ResumeGame.intro')}</p>`),
        ...(this.#warning === null ? [] : [this.#warned(this.#warning)]),
        table,
        this.#opensAs,
        h(
          s<HTMLButtonElement>(
            `<button class="btn-primary resume">${t(
              'ResumeGame.resume'
            )}</button>`
          ),
          { click: () => this.#resume() }
        )
      )
    );

    this.#renderSeats(showAI);

    this.on('keydown', (event) => {
      if (
        event.key === 'Enter' &&
        !event.isComposing &&
        !(event.target instanceof HTMLSelectElement) &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        this.#resume();

        event.preventDefault();
        event.stopPropagation();
      }
    });
  }

  // As text, and said to anybody who doesn't see it: a file's names are in it.
  #warned(warning: string): HTMLParagraphElement {
    const said = document.createElement('p');

    said.className = 'resume-warning';
    said.setAttribute('role', 'alert');
    said.textContent = warning;

    return said;
  }

  #renderSeats(showAI: boolean): void {
    const people = this.#seats.filter((seat) => seat.kind === 'human'),
      humanSeated = people.length > 0,
      several = severalPeopleAsked(),
      // As the worker reads it, of the people as they now are (`opensAs`).
      opener = this.#opensAsOf(people.map((seat) => seat.saved.playerId)),
      here = people.find((seat) => seat.saved.playerId === opener),
      unmet = this.#seats.filter((seat) => !seat.saved.known);

    // Opened as anybody but whoever it was saved for, which changing the seats can do, is a step to take knowingly.
    //  With nobody left to open it as, it is only watched.
    const other =
      this.#savedFor !== undefined &&
      opener !== undefined &&
      opener !== this.#savedFor;

    this.#opensAs.hidden = people.length < 2 && !other;
    this.#opensAs.textContent = [
      ...(here === undefined || people.length < 2
        ? []
        : [
            plainText(
              here.name.trim() === ''
                ? 'ResumeGame.opens-as'
                : 'ResumeGame.opens-as-named',
              { name: here.name.trim(), number: this.#seats.indexOf(here) + 1 }
            ),
          ]),
      ...(other ? [plainText('ResumeGame.opens-as-other')] : []),
    ].join(' ');

    this.#seatsBody.replaceChildren(
      ...this.#seats.map((seat, index) => {
        const kindSelect = select('kind', [
            option('human', t('GameSetup.human'), {
              selected: seat.kind === 'human',
              // One human player (#161), unless the game is passed between people (#2128).
              disabled: !several && humanSeated && seat.kind !== 'human',
            }),
            option('computer', t('GameSetup.computer'), {
              selected: seat.kind === 'computer',
            }),
          ]),
          nameInput = s<HTMLInputElement>(
            `<input name="name" type="text" placeholder="${t(
              'GameSetup.name'
            )}"${seat.kind === 'human' ? '' : ' hidden'}>`
          ),
          aiSelect = select(
            'ai',
            this.#aiOptions(seat).map((name) =>
              option(name, name, { selected: seat.ai === name })
            )
          ),
          row = document.createElement('tr'),
          number = cell(),
          civilization = cell(),
          leader = cell();

        nameInput.value = seat.name;
        aiSelect.hidden = seat.kind !== 'computer';
        number.textContent = String(index + 1);
        // A civilization no person's seat has met goes unnamed (#955), numbered among the unmet ones so each can still be
        //  told apart and taken over, whoever plays it now: the seats as saved decide it, not this window's choices.
        civilization.textContent = !seat.saved.known
          ? t('ResumeGame.unmet-player', {
              number: unmet.indexOf(seat) + 1,
            })
          : seat.saved.civilization === null
          ? ''
          : civilizationName(seat.saved.civilization);
        leader.textContent = !seat.saved.known
          ? t('ResumeGame.unknown-leader')
          : seat.saved.leader === null
          ? ''
          : leaderName(seat.saved.leader);

        (
          [
            [kindSelect, 'GameSetup.kind'],
            [nameInput, 'GameSetup.name'],
            [aiSelect, 'GameSetup.ai'],
          ] as [HTMLElement, string][]
        ).forEach(([element, key]) =>
          element.setAttribute('aria-label', `${t(key)} ${index + 1}`)
        );

        h(kindSelect, {
          change: () => {
            seat.kind = kindSelect.value as Seat['kind'];

            this.#renderSeats(showAI);
          },
        });
        h(nameInput, { input: () => (seat.name = nameInput.value) });
        h(aiSelect, { change: () => (seat.ai = aiSelect.value) });

        row.append(
          number,
          civilization,
          leader,
          cell(kindSelect),
          cell(nameInput),
          ...(showAI ? [cell(aiSelect)] : [])
        );

        return row;
      })
    );
  }

  // The seats that differ from the file's: a person's, with their name, or a computer's with its AI (the default
  //  sent as nothing, as the setup sends it). Keyed by the file's player ids as own properties only, whatever they
  //  are called.
  #changes(): SeatChanges {
    const defaultAI = this.#aiClients[0],
      changed = new Map<string, Seat>();

    this.#seats.forEach(({ saved, kind, name, ai }) => {
      const trimmed = name.trim(),
        seat: Seat =
          kind === 'human'
            ? { kind, ...(trimmed === '' ? {} : { name: trimmed }) }
            : { kind, ...(ai === '' || ai === defaultAI ? {} : { ai }) };

      if (
        seat.kind !== saved.seat.kind ||
        (seat.name ?? '') !== (saved.seat.name ?? '').trim() ||
        (seat.ai ?? defaultAI) !== (saved.seat.ai ?? defaultAI)
      ) {
        changed.set(saved.playerId, seat);
      }
    });

    return Object.fromEntries(changed);
  }

  #resume(): void {
    const changes = this.#changes();

    this.#done = true;

    this.close();
    this.#onDone(changes);
  }
}

export default ResumeGameWindow;
