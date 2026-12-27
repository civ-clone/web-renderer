// A test-only UI package's worker part (#1819), for `tests/engine/workerContributions.ts`: as a plugin's UI package
//  does, it hands the worker client an action of its own and what acts on it, a notice, a field another player's city
//  shows, one only the city's own player is sent, one only a unit's own player is sent, which of a unit's improvements
//  another player sees and what changes them, and Civilopedia entries, as it is imported.
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { DataObject } from '@civ-clone/core-data-object/DataObject';
import City from '@civ-clone/core-city/City';
import { instance as additionalDataRegistry } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import Notification from '@civ-clone/ui-protocol/Notification';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import Unit from '@civ-clone/core-unit/Unit';
import UnitImprovement from '@civ-clone/core-unit-improvement/UnitImprovement';
import contribute from '@civ-clone/ui-worker-client/contributions';

export class FixtureBlessCity extends PlayerAction {}

/** Each city's faith, as the plugin's own state would hold it. */
export const faith = new Map<City, number>();

/** Each city's saints, a list the plugin goes on changing after another player has seen it. */
export const saints = new Map<City, string[]>();

/** What the handler was given, so the test can tell it ran. */
export const blessed: City[] = [];

/** A unit of the plugin's, and a concept page about what it does, which links to it (#1821). */
export class FixtureMissionary extends Unit {}
export class FixtureFaithConcept {}

export const NAME = '@civ-clone/ui-test-plugin';

/** A unit's mark of the plugin's, which everyone who sees the unit sees, as a promotion is; and one only its player does. */
export class FixtureHalo extends UnitImprovement {}
export class FixtureVow extends UnitImprovement {}

/** Raised with a unit when it's given a halo where it stands. */
export const HALO_GIVEN = 'fixture:halo-given';

/** What each city could buy with its player's faith, sent with the city to its own player alone. */
export const offers = new Map<City, number>();

/** An offer as an object of its own, which goes with the city as it is sent. */
export class FixtureOfferItem extends DataObject {}

additionalDataRegistry.register(
  new AdditionalData(
    City,
    'fixtureOffer',
    (city: City) => offers.get(city) ?? 0
  ),
  new AdditionalData(City, 'fixtureOfferItem', () => new FixtureOfferItem()),
  // A unit's experience, as base-unit-experience's `experience` is: its own player's alone.
  new AdditionalData(Unit, 'fixtureExperience', () => ({ xp: 7, next: 10 }))
);

// What every unit has vowed, as `fixtureCreed` shows it.
export const vows: string[] = ['silence'];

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
  civilopedia: () => [
    { Item: FixtureFaithConcept, kind: 'concept', links: [FixtureMissionary] },
    { Item: FixtureMissionary, kind: 'unit' },
  ],
  foreign: {
    City: {
      fixtureFaith: (city: City) => faith.get(city) ?? 0,
      fixtureSaints: (city: City) => saints.get(city) ?? [],
    },
    Unit: {
      improvements: (improvement) => improvement instanceof FixtureHalo,
      data: {
        fixtureCreed: (unit) => ({ of: unit.constructor.name, vows }),
        // Not plain data, which a unit can't show.
        fixtureOdd: () => new Date() as any,
      },
      changedBy: [HALO_GIVEN],
    },
  },
  ownerOnly: {
    City: ['fixtureOffer', 'fixtureOfferItem'],
    Unit: ['fixtureExperience'],
  },
});
