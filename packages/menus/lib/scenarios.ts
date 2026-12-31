import PluginSets, {
  PluginSetOption,
  PluginSetsAnswer,
} from '@civ-clone/ui-protocol/Requests/PluginSets';
import { ScenarioDescription } from '@civ-clone/ui-protocol/lib/scenario';
import Transport from '@civ-clone/ui-client/Transport';
import { presentTilesets } from './pluginSets';

// Scenarios (#2353): games with a map, powers and opening of their own, each a rule set New Game doesn't offer (#2352)
//  that says what it is (`civ-clone.set.scenario`). The build says which there are, so the main menu can offer them
//  without asking the worker; the worker says what each is, when the menu's item is chosen.

/** A scenario the build has: its set's id, and the art packs it needs one of, none for one drawn with any. */
export type InstalledScenario = {
  id: string;
  tilesets: string[];
  /** False for one that is only a campaign's chapter (`campaigns.ts`), and not in the Scenarios menu. */
  listed?: boolean;
};

// Those the build has (`src/js/addOns.ts`, written by `buildPluginList.js`).
let installed: InstalledScenario[] = [];

/** Says which scenarios are installed: the page's entry gives the ones the build has. None, unless it does. */
export const setScenarios = (scenarios: InstalledScenario[]): void => {
  installed = scenarios.map((scenario) => ({
    ...scenario,
    tilesets: [...scenario.tilesets],
  }));
};

/**
 * The scenarios this page can play, listed or not: each drawn with any art, or whose own art is here, by the rule the
 *  worker tells a set by (`isOffered`).
 */
export const playableScenarios = (
  tilesets: string[] = presentTilesets()
): InstalledScenario[] =>
  installed.filter(
    ({ tilesets: own }) =>
      own.length === 0 || own.some((id) => tilesets.includes(id))
  );

/** Whether there is a scenario to choose that this page can play. The main menu offers Scenarios while there is. */
export const hasScenarios = (tilesets: string[] = presentTilesets()): boolean =>
  playableScenarios(tilesets).some(({ listed }) => listed !== false);

/** A scenario there is to play: its set, as the worker told of it, and what it is. */
export type ScenarioChoice = PluginSetOption & {
  scenario: ScenarioDescription;
};

/**
 * The scenarios in the worker's answer, listed or not, in its order: each set told that says it is one. Asked with the
 *  art here, a set is only told when it can be drawn, so each of these can be played.
 */
export const everyScenario = ({ sets }: PluginSetsAnswer): ScenarioChoice[] =>
  sets.filter(
    (set): set is ScenarioChoice =>
      set.scenario !== undefined && set.offered === false
  );

/** Those the Scenarios menu lists: all but a campaign's own. */
export const scenarioChoices = (answer: PluginSetsAnswer): ScenarioChoice[] =>
  everyScenario(answer).filter(({ scenario }) => scenario.listed !== false);

/** Asks the worker what it has, for the art here: its whole answer, which starting a scenario needs. Loads nothing. */
export const askScenarios = (transport: Transport): Promise<PluginSetsAnswer> =>
  transport.request(new PluginSets(presentTilesets()));
