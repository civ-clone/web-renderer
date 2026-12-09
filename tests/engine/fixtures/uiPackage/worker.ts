// A test-only UI package's worker part (#1819), for `tests/engine/workerContributions.ts`: as a plugin's UI package
//  does, it hands the worker client an action of its own and what acts on it, a notice, and a field another player's
//  city shows, as it is imported.
import City from '@civ-clone/core-city/City';
import Notification from '@civ-clone/ui-protocol/Notification';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import contribute from '@civ-clone/ui-worker-client/contributions';

export class FixtureBlessCity extends PlayerAction {}

/** Each city's faith, as the plugin's own state would hold it. */
export const faith = new Map<City, number>();

/** Each city's saints, a list the plugin goes on changing after another player has seen it. */
export const saints = new Map<City, string[]>();

/** What the handler was given, so the test can tell it ran. */
export const blessed: City[] = [];

export const NAME = '@civ-clone/ui-test-plugin';

contribute(NAME, {
  actionHandlers: [
    [
      FixtureBlessCity,
      async (ctx, action, playerAction: FixtureBlessCity): Promise<boolean> => {
        blessed.push(playerAction.value());

        return false;
      },
    ],
  ],
  notifications: [
    [
      'fixture:city-blessed',
      (ctx, city: City) =>
        new Notification('fixture.blessed', { city: city.name() }),
    ],
  ],
  foreign: {
    City: {
      fixtureFaith: (city: City) => faith.get(city) ?? 0,
      fixtureSaints: (city: City) => saints.get(city) ?? [],
    },
  },
});
