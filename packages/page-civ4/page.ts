import approaches from './approaches';
import councils from './councils';
import { City, Player } from '@civ-clone/ui-protocol/types';
import drawCulture, {
  CULTURE_DRAWING_VERSION,
} from '@civ-clone/ui-culture/drawCulture';
import { pluginArt, spriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { cityMapExtents } from '@civ-clone/ui-client/lib/cityMapTiles';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import cityHeritageSection from '@civ-clone/ui-city/components/lib/heritage';
import culture from '@civ-clone/ui-culture/art/culture.png';
import { citySections } from '@civ-clone/ui-city/components/lib/citySections';
import governing from './governing';
import peopleOrdersSection from '@civ-clone/ui-city/components/lib/peopleOrders';
import heldByRows from '@civ-clone/ui-culture/heldBy';
import improvementLooksOfCiv4 from './improvementLooks';
import landNotHeld from '@civ-clone/ui-client/lib/landNotHeld';
import { knownByAll } from '@civ-clone/ui-client/lib/knownByAll';
import { termContexts } from '@civ-clone/ui-deals/words';
import orderKeys from './orderKeys';
import orders from './orders';
import { playerName } from '@civ-clone/ui-client/lib/interactionLabels';
import { spaceshipLooks } from '@civ-clone/ui-client/lib/spaceship';
import { specialistKinds } from '@civ-clone/ui-client/lib/specialists';
import spriteAliasesOfCiv4 from './spriteAliases';
import { squareTooltipRows } from '@civ-clone/ui-hud/components/Map/squareTooltipRows';
import tileLookOfCiv4 from './tileLook';
import { tileLooks } from '@civ-clone/ui-client/lib/drawnTile';
import unitLooksOfCiv4 from './unitLooks';
import upgradeOrder from '@civ-clone/ui-upgrades/order';
import { yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';

/**
 * Civilization IV's page part, loaded in a game of it: culture's icon and who holds a tile, with the Culture add-on's own
 *  parts; and what stands in for the units, resources and citizens no pack has a picture of.
 */
export default (scope: GameScope): void => {
  scope.register(yieldKinds, 'Culture', {
    icon: 'city/culture',
    order: 67,
    row: true,
    drawn: { version: CULTURE_DRAWING_VERSION, draw: drawCulture },
  });
  scope.register(yieldKinds, 'Espionage', { order: 68, row: true });
  // A city works only what its civilization's borders hold.
  scope.register(cityMapExtents, 'borders', {
    order: 10,
    tiles: () => [],
    unusable: landNotHeld,
  });
  scope.register(squareTooltipRows, 'culture', {
    order: 10,
    rows: heldByRows<City, Player>({ player: playerName, city: cityNameText }),
  });
  scope.register(pluginArt, 'culture-icons', {
    packs: ['civ1-pixelart', 'hex-pixelart', 'iso-pixelart', 'civ1'],
    sprites: { 'city/culture': culture },
  });
  scope.register(spriteAliases, 'civ4', spriteAliasesOfCiv4);
  scope.register(tileLooks, 'civ4', tileLookOfCiv4);
  improvementLooksOfCiv4(scope);
  unitLooksOfCiv4(scope);
  upgradeOrder(scope);
  governing(scope);
  approaches(scope);
  councils(scope);
  // Farms, mines and roads are all somebody's advance here.
  scope.register(knownByAll, 'civ4', () => false);
  // What one gives the other leave for is its borders, opened both ways.
  scope.register(termContexts, 'RightOfPassageTerm', 'open-borders');
  orders(scope);
  orderKeys(scope);
  scope.register(spaceshipLooks, 'civ4', {
    parts: [
      'SpaceshipCockpit',
      'SpaceshipLifeSupport',
      'SpaceshipStasisChamber',
      'SpaceshipDockingBay',
      'SpaceshipEngine',
      'SpaceshipThrusters',
      'SpaceshipCasing',
    ],
    facts: ['chance-of-success', 'flight-time', 'has-launched'],
  });
  scope.register(citySections, 'culture', cityHeritageSection);
  scope.register(citySections, 'people', peopleOrdersSection('civ4'));
  // Who works at something, by the nearest of those every pack has a picture of.
  (
    [
      ['Artist', 10, 'luxury'],
      ['Merchant', 20, 'tax'],
      ['Engineer', 40, 'science'],
      ['Priest', 50, 'luxury'],
      ['SpySpecialist', 60, 'tax'],
      ['Citizen', 70, 'luxury'],
    ] as const
  ).forEach(([name, order, sprite]) =>
    scope.register(specialistKinds, name, {
      order,
      icon: `city/people_${sprite}`,
    })
  );
};
