import { civicsTold, religionsTold } from './governing';
import City from '@civ-clone/core-city/City';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import {
  TileChanges,
  contribute,
} from '@civ-clone/ui-worker-client/contributions';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { heldBy } from '@civ-clone/core-territory/TileOwner';

// What Civilization IV's own rules have the page sent: how its player governs, as the windows for that are opened; and
//  each tile again as who holds it changes, or as what their cities make does, with their civics, their religion and the
//  end of Anarchy.
contribute('@civ-clone/ui-rules-civ4', {
  ownerOnly: { City: ['heritage', 'peopleOrders'] },
  requests: {
    'civ4:civics': (chosen, { isOnTurn, player }) =>
      civicsTold(
        player,
        isOnTurn(),
        Array.isArray(chosen)
          ? chosen.filter((name): name is string => typeof name === 'string')
          : []
      ) as any,
    'civ4:religions': (_, { isOnTurn, player }) =>
      religionsTold(player, isOnTurn()) as any,
  },
  tilesChangedBy: [
    ['territory:changed', (_viewer, tile: Tile) => [tile]],
    // Civics change what the land yields too: a Town's, say, whoever works it.
    ...['player:anarchy-over', 'player:civics-changed'].map(
      (event): TileChanges => [
        event,
        (viewer, player: Player) =>
          !viewer.owns(player)
            ? []
            : defaultGame.cities
                .getByPlayer(player)
                .flatMap((city) => [
                  ...new Set([
                    city.tile(),
                    ...(heldBy(city) ?? []).filter(
                      (tile) =>
                        defaultGame.tileImprovements.getByTile(tile).length > 0
                    ),
                  ]),
                ]),
        { ours: true },
      ]
    ),
    [
      'player:religion-changed',
      (viewer, player: Player) =>
        !viewer.owns(player)
          ? []
          : defaultGame.cities.getByPlayer(player).map((city) => city.tile()),
      { ours: true },
    ],
    ['city:drafted', (_viewer, city: City) => [city.tile()]],
  ],
});
