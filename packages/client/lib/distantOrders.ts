import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { ChoiceList, openChoice } from './choiceList';
import { cityNameText } from '../components/lib/city';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { orderReaches, targetedActions } from './unitActions';
import { performWithPrompts } from './unitActionPrompts';

// Where a long-range order goes (M2b): Civ2's Paradrop to any square in range, Airlift to another city. The engine
//  sends the tiles each reaches (`actionTargets`, and `undiscoveredTargets` for those the player hasn't discovered), and the order is sent for the one chosen, as a move towards a
//  neighbour is.

/**
 * Lets the player click a square on the map, taking only those `accept` allows; `prompt` says what for. Calls
 *  `onPick` with the one clicked, once, and nothing if the player gives up. The map does it (`MapRenderer#pickTile`).
 */
export type PickTile = (
  accept: (tile: Tile) => boolean,
  onPick: (tile: Tile) => void,
  prompt: string
) => void;

const actionName = (name: string): string =>
  plainText(`Action.${name}.name`, {
    defaultValue: name,
    ns: 'unit',
  });

/**
 * Asks where `unit`'s long-range order `name` goes, then `perform`s it aimed there, once anything it needs asked first has
 *  been (whom to bomb, say). When every square it reaches is a
 *  city's (an airlift), the cities are a list to choose from; otherwise the next square clicked on the map that it
 *  reaches (a paradrop), through `pickTile`. `tiles` are the world's tiles the page has, which the ids are looked up among: it may have none for undiscovered
 *  land, which is only ever picked on the map.
 *  Returns the list, if it opened one, or `null`.
 */
export const chooseDistantTarget = (
  unit: Unit,
  name: string,
  tiles: Tile[],
  pickTile: PickTile | null,
  perform: (action: UnitAction) => void
): ChoiceList | null => {
  const reaches = (tile: Tile): boolean => orderReaches(unit, name, tile),
    reached = tiles.filter(reaches),
    aimedAt = (tile: Tile): UnitAction | null =>
      targetedActions(unit, tile).find((action) => action._ === name) ?? null,
    order = (tile: Tile | undefined): void => {
      const action = tile ? aimedAt(tile) : null;

      if (action) {
        performWithPrompts(
          unit,
          action,
          targetedActions(unit, action.to),
          perform
        );
      }
    };

  const undiscovered = Boolean(unit.undiscoveredTargets?.[name]?.length);

  if (reached.length === 0 && !undiscovered) {
    return null;
  }

  if (!undiscovered && reached.every((tile) => Boolean(tile.city))) {
    const rows = reached
      .map((tile) => ({ label: cityNameText(tile.city!), value: tile.id }))
      .sort((a, b) => a.label.localeCompare(b.label));

    return openChoice(
      t('DistantOrder.city.title', { action: actionName(name) }),
      rows,
      (chosen) => order(reached.find((tile) => tile.id === chosen)),
      { canClose: true }
    );
  }

  if (pickTile !== null) {
    pickTile(
      reaches,
      order,
      plainText('DistantOrder.square.prompt', { action: actionName(name) })
    );
  }

  return null;
};

export default chooseDistantTarget;
