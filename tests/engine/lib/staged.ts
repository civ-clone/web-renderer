// A late game brought forward (civ-clone/web-renderer#1133): at a turn, every player learns every advance and the one
//  with the most citizens has the Apollo Program, so a game shows whether its computer players can win the space race
//  once research no longer holds them back. `tools/soak.js --grant-advances-at` asks for it.

import AvailableCityBuildItemsRegistry, {
  instance as availableCityBuildItemsRegistryInstance,
} from '@civ-clone/core-city-build/AvailableCityBuildItemsRegistry';
import Advance from '@civ-clone/core-science/Advance';
import BuildingComplete from '@civ-clone/core-city-build/Rules/BulidingComplete';
import City from '@civ-clone/core-city/City';
import { instance as advanceRegistryInstance } from '@civ-clone/core-science/AdvanceRegistry';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as wonderRegistryInstance } from '@civ-clone/core-wonder/WonderRegistry';

const APOLLO = 'ApolloProgram';

export const grantAdvances = (
  available: AvailableCityBuildItemsRegistry = availableCityBuildItemsRegistryInstance
): void => {
  const players = playerRegistryInstance
    .entries()
    .filter((player) => !isBarbarian(player));

  players.forEach((player) => {
    const research = playerResearchRegistryInstance.getByPlayer(player);

    (advanceRegistryInstance.entries() as unknown as (typeof Advance)[])
      // Future Technology can be learnt again and again, and only once everything else is known.
      .filter((AdvanceType) => !AdvanceType.repeatable)
      .forEach((AdvanceType) => research.addAdvance(AdvanceType));
  });

  const sizeOf = (city: City): number =>
      cityGrowthRegistryInstance.getByCity(city).size(),
    citizensOf = (cities: City[]): number =>
      cities.reduce((sum, city) => sum + sizeOf(city), 0),
    [cities] = players
      .map((player) => cityRegistryInstance.getByPlayer(player))
      .sort((a, b) => citizensOf(b) - citizensOf(a)),
    [city] = [...(cities ?? [])].sort((a, b) => sizeOf(b) - sizeOf(a)),
    Apollo = available
      .entries()
      .find((item) => (item as unknown as Function).name === APOLLO);

  if (
    city === undefined ||
    Apollo === undefined ||
    wonderRegistryInstance
      .entries()
      .some((wonder) => wonder.constructor.name === APOLLO)
  ) {
    return;
  }

  // As a city that finishes it does, so everything that follows a Wonder does here too.
  ruleRegistryInstance.process(
    BuildingComplete,
    cityBuildRegistryInstance.getByCity(city),
    Apollo.build(city, ruleRegistryInstance)
  );
};

/** Grants them as turn `at` starts. Called once the set has loaded, before the game starts. */
export const grantAdvancesAt = (at: number): void => {
  engine.on('turn:start', (): void => {
    if (turnInstance.value() === at) {
      grantAdvances();
    }
  });
};

export default grantAdvancesAt;
