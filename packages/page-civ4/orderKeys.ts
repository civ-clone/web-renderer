import {
  armyMark,
  bombardMark,
  finishMark,
  spreadMark,
} from '@civ-clone/ui-assets/lib/orderMarks';
import {
  type OrderMark,
  orderMarks,
  unitActionIcons,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import greatPeopleOrders from '@civ-clone/ui-great-people/orders';
import jobMarks from './jobMarks';
import { unitActionGroups } from '@civ-clone/ui-client/lib/unitCard';
import { unitActionKeys } from '@civ-clone/ui-client/lib/unitActionKeys';

// What Workers build and clear, with its key. I is the farm's, as in Civilization IV; what a resource wants is all under
//  one of its own, as no tile wants two.
const jobs: [action: string, key: string, picturedAs?: string][] = [
    ['BuildFarm', 'i', 'BuildIrrigation'],
    ['BuildCamp', 'I'],
    ['BuildFishingBoats', 'I'],
    ['BuildOffshorePlatform', 'I'],
    ['BuildPasture', 'I'],
    ['BuildPlantation', 'I', 'BuildIrrigation'],
    ['BuildQuarry', 'I', 'BuildMine'],
    ['BuildWell', 'I'],
    ['BuildWhalingBoats', 'I'],
    ['BuildWinery', 'I', 'BuildIrrigation'],
    ['BuildCottage', 'C'],
    ['BuildLumbermill', 'l'],
    ['BuildForestPreserve', 'L'],
    ['BuildWatermill', 'W'],
    ['BuildWindmill', 'M'],
    ['BuildWorkshop', 'o'],
    ['BuildFort', 'F'],
    ['RemoveForest', 'X'],
    ['RemoveJungle', 'X'],
    ['ScrubFallout', 'p', 'CleanPollution'],
  ],
  marked = [
    ['BombardCity', 'b', bombardMark],
    ['ConstructBuilding', 'B', finishMark],
    ['LeadUnit', 'L', armyMark],
    ['SpreadReligion', 'R', spreadMark],
  ] as const;

/** The order's button has whoever does it, with `mark` over them. */
const markedWith = (scope: GameScope, name: string, mark: OrderMark): void => {
  scope.register(orderMarks, `civ4-${name}`, mark);
  scope.register(unitActionIcons, name, ({ unit }) => [
    { type: 'unit', unit, fortified: false, status: '' },
    { type: 'mark', mark: `civ4-${name}` },
  ]);
};

/** The keys and pictures of the orders Civilization IV's units have that other games' don't. */
export const orderKeys = (scope: GameScope): void => {
  // Much as the Great People add-on's are, which can't be in a game of this too.
  greatPeopleOrders(scope, { CompleteResearch: 'DiscoverAdvance' });
  jobs.forEach(([name, key, picturedAs]) => {
    scope.register(unitActionKeys, name, { key });
    scope.register(unitActionGroups, name, { group: 'terrain' });

    if (picturedAs !== undefined) {
      scope.register(unitActionIcons, name, unitActionIcons.get(picturedAs)!);
    } else {
      markedWith(scope, name, jobMarks[name]!);
    }
  });
  marked.forEach(([name, key, mark]) => {
    scope.register(unitActionKeys, name, { key });
    markedWith(scope, name, mark);
  });
};

export default orderKeys;
