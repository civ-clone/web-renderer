import {
  ScenarioSeat,
  choosableSeats,
  scenarioOptions,
} from '@civ-clone/ui-protocol/lib/scenario';
import { GameChapter } from '@civ-clone/ui-protocol/lib/campaign';
import { PluginSetsAnswer } from '@civ-clone/ui-protocol/Requests/PluginSets';
import Difficulties from '@civ-clone/ui-protocol/Requests/Difficulties';
import Transport from '@civ-clone/ui-client/Transport';
import { MainMenuExtra } from '@civ-clone/ui-client/lib/mainMenu';
import { ListRow, openChoice } from '@civ-clone/ui-client/lib/choiceList';
import {
  difficultyLabels,
  difficultyName,
  preselectedDifficulty,
} from '@civ-clone/ui-client/lib/difficulty';
import { civilizationName, leaderName } from '@civ-clone/ui-client/lib/names';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { gameFailed, playGame } from '../lib/pluginSets';
import {
  ScenarioChoice,
  askScenarios,
  hasScenarios,
  scenarioChoices,
} from '../lib/scenarios';
import { gameTitle } from '../lib/gameNames';
import { FinishedHandler, startNewGame } from './newGame';

// Scenarios, from the main menu (#2353): which scenario, who to play as, the difficulty level where its rules have
//  levels, then it starts. Each question is a list over everything else, as New Game's are, and Cancel or Escape backs
//  out. The page sends the scenario's own seats, the one chosen a person's and the rest the computer's, and nothing the
//  scenario fixes: its map, its size, its edges and how many play. Nothing New Game remembers is touched: not the game
//  chosen last, nor how it was started, nor the level.

const ask = (
  title: string,
  rows: ListRow[],
  chosen: string | null,
  onChoose: (value: string) => void,
  plainLabel?: (row: ListRow) => string
): void => {
  openChoice(title, rows, onChoose, {
    chosen,
    modal: true,
    // A list of one is still shown: the one scenario there is has a name to read, and one seat is still a choice made.
    autoChooseSingle: false,
    plainIntro: t('MandatorySelection.default-body'),
    ...(plainLabel === undefined ? {} : { plainLabel }),
  });
};

/** What a scenario says of itself under its name, where its package gives it (`Scenario.<set>.description`). */
export const scenarioDescription = (id: string): string | null => {
  const description = t(`Scenario.${id}.description`, { defaultValue: '' });

  return description === '' ? null : description;
};

/** A seat's row: the power's name, and its leader's beneath it, where it has one. */
export const seatRow = ({ civilization, leader }: ScenarioSeat): ListRow => ({
  value: civilization,
  label: civilizationName(civilization),
  meta: leader === undefined ? null : leaderName(leader),
  primary: plainText('Scenarios.play-as-seat', {
    civilization: civilizationName(civilization),
  }),
});

// A row said in one line, where a list has no room for the line beneath: "Wei (Cao Cao)".
const seatLine = ({ label, meta }: ListRow): string =>
  meta === null || meta === undefined
    ? label
    : plainText('Scenarios.seat', { civilization: label, leader: meta });

/**
 * The difficulty level, from the scenario's own rules, which the worker has by now: asked as New Game asks it, starting
 *  on the level played last, but not kept as the level to start on next time. Rules with no levels are asked nothing.
 */
const askScenarioDifficulty = (
  transport: Transport,
  onChoose: (difficulty: string) => void
): void => {
  transport
    .request(new Difficulties())
    .then((levels) => {
      if (levels.length === 0) {
        onChoose('');

        return;
      }

      ask(
        t('DifficultyWindow.title'),
        difficultyLabels(levels).map(({ label, value }) => ({
          label,
          value,
          primary: plainText('Scenarios.start', {
            difficulty: difficultyName(value),
          }),
        })),
        preselectedDifficulty(levels),
        onChoose
      );
    })
    // Not answered: the player has been told, and nothing more is asked (#580).
    .catch(unlessRequestFailed);
};

/**
 * Starts `scenario` with the person playing `playAs`: the worker is given its rules (a new worker, where it had other
 *  rules already), asked the level, then sent the scenario's seats and started, its map's art readied for the grid the
 *  scenario says it is on. `campaign` is which chapter of a campaign the game is, where it's one: the game keeps it.
 */
export const playScenario = (
  transport: Transport,
  answer: PluginSetsAnswer,
  { id, scenario }: ScenarioChoice,
  playAs: string,
  onFinished?: FinishedHandler,
  campaign?: GameChapter
): void => {
  playGame(
    transport,
    id,
    {
      default: answer.default,
      chosen: answer.chosen,
      // Every set as the worker told it, this one among them: New Game's lists leave it out.
      sets: answer.sets,
      chosenAddOns: answer.chosenAddOns ?? [],
    },
    // Whatever add-ons are the set's own, and no others.
    []
  )
    .then(() =>
      askScenarioDifficulty(
        transport,
        (difficulty) =>
          void startNewGame(
            transport,
            {
              ...scenarioOptions(scenario, playAs, difficulty),
              ...(campaign === undefined ? {} : { campaign }),
            },
            onFinished,
            scenario.topologyId ?? 'square'
          )
            // The art fetched or the game's own start failing: said, rather than left unhandled.
            .catch(gameFailed)
      )
    )
    // Not answered, the player has been told (#580); anything else is said: nothing more is asked.
    .catch(gameFailed);
};

/** Who to play as: each seat of the scenario a person may take. */
export const askPlayAs = (
  transport: Transport,
  answer: PluginSetsAnswer,
  choice: ScenarioChoice,
  onFinished?: FinishedHandler
): void => {
  const seats = choosableSeats(choice.scenario);

  ask(
    t('Scenarios.play-as'),
    seats.map(seatRow),
    seats[0]?.civilization ?? null,
    (playAs) => playScenario(transport, answer, choice, playAs, onFinished),
    seatLine
  );
};

/** Scenarios: which there are to play, each by its name, with what it says of itself beneath. */
export const askScenario = (
  transport: Transport,
  onFinished?: FinishedHandler
): void => {
  askScenarios(transport)
    .then((answer) => {
      const choices = scenarioChoices(answer);

      // None after all (its art gone since the menu was drawn): nothing to ask.
      if (choices.length === 0) {
        return;
      }

      ask(
        t('Scenarios.title'),
        choices.map(({ id }) => ({
          value: id,
          label: gameTitle(id),
          meta: scenarioDescription(id),
          primary: plainText('Scenarios.play', { scenario: gameTitle(id) }),
        })),
        choices[0]!.id,
        (id) => {
          const choice = choices.find((candidate) => candidate.id === id);

          if (choice !== undefined) {
            askPlayAs(transport, answer, choice, onFinished);
          }
        }
      );
    })
    // Not answered: the player has been told, and the menu is still there (#580).
    .catch(unlessRequestFailed);
};

/** Scenarios, as the main menu's item beside New Game in either interface, with its key, while there is one to play here. */
export const scenariosMenuExtra = (
  transport: () => Transport
): MainMenuExtra => ({
  name: 'scenarios',
  label: () => t('Scenarios.menu'),
  hotkey: () => t('Scenarios.key'),
  shown: () => hasScenarios(),
  action: (finished) => askScenario(transport(), finished),
});

export default askScenario;
