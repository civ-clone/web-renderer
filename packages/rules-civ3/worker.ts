import City from '@civ-clone/core-city/City';
import Player from '@civ-clone/core-player/Player';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { LeonardosWorkshop } from '@civ-clone/civ3/wonder/Wonders';
import type TileImprovement from '@civ-clone/core-tile-improvement/TileImprovement';
import UpgradeUnit from '@civ-clone/base-unit-action-upgrade/UpgradeUnit';
import {
  TileChanges,
  contribute,
} from '@civ-clone/ui-worker-client/contributions';
import { agentsTold } from './espionage';
import { resourcesTold } from './resources';
import { territoryOf } from '@civ-clone/core-territory/registerAdditionalData';

// Borders, which are part of Civilization III's own rules, shown as the Culture add-on shows them: another player's city
//  brings its land as last seen, and only on the tiles the player has seen; a tile goes again as who holds it changes;
//  and what a city's culture and people are is its own player's to know.
contribute('@civ-clone/ui-rules-civ3', {
  civilopedia: () => [
    {
      Item: UpgradeUnit,
      kind: 'concept',
      links: [LeonardosWorkshop],
      text: 'UpgradeUnit_civ3',
    },
  ],
  foreign: {
    City: {
      territory: {
        read: (city) => territoryOf(city),
        forViewer: (territory, viewer) =>
          Array.isArray(territory)
            ? territory.filter(
                (tile) =>
                  tile !== null &&
                  typeof tile === 'object' &&
                  !Array.isArray(tile) &&
                  viewer.seen(tile.x as number, tile.y as number)
              )
            : null,
        onTile: (territory, x, y) =>
          Array.isArray(territory) &&
          territory.some(
            (tile) =>
              tile !== null &&
              typeof tile === 'object' &&
              !Array.isArray(tile) &&
              tile.x === x &&
              tile.y === y
          ),
      },
    },
  },
  requests: {
    // Whom they can send an agent to, and what for: asked as the window opens, as it's all worked out.
    'civ3:agents': (_, { isOnTurn, player }) =>
      agentsTold(player, isOnTurn()) as any,
    // What they have of each resource, which looks over the whole map.
    'civ3:resources': (_, { player }) => resourcesTold(player) as any,
  },
  ownerOnly: { City: ['heritage', 'peopleOrders'] },
  tilesChangedBy: [
    ['territory:changed', (_viewer, tile: Tile) => [tile]],
    // Shots wear units down where they stand, and one that gets away from a battle isn't moved by any order.
    [
      'unit:bombarded',
      (_viewer, _unit: Unit, from: Tile, to: Tile) => [from, to],
      { ours: true },
    ],
    // A submarine somebody ran into: theirs to see from then on, and nobody else's to hear of.
    [
      'unit:found',
      (viewer, vessel: Unit, unit: Unit) =>
        viewer.owns(unit.player()) ? [vessel.tile()] : [],
    ],
    [
      'unit:zone-shot',
      (_viewer, _by: Unit, unit: Unit) => [unit.tile()],
      { ours: true },
    ],
    [
      'city:zone-shot',
      (_viewer, _city: City, unit: Unit) => [unit.tile()],
      { ours: true },
    ],
    [
      'unit:retreated',
      // Where it was is next to where it went.
      (_viewer, _unit: Unit, _opponent: Unit, to: Tile) => [
        to,
        ...to.getNeighbours(),
      ],
      { ours: true },
    ],
    ['unit:enslaved', (_viewer, _by: Unit, unit: Unit) => [unit.tile()]],
    [
      'units:captured',
      (_viewer, _by: Unit, _haul: unknown, tile: Tile) => [tile],
    ],
    [
      'resource:ran-out',
      (_viewer, _resource: unknown, from: Tile, to: Tile | null) =>
        to === null ? [from] : [from, to],
    ],
    [
      'volcano:erupted',
      (_viewer, tile: Tile) => [tile, ...tile.getNeighbours()],
    ],
    ['colony:given-up', (_viewer, colony: TileImprovement) => [colony.tile()]],
    // A structure, and any aircraft with it.
    ...['structure:lost', 'structure:taken'].map(
      (event): TileChanges => [
        event,
        (_viewer, structure: TileImprovement) => [structure.tile()],
      ]
    ),
    // What a civilization's cities make of their tiles changes as it mobilizes, and again as that ends.
    ...['player:mobilised', 'player:demobilised'].map(
      (event): TileChanges => [
        event,
        (_viewer, player: Player) =>
          defaultGame.cities.getByPlayer(player).map((city) => city.tile()),
        { ours: true },
      ]
    ),
    // A player's only city can't be abandoned, so the first says it can be as they have a second.
    [
      'city:created',
      (_viewer, city: City) => {
        const others = defaultGame.cities
          .getByPlayer(city.player())
          .filter((other) => other !== city && !other.destroyed());

        return others.length === 1 ? [others[0]!.tile()] : [];
      },
      { ours: true },
    ],
    ['city:drafted', (_viewer, _city: City, unit: Unit) => [unit.tile()]],
  ],
});
