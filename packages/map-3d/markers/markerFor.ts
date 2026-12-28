// What the 3D map marks on a square (docs/3d-renderer-plan.md 1.3, 2.1): its city and the unit on top of its stack, with
//  what the unit's flag shows (spec §6.3). Pure: the stage draws what this says.
//
// The unit on top is the one the 2D map draws there: the active unit if it's in the stack, or else the one with the best
//  defence, as the engine sends it. Hidden (`t`), none is marked, the unit awaiting orders neither, as on the 2D map (#804,
//  #1375), so the land under it can be seen.

import { City, Player, Tile, Unit } from '@civ-clone/ui-protocol/types';
import {
  cityStateColour,
  isCityState,
} from '@civ-clone/ui-protocol/lib/cityState';
import unitShown from '@civ-clone/ui-map/lib/unitShown';
import type { FlagMark } from '@civ-clone/ui-client/lib/unitMarks';
import { promotionsOf } from '@civ-clone/ui-client/lib/promotions';

/**
 * Two colours, a civilization's first and second, as CSS colours, and a third where its units' stands aren't in its
 *  second: a city state's, in black (#2299).
 */
export type MarkerColours = readonly [string, string, string?];

export type CityMarker = {
  name: string;
  size: number;
  colours: MarkerColours;
  // In civil disorder, as the engine has declared it.
  disorder: boolean;
  // Its banner hung below its square in its place (`MapView3DDeps['cityBanners']`): no name over it.
  unnamed?: true;
};

export type UnitMarker = {
  // The unit's own id, as the page has it.
  id: string;
  // The unit type's name, and the names of the kinds it's of (`Naval`, `Air`, …), as the engine sends them.
  type: string;
  kinds: readonly string[];
  colours: MarkerColours;
  // How many units are in the stack.
  count: number;
  active: boolean;
  // For the unit awaiting orders, whether a ring's at its feet, as the player chose how it's marked (a ring, or both a
  //  ring and a blink): where it's not said, it is.
  ring?: boolean;
  // And the colour it's marked in, its ring and the pointer over it, as the theme gives it: pale gold where not said.
  ringColour?: string;
  // Fortified, sleeping or at work: the engine's own word for what it's doing.
  busy: boolean;
  // What the engine says of it: `Fortified` among its improvements, and whether it has a promotion (`Veteran`, or an
  //  add-on's: `Promotion` in its class chain), marked with a ★.
  fortified: boolean;
  veteran: boolean;
  // What a game's plugins mark it with (`unitMarks`), in order, on its flag after the rest: each mark's text (a level
  //  owed's chevron, say), or its drawing (a religion's icon). None where they mark it with nothing.
  marks?: readonly FlagMark[];
  // Its hit points as a fraction of its most, where the rules have them (Civ2) and it's hurt; `null` otherwise.
  health: number | null;
  // The letter for what it's busy with, as the 2D map writes it over the unit, or nothing.
  status: string | null;
  // Which way it faces on the ground, turned from south (`+v`) towards east (`+u`), in radians: the way it last moved,
  //  or last attacked, as the page saw it. South when it hasn't been seen to.
  facing: number;
  // How many times life size its figures are drawn: `UNIT_SCALE` times the size the player chose.
  size: number;
  // The model a set of models draws it with (`MapView3DDeps['models']`), once it's loaded: the built-in set's figures
  //  where there's none.
  model?: string;
};

export type TileMarker = {
  city: CityMarker | null;
  unit: UnitMarker | null;
  // Whether its square has a city, shown or hidden (`t`): a unit stands in front of the city's buildings, or where
  //  they'd stand with the towns hidden, either way. Where it's not said, where the city's marked.
  inCity?: boolean;
};

// Grey, for a player whose civilization doesn't say its colours.
const NO_COLOURS: MarkerColours = ['#9a9a9a', '#4a4a4a'];

/** A player's first two colours, as their civilization's `colors` attribute lists them. */
export const coloursOf = (
  player: Pick<Player, 'civilization'>
): MarkerColours => {
  const colours = player.civilization?.attributes?.find(
    (attribute) => attribute.name === 'colors'
  )?.value;

  if (!Array.isArray(colours) || typeof colours[0] !== 'string') {
    return NO_COLOURS;
  }

  const second = typeof colours[1] === 'string' ? colours[1] : colours[0];

  return isCityState(player)
    ? [colours[0], second, cityStateColour]
    : [colours[0], second];
};

