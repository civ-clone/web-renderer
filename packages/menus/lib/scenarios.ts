import PluginSets, {
  PluginSetOption,
  PluginSetsAnswer,
} from '@civ-clone/ui-protocol/Requests/PluginSets';
import { ScenarioDescription } from '@civ-clone/ui-protocol/lib/scenario';
import Transport from '@civ-clone/ui-client/Transport';
import { parseBooleanParam } from '@civ-clone/ui-client/lib/parseBooleanParam';
import { presentTilesets } from './pluginSets';

// Scenarios (#2353): games with a map, powers and opening of their own, each a rule set New Game doesn't offer (#2352)
//  that says what it is (`civ-clone.set.scenario`). The build says which there are, so the main menu can offer them
//  without asking the worker; the worker says what each is, when the menu's item is chosen.

/** A scenario the build has: its set's id, and the art packs it needs one of, none for one drawn with any. */
export type InstalledScenario = { id: string; tilesets: string[] };

// Those the build has (`src/js/addOns.ts`, written by `buildPluginList.js`).
let installed: InstalledScenario[] = [];

/** Says which scenarios are installed: the page's entry gives the ones the build has. None, unless it does. */
export const setScenarios = (scenarios: InstalledScenario[]): void => {
  installed = scenarios.map(({ id, tilesets }) => ({
    id,
    tilesets: [...tilesets],
  }));
};

/**
 * Whether there is a scenario this page can play: one drawn with any art, or one whose own art is here, by the rule
 *  the worker tells a set by (`isOffered`). The main menu offers Scenarios while there is.
 */
export const hasScenarios = (tilesets: string[] = presentTilesets()): boolean =>
  installed.some(
    ({ tilesets: own }) =>
      own.length === 0 || own.some((id) => tilesets.includes(id))
  );

/** Whether the page's address asks for scenarios (`?scenarios=1`, #2353), which aren't offered yet. */
export const scenariosAsked = (search: string): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('scenarios'), false);

/**
 * Whether the main menu offers Scenarios: only where the address asks for them, while they aren't offered yet, and
 *  there is one this page can play. A scenario's saved game loads and goes on either way: that asks nothing of this.
 */
export const scenariosOffered = (
  search: string,
  tilesets: string[] = presentTilesets()
): boolean => scenariosAsked(search) && hasScenarios(tilesets);

/** A scenario there is to play: its set, as the worker told of it, and what it is. */
export type ScenarioChoice = PluginSetOption & {
  scenario: ScenarioDescription;
};

/**
 * The scenarios in the worker's answer, in its order: each set told that says it is one. Asked with the art here, a
 *  set is only told when it can be drawn, so each of these can be played.
 */
export const scenarioChoices = ({ sets }: PluginSetsAnswer): ScenarioChoice[] =>
  sets.filter(
    (set): set is ScenarioChoice =>
      set.scenario !== undefined && set.offered === false
  );

/** Asks the worker what it has, for the art here: its whole answer, which starting a scenario needs. Loads nothing. */
export const askScenarios = (transport: Transport): Promise<PluginSetsAnswer> =>
  transport.request(new PluginSets(presentTilesets()));
