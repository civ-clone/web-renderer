import GameSetup, {
  FinishedHandler,
  GameSetupPreset,
  RANDOM,
  SeatKind,
  SeatState,
  SetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import Transport from '@civ-clone/ui-client/Transport';
import Window from '@civ-clone/ui-component-window/Window';
import { difficultyLabels } from '@civ-clone/ui-client/lib/difficulty';
import { elementId, h } from '@civ-clone/ui-widgets/lib/html';
import { ruleSetsSection } from '@civ-clone/ui-menus/lib/ruleSetControls';
import setupSwitch from '@civ-clone/ui-menus/lib/setupSwitch';
import mapViewSelect from '@civ-clone/ui-menus/lib/mapViewControl';
import startFromSetup, {
  cancelStartOnClose,
  startLabel,
} from '@civ-clone/ui-menus/lib/setupStart';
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
import { requestGameSetupData } from '@civ-clone/ui-menus/lib/pluginSets';
import { s } from '@dom111/element';
import { supportedTopologies } from '@civ-clone/ui-map/lib/supportedTopologies';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { t } from 'i18next';

export { GameSetupPreset, RANDOM };

/**
 * The shared setup, with the classic window's leader rules: choosing a civilization leaves the leader to chance, even a
 *  lone one, and a leader chosen by hand is sent, even a lone one (#868).
 */
class ClassicGameSetup extends GameSetup {
  override setCivilization(seat: SeatState, civilization: string): void {
    seat.civilization = civilization;
    seat.leader = RANDOM;
  }

  override sendsLeader(seat: SeatState): boolean {
    return seat.civilization !== RANDOM && seat.leader !== RANDOM;
  }
}

const numberInput = (
  name: string,
  value: unknown,
  attributes: string
): HTMLInputElement =>
  s<HTMLInputElement>(
    `<input name="${name}" type="number" value="${value}" ${attributes}>`
  );

/**
 * The game setup (#605): the world at the top, and below it the seats, each a human or a computer player with a
 * civilization and leader chosen or left to chance, and for a computer seat the AI that plays it. It sends the world
 * options and the seat list as one `setOptions`, then `start`, as the New Game questions did between them.
 *
 * Reached from the main menu's Customize button, and from Customize World, which opens it with the Advanced section
 * (the world's exact size and land) open. One human seat for now: hot-seat and network play come with #161.
 */
export class GameSetupWindow extends Window {
  #setup: GameSetup;
  #onFinished?: FinishedHandler;
  #transport: Transport;

  #mapSelect!: HTMLSelectElement;
  #gridSelect!: HTMLSelectElement;
  #widthInput!: HTMLInputElement;
  #heightInput!: HTMLInputElement;
  #landInputs: HTMLInputElement[] = [];
  // In the land's place, for rules with choices of their own about the world.
  #worldChoices: { label: string; control: HTMLSelectElement }[] = [];
  // Why the size and land are held while Earth is chosen (#2043).
  #earthHint!: HTMLElement;
  #seatsBody!: HTMLTableSectionElement;
  #cityStates: CityStatesSection | null = null;
  #addSeat!: HTMLButtonElement;
  #startButton!: HTMLButtonElement;

  constructor(
    transport: Transport,
    data: SetupData,
    onFinished?: FinishedHandler,
    preset: GameSetupPreset = {}
  ) {
    super(t('GameSetup.title'), s('<div class="game-setup"></div>'), {
      classes: 'game-setup-window',
      modal: true,
    });

    this.#setup = new ClassicGameSetup(data, preset, supportedTopologies());
    this.#onFinished = onFinished;
    this.#transport = transport;

    this.#build(preset);

    // Closed while a start waits on a rule set switched a moment ago: it doesn't start (#954).
    cancelStartOnClose(this, this.#setup);
  }

  /**
   * Asks the worker what there is to choose from, for the game `preset` names when there is more than one (#668), then
   *  shows the window.
   */
  static async ask(
    transport: Transport,
    onFinished?: FinishedHandler,
    preset: GameSetupPreset = {}
  ): Promise<GameSetupWindow> {
    const setup = new GameSetupWindow(
      transport,
      await requestGameSetupData(transport, preset),
      onFinished,
      preset
    );

    return setup;
  }

  /** The seats a game has, as the window holds them. */
  seats(): SeatState[] {
    return this.#setup.seats.map((seat) => ({ ...seat }));
  }

  #build(preset: GameSetupPreset): void {
    // Made first, for the Rules section to hold while the rule sets have a problem that blocks (#954).
    this.#startButton = h(
      s<HTMLButtonElement>(
        `<button class="btn-primary start">${t(
          startLabel(this.#setup)
        )}</button>`
      ),
      {
        click: () => this.#start(),
      }
    );

    // Which game (#668), and which of its rules (#1248), in the Rules section: another is another setup, with that
    //  game's civilizations and levels, in this one's place.
    const switchGame = setupSwitch(
      this,
      this.#setup,
      (kept) =>
        GameSetupWindow.ask(this.#transport, this.#onFinished, {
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
      difficultySelect = select(
        'difficulty',
        difficultyLabels(data.difficulties).map(({ label, value }) =>
          option(value, label, {
            selected: value === setup.difficulty,
          })
        )
      ),
      advanced = s<HTMLDetailsElement>(
        `<details class="advanced"${preset.advanced ? ' open' : ''}></details>`,
        s(`<summary>${t('GameSetup.advanced')}</summary>`)
      ),
      // The rule sets the game can be started with or without (#158), when the rules offer any.
      rules = ruleSetsSection(
        setup,
        this.#transport,
        'rules rule-sets-section',
        this.#startButton,
        data.game === undefined
          ? undefined
          : { choice: data.game, switchTo: switchGame }
      ),
      // The table parts are made, not parsed: `s()` parses inside a `<div>`, where a browser drops a bare `<thead>` or
      //  `<tr>` (the test DOM doesn't, so a test would not have said).
      table = document.createElement('table'),
      head = document.createElement('thead'),
      headRow = document.createElement('tr');

    table.className = 'seats';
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
        const cell = document.createElement('th');

        cell.scope = 'col';
        cell.textContent = key ? t(key) : '';

        return cell;
      })
    );
    head.append(headRow);
    table.append(head);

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
    this.#seatsBody = document.createElement('tbody');
    this.#addSeat = h(
      s<HTMLButtonElement>(
        `<button class="btn-secondary">${t('GameSetup.add-seat')}</button>`
      ),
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
        stepButton: (sign, title) =>
          s<HTMLButtonElement>(
            `<button class="btn-secondary" title="${title}" aria-label="${title}">${sign}</button>`
          ),
        tableClass: 'seats',
        removeButton: (title) =>
          s<HTMLButtonElement>(
            `<button class="btn-icon remove" title="${title}">${glyph(
              'close'
            )}</button>`
          ),
      },
      () => this.#renderSeats()
    );
    table.append(this.#seatsBody);

    h(difficultySelect, {
      change: () => (setup.difficulty = difficultySelect.value),
    });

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
      `<p class="hint">${t('GameSetup.earth-holds-size')}</p>`
    );

    advanced.append(
      this.#earthHint,
      ...(
        [
          [this.#widthInput, 'CustomizeWorld.width'],
          [this.#heightInput, 'CustomizeWorld.height'],
          ...(this.#landInputs.length === 0
            ? []
            : [
                [this.#landInputs[0], 'CustomizeWorld.land-coverage'],
                [this.#landInputs[1], 'CustomizeWorld.land-size'],
                [this.#landInputs[2], 'CustomizeWorld.max-iterations'],
              ]),
        ] as [HTMLInputElement, string][]
      ).map(([input, label]) =>
        s(
          `<div class="option"><label for="${elementId(input)}">${t(
            label
          )}</label></div>`,
          input
        )
      ),
      ...this.#worldChoices.map(({ label, control }) =>
        s(
          `<div class="option"><label for="${elementId(
            control
          )}">${label}</label></div>`,
          control
        )
      )
    );

    this.update(
      s(
        '<div class="game-setup"></div>',
        s(
          '<div class="world"></div>',
          // The game and its rules first (#1248): the world's sizes, levels and civilizations are that game's.
          ...(rules === null ? [] : [rules]),
          ...(grids.length > 1
            ? [
                s(
                  `<div class="option"><label for="${elementId(
                    this.#gridSelect
                  )}">${t('GameSetup.grid')}</label></div>`,
                  this.#gridSelect
                ),
              ]
            : []),
          s(
            `<div class="option"><label for="${elementId(this.#mapSelect)}">${t(
              'GameSetup.map'
            )}</label></div>`,
            this.#mapSelect
          ),
          ...(mapView === null
            ? []
            : [
                s(
                  `<div class="option"><label for="${elementId(mapView)}">${t(
                    'GameSetup.view'
                  )}</label></div>`,
                  mapView
                ),
                s(`<p class="hint">${t('GameSetup.view-hint')}</p>`),
              ]),
          s(
            `<div class="option"><label for="${elementId(
              difficultySelect
            )}">${t('GameSetup.difficulty')}</label></div>`,
            difficultySelect
          ),
          advanced
        ),
        s(`<h4>${t('GameSetup.seats')}</h4>`),
        table,
        s('<div class="actions"></div>', this.#addSeat),
        ...(this.#cityStates === null ? [] : [this.#cityStates.element]),
        this.#startButton
      )
    );

    this.#renderMap();

    this.on('keydown', (event) => {
      // Not from a select, a button, a rule set's checkbox or the Advanced summary, which Enter works or which it
      //  would be a surprise to start a game from, nor mid-composition in the name.
      if (
        event.key === 'Enter' &&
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
        this.#start();

        event.preventDefault();
        event.stopPropagation();
      }
    });
  }

  // The map list, as the setup has it. Earth's land is the map's, so those controls are held while it's chosen, and the
  //  grid too for an Earth on the game's own grid alone (Civ2's): Civilization's is on square or hex (#1555).
  #renderMap(): void {
    const setup = this.#setup,
      current = setup.map();

    this.#mapSelect.replaceChildren(
      ...setup
        .maps()
        .map(({ value, label }) =>
          option(value, label, { selected: value === current })
        )
    );

    if (setup.earth) {
      this.#gridSelect.value = setup.topologyId;
    }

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
    const setup = this.#setup,
      data = setup.data;

    // Once the map or a choice has changed, the civilizations the rules keep off the map beside the others' (#2298):
    //  the seats are drawn again when they're answered, if they changed.
    setup
      .askRuledOut(this.#transport)
      .then((changed) => changed && !setup.closed && this.#renderSeats());

    // The rows are rebuilt, so whatever had the focus is put back by its row and control.
    const active = document.activeElement,
      focused =
        active instanceof HTMLElement && this.#seatsBody.contains(active)
          ? {
              row: Array.from(this.#seatsBody.children).indexOf(
                active.closest('tr')!
              ),
              name: active.getAttribute('name'),
            }
          : null;

    this.#seatsBody.replaceChildren(
      ...setup.seats
        .filter(({ cityState }) => !cityState)
        .flatMap((seat, index) => {
          const civilization = setup.civilization(seat),
            kindSelect = select('kind', [
              option('human', t('GameSetup.human'), {
                selected: seat.kind === 'human',
                // One human player for now (#161).
                disabled: !setup.canBeHuman(seat),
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
            civilizationSelect = select(
              'civilization',
              civilizationOptions(setup, seat)
            ),
            leaderSelect = select('leader', [
              option(RANDOM, t('GameSetup.random'), {
                selected: seat.leader === RANDOM,
              }),
              ...(civilization?.leaders ?? []).map((name) =>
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
              s<HTMLButtonElement>(
                `<button class="btn-icon remove" title="${t(
                  'GameSetup.remove-seat'
                )}">${glyph('close')}</button>`
              ),
              {
                click: () => {
                  setup.removeSeat(index);

                  this.#renderSeats();
                },
              }
            );

          nameInput.value = seat.name;
          leaderSelect.hidden = !civilization;
          aiSelect.hidden = seat.kind !== 'computer';
          (
            [
              [kindSelect, 'GameSetup.kind'],
              [nameInput, 'GameSetup.name'],
              [civilizationSelect, 'GameSetup.civilization'],
              [leaderSelect, 'GameSetup.leader'],
              [aiSelect, 'GameSetup.ai'],
              [remove, 'GameSetup.remove-seat'],
            ] as [HTMLElement, string][]
          ).forEach(([element, key]) =>
            element.setAttribute('aria-label', `${t(key)} ${index + 1}`)
          );
          remove.disabled = !setup.canRemoveSeat(seat);

          h(kindSelect, {
            change: () => {
              setup.setKind(seat, kindSelect.value as SeatKind);

              this.#renderSeats();
            },
          });
          h(nameInput, { input: () => (seat.name = nameInput.value) });
          h(civilizationSelect, {
            change: () => {
              setup.setCivilization(seat, civilizationSelect.value);

              this.#renderSeats();
            },
          });
          h(leaderSelect, {
            change: () => {
              seat.leader = leaderSelect.value;

              // The dials left alone follow the leader.
              if (showsPersonality(setup, seat)) {
                this.#renderSeats();
              }
            },
          });
          h(aiSelect, { change: () => (seat.ai = aiSelect.value) });

          const row = document.createElement('tr'),
            number = cell();

          number.textContent = String(index + 1);

          row.append(
            number,
            cell(kindSelect),
            ...(setup.madeElsewhere()
              ? []
              : [
                  cell(nameInput),
                  cell(civilizationSelect),
                  cell(leaderSelect),
                  ...(data.aiClients.length > 1 ? [cell(aiSelect)] : []),
                ]),
            cell(remove)
          );

          const personality = personalityControls(
            setup,
            this.#transport,
            seat,
            index + 1,
            row.children.length,
            () => this.#renderSeats()
          );

          if (personality.toggle !== null) {
            // Beside the leader, whose it would otherwise be.
            leaderSelect.after(personality.toggle);
          }

          return [row, ...(personality.row === null ? [] : [personality.row])];
        })
    );

    this.#addSeat.disabled = !setup.canAddSeat();
    this.#cityStates?.render();

    if (focused) {
      const row = this.#seatsBody.children[focused.row];

      (
        row?.querySelector<HTMLElement>(`[name="${focused.name}"]`) ??
        row?.querySelector<HTMLElement>('select, input, button') ??
        this.#addSeat
      ).focus();
    }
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

export default GameSetupWindow;
