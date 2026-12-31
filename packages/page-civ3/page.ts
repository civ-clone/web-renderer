import { City, Player } from '@civ-clone/ui-protocol/types';
import {
  airSuperiorityMark,
  armyMark,
  bombardMark,
  colonyMark,
  finishMark,
  nuclearMark,
  rebaseMark,
  scienceMark,
} from './orders';
import {
  orderMarks,
  unitActionIcons,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import peopleOrdersSection from './peopleOrders';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { unitActionKeys } from '@civ-clone/ui-client/lib/unitActionKeys';
import drawCulture, {
  CULTURE_DRAWING_VERSION,
} from '@civ-clone/ui-culture/drawCulture';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import cityHeritageSection from './CityHeritage';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { citySections } from '@civ-clone/ui-city/components/lib/citySections';
import culture from '@civ-clone/ui-culture/art/culture.png';
import heldByRows from '@civ-clone/ui-culture/heldBy';
import { pluginArt, spriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';
import { playerName } from '@civ-clone/ui-client/lib/interactionLabels';
import { spaceshipLooks } from '@civ-clone/ui-client/lib/spaceship';
import { squareTooltipRows } from '@civ-clone/ui-hud/components/Map/squareTooltipRows';
import spriteAliasesOfCiv3 from './spriteAliases';
import upgradeOrder from '@civ-clone/ui-upgrades/order';
import { yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';

/**
 * Civilization III's page part, loaded in a game of it: culture's icon, its section in the city screen and who holds a
 *  tile in its tooltip, with the Culture add-on's own parts where they fit; what stands in for the units and resources no
 *  pack has a picture of; and the spaceship's ten parts.
 */
export default (scope: GameScope): void => {
  scope.register(yieldKinds, 'Culture', {
    icon: 'city/culture',
    order: 67,
    row: true,
    drawn: { version: CULTURE_DRAWING_VERSION, draw: drawCulture },
  });
  scope.register(citySections, 'culture', cityHeritageSection);
  scope.register(citySections, 'people', peopleOrdersSection);
  // Given there, rather than among the player's own actions.
  ['DraftCitizen', 'HurryWithCitizens'].forEach((name) =>
    scope.register(playerActions, name, { panel: 'elsewhere' })
  );
  scope.register(squareTooltipRows, 'culture', {
    order: 10,
    rows: heldByRows<City, Player>({ player: playerName, city: cityNameText }),
  });
  scope.register(pluginArt, 'culture-icons', {
    packs: ['civ1-pixelart', 'hex-pixelart', 'iso-pixelart', 'civ1'],
    sprites: { 'city/culture': culture },
  });
  scope.register(spriteAliases, 'civ3', spriteAliasesOfCiv3);
  upgradeOrder(scope);
  // The orders of its guns, ships, aircraft, missiles, leaders and Workers. Bombard, NuclearAttack and Rebase ask where (`distantOrders`).
  (
    [
      ['Bombard', 'b', bombardMark],
      ['NuclearAttack', 'N', nuclearMark],
      ['FoundColony', 'C', colonyMark],
      ['Rebase', 'R', rebaseMark],
      ['AirSuperiority', 'A', airSuperiorityMark],
      ['FormArmy', 'A', armyMark],
      ['JoinArmy', 'J', armyMark],
      ['FinishBuild', 'H', finishMark],
      ['StartAgeOfScience', 'A', scienceMark],
    ] as const
  ).forEach(([name, key, mark]) => {
    scope.register(unitActionKeys, name, { key });
    scope.register(orderMarks, `civ3-${name}`, mark);
    scope.register(unitActionIcons, name, ({ unit }) => [
      { type: 'unit', unit, fortified: false, status: '' },
      { type: 'mark', mark: `civ3-${name}` },
    ]);
  });
  scope.register(spaceshipLooks, 'civ3', {
    parts: [
      'SpaceshipThrusters',
      'SpaceshipEngine',
      'SpaceshipDockingBay',
      'SpaceshipCockpit',
      'SpaceshipFuelCells',
      'SpaceshipLifeSupport',
      'SpaceshipStasisChamber',
      'SpaceshipStorage',
      'SpaceshipPartyLounge',
      'SpaceshipCasing',
    ],
    facts: ['has-launched'],
  });
};
