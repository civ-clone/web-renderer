import GameSetup, {
  FinishedHandler,
  GameSetupPreset,
  RANDOM,
  SeatKind,
  SeatState,
  SetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import {
  cell,
  civilizationOptions,
  holdInput,
  holdSelect,
  leaderName,
  option,
  select,
  worldChoiceSelects,
} from '@civ-clone/ui-menus/lib/setupControls';
import {
  personalityControls,
  showsPersonality,
} from '@civ-clone/ui-menus/lib/personalityControls';
import cityStatesSection, {
  CityStatesSection,
} from '@civ-clone/ui-menus/lib/cityStatesSection';
import { cityStateColour } from '@civ-clone/ui-protocol/lib/cityState';
import { requestGameSetupData } from '@civ-clone/ui-menus/lib/pluginSets';
import { difficultyLabels } from '@civ-clone/ui-client/lib/difficulty';
import { elementId, h } from '@civ-clone/ui-widgets/lib/html';
import { ruleSetsSection } from '@civ-clone/ui-menus/lib/ruleSetControls';
import setupSwitch from '@civ-clone/ui-menus/lib/setupSwitch';
import mapViewSelect from '@civ-clone/ui-menus/lib/mapViewControl';
import startFromSetup, {
  cancelStartOnClose,
  startLabel,
} from '@civ-clone/ui-menus/lib/setupStart';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import Transport from '@civ-clone/ui-client/Transport';
import Window from '@civ-clone/ui-component-window/Window';
import button from '@civ-clone/ui-component-button/button';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { s } from '@dom111/element';
import { supportedTopologies } from '@civ-clone/ui-map/lib/supportedTopologies';
import { t } from 'i18next';

// Each seat's kind, in the order the toggle shows them.
const kinds: SeatKind[] = ['human', 'computer'];

// A field: its label, the control, and a muted line under it or a unit after it.
const field = (
  label: string,
  control: HTMLElement,
  {
    hint = null,
    unit = null,
  }: { hint?: HTMLElement | null; unit?: string | null } = {}
): HTMLElement =>
  s(
    `<div class="ui-field"><label for="${elementId(
      control
    )}">${label}</label></div>`,
    s(
      '<div class="ui-field-control"></div>',
      control,
      ...(unit === null
        ? []
        : [s(`<span class="ui-field-unit">${unit}</span>`)])
    ),
    ...(hint === null ? [] : [hint])
  );

const numberInput = (
  name: string,
  value: unknown,
  attributes: string
): HTMLInputElement =>
  s<HTMLInputElement>(
    `<input name="${name}" type="number" value="${value}" ${attributes}>`
  );

/** A civilization's colours as a swatch, or a neutral one while it's left to chance, ringed for a city state's. */
export const civilizationSwatch = (
  colours: string[] | null,
  cityState: boolean = false
): HTMLElement => {
  const swatch = s('<span class="ui-civ-swatch" aria-hidden="true"></span>');

  if (cityState) {
    swatch.classList.add('city-state');
    swatch.style.setProperty('--swatch-ring', cityStateColour);
  }

  if (colours === null || colours.length === 0) {
    swatch.classList.add('random');

    return swatch;
  }

  // The civilization's own colours, which are data, not the theme's.
  swatch.style.setProperty('--swatch-first', colours[0]!);
  swatch.style.setProperty('--swatch-second', colours[1] ?? colours[0]!);

  return swatch;
};

/**
 * The game setup under the new interface (#750): the world as labelled fields, the difficulty with a line on what
 *  it means, and the seats, each with its civilization's colours, a Human / Computer toggle and a quiet Remove. Start
 *  is the footer's primary. Only the seats scroll. `GameSetupWindow` is the classic one.
 */
export class GameSetupForm extends Window {
  #onFinished?: FinishedHandler;
  #setup: GameSetup;
  #transport: Transport;

  #addSeat!: HTMLButtonElement;
  #cityStates: CityStatesSection | null = null;
  #difficultySelect!: HTMLSelectElement;
  #difficultyHint!: HTMLElement;
  #gridSelect!: HTMLSelectElement;
  #heightInput!: HTMLInputElement;
  #landInputs: HTMLInputElement[] = [];
  // In the land's place, for rules with choices of their own about the world.
  #worldChoices: { label: string; control: HTMLSelectElement }[] = [];
  // Why the size and land are held while Earth is chosen (#2043).
  #earthHint!: HTMLElement;
  #mapSelect!: HTMLSelectElement;
  #seatsBody!: HTMLTableSectionElement;
  #seatsNote!: HTMLElement;
  #startButton!: HTMLButtonElement;
  #widthInput!: HTMLInputElement;

  constructor(
    transport: Transport,
    data: SetupData,
    onFinished?: FinishedHandler,
    preset: GameSetupPreset = {}
  ) {
    super(t('GameSetup.title'), s('<div class="ui-game-setup"></div>'), {
      classes: ['game-setup-window', 'ui-game-setup-window'],
      modal: true,
    });

    this.#onFinished = onFinished;
    this.#setup = new GameSetup(data, preset, supportedTopologies());
    this.#transport = transport;

    this.#build(preset);

    // Closed while a start waits on a rule set switched a moment ago: it doesn't start (#954).
    cancelStartOnClose(this, this.#setup);
  }

  /**
   * Asks the worker what there is to choose from, for the game `preset` names when there is more than one (#668), then
   *  shows the form.
   */
  static async ask(
    transport: Transport,
    onFinished?: FinishedHandler,
    preset: GameSetupPreset = {}
  ): Promise<GameSetupForm> {
    const setup = new GameSetupForm(
      transport,
      await requestGameSetupData(transport, preset),
      onFinished,
      preset
    );

    return setup;
  }

  /** The seats a game has, as the form holds them. */
  seats(): SeatState[] {
    return this.#setup.seats.map((seat) => ({ ...seat }));
  }

  #build(preset: GameSetupPreset): void {
    // Made first, for the Rules section to hold while the rule sets have a problem that blocks (#954).
    const start = (this.#startButton = h(
      button(t(startLabel(this.#setup)), {
        variant: 'primary',
        className: 'start',
      }),
      {
        click: () => this.#start(),
      }
    ));

    // Which game (#668), and which of its rules (#1248), in the Rules section: another is another setup, with that
    //  game's civilizations and levels, in this one's place.
    const switchGame = setupSwitch(
      this,
      this.#setup,
      (kept) =>
        GameSetupForm.ask(this.#transport, this.#onFinished, {
          ...preset,
          advanced: advanced.open,
          ...kept,
        }),
      preset
    );

    const setup = this.#setup,
      data = setup.data,
      // The grids a map can be drawn on that the game can be played on (#1249): Civ2's on those its art is for.
      gridChoices = setup.gridChoices(supportedTopologies()),
      grids = gridChoices.length === 0 ? [setup.topologyId] : gridChoices,
      advanced = s<HTMLDetailsElement>(
        `<details class="ui-game-setup-advanced"${
          preset.advanced ? ' open' : ''
        }></details>`,
        s(`<summary>${t('GameSetup.advanced')}</summary>`)
      ),
      // Made, not parsed: `s()` parses inside a `<div>`, where a browser drops a bare `<thead>` or `<tr>`.
      table = document.createElement('table'),
      head = document.createElement('thead'),
      headRow = document.createElement('tr'),
      // The rule sets the game can be started with or without (#158), when the rules offer any.
      rules = ruleSetsSection(
        setup,
        this.#transport,
        'ui-game-setup-rules rule-sets-section',
        start,
        data.game === undefined
          ? undefined
          : { choice: data.game, switchTo: switchGame }
      );

    table.className = 'ui-game-setup-seats';
    headRow.append(
      ...[
        'GameSetup.seat',
        'GameSetup.kind',
        // Each player chooses the rest as they join a game that is made elsewhere (#165).
        ...(setup.madeElsewhere()
          ? []
          : [
              'GameSetup.name',
              'GameSetup.civilization',
              'GameSetup.leader',
              ...(data.aiClients.length > 1 ? ['GameSetup.ai'] : []),
            ]),
        '',
      ].map((key) => {
        const heading = document.createElement('th');

        heading.scope = 'col';
        heading.textContent = key ? t(key) : '';

        return heading;
      })
    );
    head.append(headRow);
    this.#seatsBody = document.createElement('tbody');
    table.append(head, this.#seatsBody);

    this.#gridSelect = select(
      'topologyId',
      grids.map((grid) =>
        option(grid, t(`Grid.${grid}`), {
          selected: grid === setup.topologyId,
        })
      )
    );
    this.#mapSelect = select('map', []);

    const mapView = mapViewSelect();
    this.#difficultySelect = select(
      'difficulty',
      difficultyLabels(data.difficulties).map(({ label, value }) =>
        option(value, label, {
          selected: value === setup.difficulty,
        })
      )
    );
    this.#difficultyHint = s('<p class="ui-field-hint"></p>');
    this.#widthInput = numberInput('width', setup.width, 'step="1" min="1"');
    this.#heightInput = numberInput('height', setup.height, 'step="1" min="1"');
    this.#worldChoices = worldChoiceSelects(setup);
    this.#landInputs = (
      this.#worldChoices.length > 0
        ? []
        : ([
            ['landCoverage', 'step="0.01" min="0"'],
            ['landSize', 'step="0.01" min="0"'],
            ['maxIterations', 'step="1" min="1"'],
          ] as const)
    ).map(([name, attributes]) => {
      const input = numberInput(name, setup.land[name], attributes);

      return h(input, {
        input: () => (setup.land[name] = input.value),
      });
    });
    this.#seatsNote = s('<p class="ui-game-setup-note"></p>');
    this.#addSeat = h(
      button(t('GameSetup.add-seat'), { className: 'ui-game-setup-add' }),
      {
        click: () => {
          setup.addSeat();

          this.#renderSeats();
        },
      }
    );
    // Only where the game's rules have city states (#2299): a number of their own, taking none of the seats.
    this.#cityStates = cityStatesSection(
      setup,
      {
        stepButton: (sign, title) => button(sign, { title }),
        tableClass: 'ui-game-setup-seats',
        removeButton: (title) =>
          button(glyph('close'), {
            variant: 'icon',
            className: 'btn-quiet ui-game-setup-remove',
            title,
          }),
        civilization: (setup, seat, choice) =>
          s(
            '<div class="ui-game-setup-civilization"></div>',
            civilizationSwatch(setup.civilization(seat)?.colours ?? null, true),
            choice
          ),
      },
      () => this.#renderSeats()
    );

    h(this.#gridSelect, {
      change: () => {
        setup.chooseGrid(this.#gridSelect.value as TopologyId);

        this.#renderMap();
      },
    });
    h(this.#mapSelect, {
      change: () => {
        setup.chooseMap(this.#mapSelect.value);

        this.#renderMap();
      },
    });
    h(this.#difficultySelect, {
      change: () => {
        setup.difficulty = this.#difficultySelect.value;

        this.#renderDifficulty();
      },
    });

    // A size typed in is a custom world: the map says so, and once it's typed, the seats follow it.
    [this.#widthInput, this.#heightInput].forEach((input) =>
      h(input, {
        input: () => {
          // Either box can be what fixes a problem shown on the other (the squares in all, #1175).
          this.#widthInput.setCustomValidity('');
          this.#heightInput.setCustomValidity('');

          setup.setCustomSize(
            Number(this.#widthInput.value),
            Number(this.#heightInput.value)
          );

          this.#renderMap();
        },
        change: () => {
          setup.settleCustomSize();

          this.#renderMap();
        },
      })
    );

    this.#earthHint = s(
      `<p class="ui-field-hint">${t('GameSetup.earth-holds-size')}</p>`
    );

    advanced.append(
      this.#earthHint,
      s(
        '<div class="ui-game-setup-fields"></div>',
        ...(
          [
            [
              this.#widthInput,
              'CustomizeWorld.width',
              'GameSetup.unit-squares',
            ],
            [
              this.#heightInput,
              'CustomizeWorld.height',
              'GameSetup.unit-squares',
            ],
            ...(this.#landInputs.length === 0
              ? []
              : [
                  [
                    this.#landInputs[0],
                    'CustomizeWorld.land-coverage',
                    'GameSetup.unit-share',
                  ],
                  [this.#landInputs[1], 'CustomizeWorld.land-size', null],
                  [
                    this.#landInputs[2],
                    'CustomizeWorld.max-iterations',
                    'GameSetup.unit-passes',
                  ],
                ]),
          ] as [HTMLInputElement, string, string | null][]
        ).map(([input, label, unit]) =>
          field(t(label), input, { unit: unit === null ? null : t(unit) })
        ),
        ...this.#worldChoices.map(({ label, control }) => field(label, control))
      )
    );

    this.update(
      s(
        '<div class="ui-game-setup"></div>',
        s(
          '<section class="ui-game-setup-world"></section>',
          // The game and its rules first (#1248): the world's sizes, levels and civilizations are that game's.
          ...(rules === null ? [] : [rules]),
          ...(grids.length > 1
            ? [field(t('GameSetup.grid'), this.#gridSelect)]
            : []),
          field(t('GameSetup.map'), this.#mapSelect),
          ...(mapView === null
            ? []
            : [
                field(t('GameSetup.view'), mapView, {
                  hint: s(
                    `<p class="ui-field-hint">${t('GameSetup.view-hint')}</p>`
                  ),
                }),
              ]),
          field(t('GameSetup.difficulty'), this.#difficultySelect, {
            hint: this.#difficultyHint,
          }),
          advanced
        ),
        s(
          '<section class="ui-game-setup-seating"></section>',
          s(
            '<div class="ui-game-setup-seats-heading"></div>',
            s(`<h4>${t('GameSetup.seats')}</h4>`),
            this.#seatsNote
          ),
          s('<div class="ui-game-setup-table"></div>', table),
          s('<div class="ui-game-setup-adds"></div>', this.#addSeat)
        ),
        ...(this.#cityStates === null ? [] : [this.#cityStates.element]),
        // Moved into the window's footer, Start as its primary (#738).
        s('<footer></footer>', start)
      )
    );

    this.#renderMap();
    this.#renderDifficulty();

    this.on('keydown', (event) => {
      // Not from a select, a button, a toggle, a rule set's checkbox or the Advanced summary, which Enter works or
      //  which it would be a surprise to start a game from, nor mid-composition.
      if (
        event.key === 'Enter' &&
        !event.repeat &&
        !event.isComposing &&
        !(event.target instanceof HTMLSelectElement) &&
        !(event.target instanceof HTMLButtonElement) &&
        !(
          event.target instanceof HTMLInputElement &&
          ['checkbox', 'radio'].includes(event.target.type)
        ) &&
        !(
          event.target instanceof HTMLElement && event.target.closest('summary')
        )
      ) {
        void this.#start();

        event.preventDefault();
        event.stopPropagation();
      }
    });
  }

  // What the chosen level is, in a line: nothing for a level the translations don't describe.
  // What the level chosen means: the easiest and the toughest of those the rules send say so, as the level's label
  //  does, whatever they are called (Civ2 has one beyond Emperor); any other has its own line, if it has one.
  #renderDifficulty(): void {
    const name = this.#setup.difficulty,
      levels = [...this.#setup.data.difficulties].sort(
        (a, b) => a.level - b.level
      ),
      position =
        levels.length < 2
          ? null
          : levels[0]!.name === name
          ? 'easiest'
          : levels[levels.length - 1]!.name === name
          ? 'toughest'
          : null;

    this.#difficultyHint.textContent = !name
      ? ''
      : position !== null
      ? t(`GameSetup.difficulty-summary.${position}`, { defaultValue: '' })
      : t(`GameSetup.difficulty-summary.${name}`, { defaultValue: '' });
    this.#difficultyHint.hidden = this.#difficultyHint.textContent === '';
  }

  // The map list, grouped: this grid's sizes, Earth's, and the custom size when one is typed. Earth's land is the map's,
  //  so those fields are held while it's chosen, and the grid too for an Earth on the game's own grid alone (Civ2's):
  //  Civilization's is on square or hex (#1555).
  #renderMap(): void {
    const setup = this.#setup,
      current = setup.map(),
      groups = new Map<string, HTMLElement>();

    setup.maps().forEach(({ value, label, group }) => {
      if (!groups.has(group)) {
        const element = document.createElement('optgroup');

        element.label = t(`GameSetup.map-group.${group}`);
        groups.set(group, element);
      }

      groups
        .get(group)!
        .append(option(value, label, { selected: value === current }));
    });

    this.#mapSelect.replaceChildren(...groups.values());
    this.#gridSelect.value = setup.topologyId;
    this.#gridSelect.disabled = setup.earthHoldsGrid();
    this.#earthHint.hidden = !setup.earth;
    [this.#widthInput, this.#heightInput, ...this.#landInputs].forEach(
      (input) => holdInput(input, setup.earth, this.#earthHint)
    );
    this.#worldChoices.forEach(({ control }) =>
      holdSelect(control, setup.earth, this.#earthHint)
    );

    if (document.activeElement !== this.#widthInput) {
      this.#widthInput.value = String(setup.width);
    }

    if (document.activeElement !== this.#heightInput) {
      this.#heightInput.value = String(setup.height);
    }

    this.#renderSeats();
  }

  #renderSeats(): void {
    // Once the map or a choice has changed, the civilizations the rules keep off the map beside the others' (#2298):
    //  the seats are drawn again when they're answered, if they changed.
    this.#setup
      .askRuledOut(this.#transport)
      .then((changed) => changed && !this.#setup.closed && this.#renderSeats());

    const setup = this.#setup,
      // The rows are rebuilt, so whatever had the focus is put back by its row and control: the toggle by its checked
      //  radio, which the arrow keys have just moved to, and anything else by its name.
      active = document.activeElement,
      focused =
        active instanceof HTMLElement && this.#seatsBody.contains(active)
          ? {
              row: Array.from(this.#seatsBody.children).indexOf(
                active.closest('tr')!
              ),
              control:
                active instanceof HTMLInputElement && active.type === 'radio'
                  ? 'input[type=radio]:checked'
                  : `[name="${active.getAttribute('name')}"]`,
            }
          : null;

    this.#seatsBody.replaceChildren(
      ...setup.seats
        .filter(({ cityState }) => !cityState)
        .flatMap((seat, index) => this.#row(seat, index))
    );

    this.#addSeat.disabled = !setup.canAddSeat();
    this.#cityStates?.render();
    this.#seatsNote.textContent = setup.watched() ? t('GameSetup.watched') : '';
    this.#seatsNote.hidden = !setup.watched();

    // The same row, or the last when it was the one removed; failing its control, the first in it that takes the
    //  focus.
    if (focused) {
      const found =
          this.#seatsBody.children[
            Math.min(focused.row, this.#seatsBody.children.length - 1)
          ],
        // A seat's control goes back to a seat's row: past the last, that's above its dials (#2361), where they're open.
        row =
          found?.classList.contains('setup-personality-row') &&
          !focused.control.startsWith('[name="place-') &&
          !focused.control.startsWith('[name="reset-') &&
          !focused.control.startsWith('[name="personality-')
            ? found.previousElementSibling
            : found;

      (
        row?.querySelector<HTMLElement>(`${focused.control}:not(:disabled)`) ??
        row?.querySelector<HTMLElement>(
          'input[type=radio]:checked, select, input:not(:disabled):not([hidden]), button:not(:disabled)'
        ) ??
        this.#addSeat
      ).focus();
    }
  }

  // A seat's row, and the row of its personality's dials under it while they're open.
  #row(seat: SeatState, index: number): HTMLTableRowElement[] {
    const setup = this.#setup,
      data = setup.data,
      number = index + 1,
      civilization = setup.civilization(seat),
      leaders = civilization?.leaders ?? [],
      // A segmented toggle of radio buttons, named for the row so each row is its own group: the browser's own keys
      //  move between them.
      toggle = s(
        `<div class="ui-segmented" role="radiogroup" aria-label="${t(
          'GameSetup.kind'
        )} ${number}"></div>`,
        ...kinds.map((kind) => {
          const input = s<HTMLInputElement>(
            `<input type="radio" name="kind-${number}" value="${kind}"${
              seat.kind === kind ? ' checked' : ''
            }>`
          );

          // Checked in the markup as well as the property: linkedom's `:checked`, which the focus is put back by, reads
          //  the attribute.
          input.checked = seat.kind === kind;
          input.disabled = kind === 'human' && !setup.canBeHuman(seat);

          h(input, {
            change: () => {
              setup.setKind(seat, kind);

              this.#renderSeats();
            },
          });

          return s(
            '<label class="ui-segment"></label>',
            input,
            s(`<span>${t(`GameSetup.${kind}`)}</span>`)
          );
        })
      ),
      nameInput = s<HTMLInputElement>(
        `<input name="name" type="text" placeholder="${t('GameSetup.name')}"${
          seat.kind === 'human' ? '' : ' hidden'
        }>`
      ),
      civilizationSelect = select(
        'civilization',
        civilizationOptions(setup, seat)
      ),
      // One leader is shown by name; more are offered, with chance among them.
      leader =
        leaders.length === 1
          ? s('<span class="ui-game-setup-leader"></span>')
          : select('leader', [
              option(RANDOM, t('GameSetup.random'), {
                selected: seat.leader === RANDOM,
              }),
              ...leaders.map((name) =>
                option(name, leaderName(name), {
                  selected: seat.leader === name,
                })
              ),
            ]),
      aiSelect = select(
        'ai',
        data.aiClients.map((name) =>
          option(name, name, { selected: seat.ai === name })
        )
      ),
      remove = h(
        button(glyph('close'), {
          variant: 'icon',
          className: 'btn-quiet ui-game-setup-remove',
          title: t('GameSetup.remove-seat'),
          disabled: !setup.canRemoveSeat(seat),
        }),
        {
          click: () => {
            setup.removeSeat(index);

            this.#renderSeats();
          },
        }
      );

    nameInput.value = seat.name;
    // Named, as the row's other controls are, for the focus to come back to it once the rows are drawn again.
    remove.name = 'remove';

    if (leaders.length === 1) {
      leader.textContent = leaderName(leaders[0]!);
    }

    leader.hidden = civilization === null;
    aiSelect.hidden = seat.kind !== 'computer';

    (
      [
        [nameInput, 'GameSetup.name'],
        [civilizationSelect, 'GameSetup.civilization'],
        [leader, 'GameSetup.leader'],
        [aiSelect, 'GameSetup.ai'],
        [remove, 'GameSetup.remove-seat'],
      ] as [HTMLElement, string][]
    ).forEach(([element, key]) =>
      element.setAttribute('aria-label', `${t(key)} ${number}`)
    );

    h(nameInput, { input: () => (seat.name = nameInput.value) });
    h(civilizationSelect, {
      change: () => {
        setup.setCivilization(seat, civilizationSelect.value);

        this.#renderSeats();
      },
    });

    if (leader instanceof HTMLSelectElement) {
      h(leader, {
        change: () => {
          seat.leader = leader.value;

          // The dials left alone follow the leader.
          if (showsPersonality(setup, seat)) {
            this.#renderSeats();
          }
        },
      });
    }

    h(aiSelect, { change: () => (seat.ai = aiSelect.value) });

    const row = document.createElement('tr'),
      heading = document.createElement('th');

    heading.scope = 'row';
    heading.textContent = String(number);
    row.dataset.kind = seat.kind;
    row.append(
      heading,
      cell(toggle),
      ...(setup.madeElsewhere()
        ? []
        : [
            cell(nameInput),
            cell(
              s(
                '<div class="ui-game-setup-civilization"></div>',
                civilizationSwatch(civilization?.colours ?? null),
                civilizationSelect
              )
            ),
            cell(leader),
            ...(data.aiClients.length > 1 ? [cell(aiSelect)] : []),
          ]),
      cell(remove)
    );

    const personality = personalityControls(
      setup,
      this.#transport,
      seat,
      number,
      row.children.length,
      () => this.#renderSeats()
    );

    if (personality.toggle !== null) {
      personality.toggle.classList.add('btn-quiet');
      // Beside the leader, whose it would otherwise be.
      leader.after(personality.toggle);
    }

    return [row, ...(personality.row === null ? [] : [personality.row])];
  }

  async #start(): Promise<void> {
    // Held, and said why, in the Rules section (#954), and while a start is already on its way: Enter is held too.
    if (!this.#setup.canStart()) {
      return;
    }

    const problem = this.#setup.problem(
      this.#widthInput.value,
      this.#heightInput.value
    );

    if (problem !== null) {
      const input =
        problem.field === 'width' ? this.#widthInput : this.#heightInput;

      // Shown where it is: the Advanced section opened if it was closed.
      input.closest('details')?.setAttribute('open', '');
      input.setCustomValidity(t(problem.message, problem.data ?? {}));
      input.reportValidity();

      return;
    }

    // Closed once the game is going ahead: a rule set switched a moment ago can leave the sets with a problem that
    //  keeps it from starting (#954), and then the window stays, showing it.
    await startFromSetup(this, this.#setup, this.#startButton, (goingAhead) =>
      this.#setup.start(this.#transport, this.#onFinished, goingAhead)
    );
  }
}

export default GameSetupForm;
