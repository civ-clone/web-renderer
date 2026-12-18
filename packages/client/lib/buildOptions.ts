// What a city can build, as both interfaces' lists offer it (#2181): plain data and text, for an interface to draw.

import { BuildItem, CityBuild } from '@civ-clone/ui-protocol/types';
import {
  BuildHold,
  changeLoss,
  offeredHold,
  offeredProgress,
  turnsLeft,
} from './cityTurns';
import { getLabelForBuildable, heldText } from '../components/lib/cityBuild';

export interface BuildOption {
  // Its class name, which `chooseBuild` sends.
  key: string;
  // What it's called, as text.
  name: string;
  // The section it's listed in, where the engine says.
  group: BuildItem['group'] | null;
  // A unit's numbers.
  stats: BuildItem['stats'] | null;
  cost: number;
  // How many turns it would take, from the progress it would start with: 0 for never, with no shields to spare. `null` for
  //  one that makes gold instead, or that the city is already waiting on (`hold.now`), which turns say nothing of.
  turns: number | null;
  // The gold a turn it makes in place of being completed (Capitalization, M2c), or `null` for anything else.
  goldPerTurn: number | null;
  // What a rule would hold it back for (#970), and the same in words.
  hold: (BuildHold & { text: string }) | null;
  // The shields that changing to it would lose (Civ2's change penalty, M2c).
  loss: number;
  // Whether it can go in the queue: an improvement or a Wonder that's built or queued already can't again (#949).
  queueable: boolean;
}

const buildOption = (
  cityBuild: CityBuild,
  buildItem: BuildItem
): BuildOption => {
  const hold = offeredHold(cityBuild, buildItem);

  return {
    key: buildItem.item._,
    name: getLabelForBuildable(buildItem),
    group: buildItem.group ?? null,
    stats: buildItem.stats ?? null,
    cost: buildItem.cost.value,
    turns:
      buildItem.goldPerTurn !== undefined || hold?.now
        ? null
        : turnsLeft(
            {
              ...cityBuild,
              ...buildItem,
              progress: { value: offeredProgress(cityBuild, buildItem) },
            } as unknown as CityBuild,
            cityBuild.city.yields,
            'Production'
          ),
    goldPerTurn: buildItem.goldPerTurn ?? null,
    hold: hold === null ? null : { ...hold, text: heldText(hold) },
    loss: changeLoss(cityBuild, buildItem),
    queueable: buildItem.queueable !== false,
  };
};

/** What the city can build, in the engine's order: `available` is what a `CityBuildAvailable` answers (#324). */
export const buildOptions = (
  cityBuild: CityBuild,
  available: BuildItem[]
): BuildOption[] =>
  available.map((buildItem) => buildOption(cityBuild, buildItem));
