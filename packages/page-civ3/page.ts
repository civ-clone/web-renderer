import { City, Player } from '@civ-clone/ui-protocol/types';
import {
  airSuperiorityMark,
  airfieldMark,
  armyMark,
  barricadeMark,
  bombardMark,
  colonyMark,
  finishMark,
  lookMark,
  nuclearMark,
  outpostMark,
  preciseMark,
  radarTowerMark,
  rebaseMark,
  scienceMark,
  stealthMark,
} from '@civ-clone/ui-assets/lib/orderMarks';
import {
  orderMarks,
  unitActionIcons,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import peopleOrdersSection from '@civ-clone/ui-city/components/lib/peopleOrders';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { unitStateTexts } from '@civ-clone/ui-client/lib/unitLabel';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { unitActionKeys } from '@civ-clone/ui-client/lib/unitActionKeys';
import drawCulture, {
  CULTURE_DRAWING_VERSION,
} from '@civ-clone/ui-culture/drawCulture';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import cityHeritageSection from '@civ-clone/ui-city/components/lib/heritage';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { cityMapExtents } from '@civ-clone/ui-client/lib/cityMapTiles';
import landNotHeld from '@civ-clone/ui-client/lib/landNotHeld';
import { citySections } from '@civ-clone/ui-city/components/lib/citySections';
import culture from '@civ-clone/ui-culture/art/culture.png';
import espionage from './espionage';
import mobilise from './mobilise';
import resources from './resources';
import tellToLeave from './tellToLeave';
import { actionTargetNames } from '@civ-clone/ui-client/lib/unitActionPrompts';
import { neighbourOrders } from '@civ-clone/ui-client/lib/unitActions';
import heldByRows from '@civ-clone/ui-culture/heldBy';
import { pluginArt, spriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';
import { playerName } from '@civ-clone/ui-client/lib/interactionLabels';
import { registerInteractionWords } from '@civ-clone/ui-client/lib/interactionWords';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { drawStructure, structureTiles, structures } from './structures';
import { civilEngineer, drawPerson, policeman, wayOut } from './people';
import { specialistKinds } from '@civ-clone/ui-client/lib/specialists';
import { unitActionGroups } from '@civ-clone/ui-client/lib/unitCard';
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
  scope.register(citySections, 'people', peopleOrdersSection('civ3'));
  // A city works only what its civilization's borders hold.
  scope.register(cityMapExtents, 'borders', {
    order: 10,
    tiles: () => [],
    unusable: landNotHeld,
  });
  // Given there, rather than among the player's own actions.
  ['AbandonCity', 'DraftCitizen', 'HurryWithCitizens', 'RazeCity'].forEach(
    (name) => scope.register(playerActions, name, { panel: 'elsewhere' })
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
  // Whose people a unit taken from another player still is.
  scope.register(unitStateTexts, 'nationality', (unit) => {
    const { nationality } = unit as { nationality?: string | null };

    return nationality
      ? plainText('Generic.civilization-name.name', {
          civilization: nationality,
        })
      : null;
  });
  upgradeOrder(scope);
  espionage(scope);
  resources(scope);
  mobilise(scope);
  tellToLeave(scope);
  // The orders of its guns, ships, aircraft, missiles, leaders and Workers. Those for a tile further off ask where (`distantOrders`).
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
      ['Reconnaissance', 'V', lookMark],
      ['PrecisionStrike', 'X', preciseMark],
      ['StealthAttack', 'T', stealthMark],
      ['StealthBombard', 'T', stealthMark],
      ['ArmyPillage', 'P', bombardMark],
      ['BuildOutpost', 'O', outpostMark],
      ['BuildRadarTower', 'T', radarTowerMark],
      ['BuildAirfield', 'E', airfieldMark],
      ['BuildBarricade', 'F', barricadeMark],
    ] as const
  ).forEach(([name, key, mark]) => {
    scope.register(unitActionKeys, name, { key });
    scope.register(orderMarks, `civ3-${name}`, mark);
    scope.register(unitActionIcons, name, ({ unit }) => [
      { type: 'unit', unit, fortified: false, status: '' },
      { type: 'mark', mark: `civ3-${name}` },
    ]);
  });
  // Agreeing to a leader's peace, or to join its war, says so where it goes back on an alliance or a pact.
  registerInteractionWords(scope, 'Accept', (interaction, own) => {
    const { breaks = [], proposal } = interaction as {
      breaks?: string[];
      proposal?: { _: string };
    };

    return own && breaks.length > 0
      ? plainText([`Civ3.peace-breaks.${proposal?._}`, 'Civ3.peace-breaks'], {
          count: breaks.length,
          nations: localeProvider.list(breaks.map(civilizationPlural)),
        })
      : null;
  });
  // At a tile beside it, which it doesn't move into: from its button, as moving there attacks whoever defends.
  scope.register(neighbourOrders, 'StealthAttack', true);
  // Each of whom they pick from is a type of unit.
  (['StealthAttack', 'StealthBombard'] as const).forEach((name) =>
    scope.register(actionTargetNames, name, (target) =>
      plainText(`${target}.name`, { defaultValue: target, ns: 'unit' })
    )
  );
  // What Workers do to the land is listed with the rest of that.
  (
    [
      'ArmyPillage',
      'BuildAirfield',
      'BuildBarricade',
      'BuildOutpost',
      'BuildRadarTower',
      'FoundColony',
    ] as const
  ).forEach((name) =>
    scope.register(unitActionGroups, name, { group: 'terrain' })
  );
  (['Rebase', 'Reconnaissance', 'AirSuperiority'] as const).forEach((name) =>
    scope.register(unitActionGroups, name, { group: 'orders' })
  );
  // Its citizens who work at something no other game's do.
  (
    [
      ['CivilEngineer', 40, 'civil_engineer', 'civil-engineer'],
      ['Policeman', 50, 'policeman', 'policeman'],
    ] as const
  ).forEach(([name, order, sprite, face]) =>
    scope.register(specialistKinds, name, {
      order,
      icon: `city/people_${sprite}`,
      faces: { civ3: face },
    })
  );
  scope.register(pluginArt, 'civ3-people', {
    packs: ['civ1-pixelart', 'hex-pixelart', 'iso-pixelart', 'civ1', 'civ2'],
    sprites: {
      'city/people_civil_engineer': () => drawPerson(civilEngineer),
      'city/people_policeman': () => drawPerson(policeman),
      'actions/tell_to_leave': () => drawPerson(wayOut, 16),
    },
  });
  structureTiles.forEach(([packs, width, height, dot]) =>
    scope.register(pluginArt, `civ3-structures-${packs[0]}`, {
      packs,
      sprites: Object.fromEntries(
        Object.entries(structures).map(([sprite, drawing]) => [
          sprite,
          () => drawStructure(drawing, width, height, dot),
        ])
      ),
    })
  );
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