/**
 * The unit the 2D map draws on top of `units` (`unitShown`): the active one, or the best defender, `atSea` of those
 *  aboard nothing, if any is.
 */
export const unitOnTop = (
  units: readonly Unit[],
  activeUnitId: string | null,
  atSea: boolean = false
): Unit | null => unitShown(units, activeUnitId, atSea);

/**
 * How the page words what markers show, as its other maps and windows do: a city's name, the letter for what a busy
 *  unit's doing, and the marks a game's plugins give a unit.
 */
export type MarkerWords = {
  cityName?: (city: City) => string;
  unitStatus?: (unit: Unit) => string | null;
  // What a game's plugins mark a unit with (the page's `unitMarks`, in `@civ-clone/ui-client/lib/unitMarks`): each mark's
  //  text or drawing, in order. The 3D map's script has none of the page's registries, so it's handed them.
  unitMarks?: (unit: Unit) => readonly FlagMark[];
};

// A unit's hit points as a fraction of its most, when it has lost some.
const healthOf = (unit: Unit): number | null => {
  const { current, max } = unit.hitPoints ?? { current: 0, max: 0 };

  return max > 0 && current < max ? Math.max(0, current / max) : null;
};

// What a game's plugins mark a unit with, as the page says (`MarkerWords['unitMarks']`): kept off the
//  marker where there are none, so a marker with no plugin's marks is as it was.
const marksOf = (
  unit: Unit,
  words: MarkerWords
): { marks?: readonly FlagMark[] } => {
  const marks = (words.unitMarks?.(unit) ?? []).filter((mark) => mark !== '');

  return marks.length === 0 ? {} : { marks: [...marks] };
};

/**
 * What to mark on `tile`, with the unit `activeUnitId` active, and the units and cities `shown` or hidden (`t`):
 *  nothing, for a square with neither. Its words are the page's, where it gives them; and its unit's drawn with the
 *  model `modelOf` says for its type, where it says one. `topUnitId`'s on top, where it's given and there, whichever's
 *  active or the best defender: what fell in a battle, say, is drawn with the unit that fought on top (#1344).
 */
export const markerFor = (
  tile: Pick<Tile, 'city' | 'units'> & Partial<Pick<Tile, 'isWater'>>,
  activeUnitId: string | null,
  shown: boolean,
  words: MarkerWords = {},
  facingOf: (unit: Unit) => number = () => 0,
  unitSize: number = 1,
  modelOf: (type: string) => string | null = () => null,
  topUnitId: string | null = null
): TileMarker | null => {
  const units = tile.units ?? [],
    top =
      units.find(({ id }) => id === topUnitId) ??
      unitOnTop(units, activeUnitId, tile.isWater === true && !tile.city),
    active = top !== null && top.id === activeUnitId,
    model = top === null ? null : modelOf(top._),
    city: CityMarker | null =
      shown && tile.city
        ? {
            name: words.cityName?.(tile.city) ?? tile.city.name,
            size: tile.city.growth?.size ?? 1,
            colours: coloursOf(tile.city.player),
            disorder: tile.city.civilDisorderDeclared === true,
          }
        : null,
    unit: UnitMarker | null =
      top !== null && shown
        ? {
            id: top.id,
            type: top._,
            kinds: top.__ ?? [],
            colours: coloursOf(top.player),
            count: units.length,
            active,
            busy: top.busy !== null && top.busy !== undefined,
            fortified: (top.improvements ?? []).some(
              ({ _ }) => _ === 'Fortified'
            ),
            veteran: promotionsOf(top).length > 0,
            ...marksOf(top, words),
            health: healthOf(top),
            status: (top.busy ? words.unitStatus?.(top) : null) || null,
            facing: facingOf(top),
            size: unitSize,
            ...(model === null ? {} : { model }),
          }
        : null;

  return city === null && unit === null
    ? null
    : { city, unit, inCity: Boolean(tile.city) };
};

export default markerFor;
