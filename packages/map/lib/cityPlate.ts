import {
  DrawnPlateBadge,
  plateBadgesFor,
} from '@civ-clone/ui-client/lib/cityPlateBadges';
import { City } from '@civ-clone/ui-protocol/types';
import { buildOutlook } from '@civ-clone/ui-client/lib/cityTurns';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';

// What a city's label on the map says (#2185), for any map to draw its own way: a banner, the classic label, or another
//  map's. All of it is from what the city's data carries, so a rival's has its size, its name and its flags (#274).

/** What a label says however small it's drawn. */
export type CityPlateSummary = {
  name: string;
  size: number;
  /** In civil disorder, which a rival's is sent too (#265). */
  disorder: boolean;
  celebrating: boolean;
  /** What the game's plugins say of it (`cityPlateBadges`). */
  badges: DrawnPlateBadge[];
};

export type CityPlate = CityPlateSummary & {
  /**
   * What's being built, or null for a city whose build isn't known: the turns it takes, and whether a rule holds
   *  it now that it's paid for (#959, #970). The turns are null for nothing, for never, and while it's held.
   */
  production: { turns: number | null; held: boolean } | null;
  /** How far it is towards its next size, and whether it's losing food, or null where that isn't known. */
  food: { progress: number; cost: number; starving: boolean } | null;
};

/** What `city`'s label says at a glance, with nothing worked out. */
export const cityPlateSummary = (city: City): CityPlateSummary => ({
  name: cityName(city),
  size: city.growth.size,
  disorder: Boolean(city.civilDisorderDeclared),
  celebrating: Boolean(city.celebrateLeader),
  badges: plateBadgesFor(city),
});

/** What `city`'s label says where there's room for all of it. */
export const cityPlate = (city: City): CityPlate => {
  const { build, growth } = city,
    outlook = build?.building ? buildOutlook(city) : null,
    turns = outlook?.turns ?? 0,
    held = outlook?.hold?.now ?? false;

  return {
    ...cityPlateSummary(city),
    production: build
      ? {
          turns: turns > 0 && !held ? turns : null,
          held,
        }
      : null,
    food:
      build && growth.cost
        ? {
            progress: growth.progress.value,
            cost: growth.cost.value,
            starving: reduceKnownYield(city.yields ?? [], 'Food') < 0,
          }
        : null,
  };
};

export default cityPlate;
