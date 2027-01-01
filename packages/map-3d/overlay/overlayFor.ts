// What the 3D map lays on a square's land (docs/3d-renderer.md §5, plan 3.2 and 3.4): its roads and railroads, joined to
//  their neighbours as the 2D map joins them; irrigation or farmland; a mine, a fortress, an airbase; pollution; its
//  specials; a hut; and what grows there. Pure: `overlayMesh.ts` makes the shapes.
//
// Roads join as the 2D map's do: both maps ask `routesOn`. The ways are the world's topology's, so a road follows
//  square, hex or diamond neighbours alike. What's there is the engine's to say: this only draws it.

import type { AqueductSource } from './aqueducts';
import type { Route as RouteOf } from '@civ-clone/ui-client/lib/tileFacts';
import {
  hasImprovement,
  isSea,
  isSeen,
  routesOn,
} from '@civ-clone/ui-client/lib/tileFacts';
import type { PierBeside, PierSide } from './docks';
import type { WonderSiteKind } from '@civ-clone/ui-models-builtin/wonders';
import landmarksOf, { pluginLandmarksOf } from './landmarks';
import type {
  BuildingStyle,
  Era,
  Player,
  Tile,
} from '@civ-clone/ui-protocol/types';
import { improvementLookOf } from '@civ-clone/ui-models-builtin/improvements';
import type { ImprovementShape } from '@civ-clone/ui-models-builtin/improvements';
import {
  NaturalWonderShape,
  naturalWonderLookOf,
} from '@civ-clone/ui-models-builtin/naturalWonders';
import type { Landmark } from '@civ-clone/ui-models-builtin/landmarks';
import { STYLES } from './eras';
import { growthOf } from '@civ-clone/ui-models-builtin/vegetation';
import { disorderColumns } from './disorder';
import { coloursOf } from '../markers/markerFor';
import { flagsFor } from './celebration';
import {
  CityPlan,
  SuburbPlan,
  citySeed,
  farSuburbStepsFor,
  planFor,
  suburbStepsFor,
} from './sprawl';

/** A neighbour of a square: how far off it is, in squares, before the world wraps, and what's on it. */
export type OverlayNeighbour = {
  offset: readonly [number, number];
  tile: Pick<Tile, 'city' | 'improvements'> &
    Partial<Pick<Tile, 'isWater' | 'rubble' | 'terrain' | 'x' | 'y'>>;
  // Beside a sea square, a city's pier (`docks.ts`'s `pierOf`), where it has one: the square its quay's street runs
  //  down to (`quayOf`), by its offset from the sea square, [0, 0] for that one, and the side of the street it's on.
  //  None where it has none, or the quay's neither that square nor one of its neighbours.
  pier?: { quay: readonly [number, number]; side: PierSide } | null;
  // Beside a city with docks, the pier of a city with docks on this neighbour that's laid first, which its own keeps
  //  clear of (#1468): where it starts and ends, from this neighbour's middle. None where it has none, or it's laid
  //  after.
  pierBeside?: Pick<PierBeside, 'from' | 'to'>;
  // Where one of your cities' Wonders stands on it (`wonders.ts`): none of its woods run across to it.
  wonder?: true;
};

/**
 * A piece of a wall's run on a square (the Great Wall, `wonders.ts`'s `wallRuns`): the neighbours across an edge it
 *  joins, by offset; the way to its city's middle from the square's own; and whether it's the Wonder's own square, with
 *  its gate.
 */
export type WallOn = {
  joins: (readonly [number, number])[];
  city: readonly [number, number];
  gate: boolean;
};

/**
 * A piece of an aqueduct's run on a square (`aqueducts.ts`'s `aqueductRuns`): the neighbours across an edge it joins,
 *  by offset; the way to its city's middle from the square's own; and, at its far end, where its water comes from.
 */
export type AqueductOn = {
  joins: (readonly [number, number])[];
  city: readonly [number, number];
  source?: AqueductSource;
};

/** One of your cities' Wonders on a square (`wonders.ts`): its type name, and the ground it found, as its site kind. */
export type WonderOn = {
  name: string;
  kind: WonderSiteKind;
};

/**
 * The seed a city on `tile` is laid out from (`citySeed`): from its square, which a city never leaves, so its buildings
 *  stay as they are whoever holds it. A rival's city reaches the page as a stand-in with an id of its own, so its id
 *  changes as it's taken from or by the player (#1430). From its id where the square isn't said.
 */
export const townSeedOf = (
  tile: Partial<Pick<Tile, 'x' | 'y'>>,
  city: Pick<NonNullable<Tile['city']>, 'id' | 'name'>
): number =>
  typeof tile.x === 'number' && typeof tile.y === 'number'
    ? citySeed(`${tile.x},${tile.y}`)
    : citySeed(String(city.id ?? city.name ?? ''));

/** A destroyed city's rubble (`SquareOverlay#rubble`): its town's plan, and how far it's broken down, from 0 to 1. */
export type RubblePlan = CityPlan & { broken: number };

/** How big a town a destroyed city's rubble is laid out as: whatever it was, it was small when it went. */
export const RUBBLE_SIZE = 3;

/** The ways a road or railroad leaves its tile, by its neighbours' offsets, or that it's on its own. */
export type Route = RouteOf<readonly [number, number]>;

export type SquareOverlay = {
  road: Route | null;
  railroad: Route | null;
  irrigation: 'irrigation' | 'farmland' | null;
  mine: boolean;
  fortress: boolean;
  airbase: boolean;
  pollution: boolean;
  // Its features drawn as specials, as `[terrain, feature]`: not those drawn some other way (rivers).
  specials: (readonly [string, string])[];
  // Those of them its marks brought to a Wonder's tile, by feature (`revealedOn`): laid once the Wonder has its place.
  revealed?: string[];
  hut: boolean;
  // Its terrain, and whether anything grows on it (`growthOf`): on a city's lot, nothing grows, as its sprawl's laid.
  terrain: string;
  vegetation: boolean;
  // For fields, its neighbours with fields too, irrigated or farmland, by offset: its fields meet theirs across the
  //  edge between them (`reachOf`). Not a city, or where a Wonder stands. None where it has no fields.
  fields?: (readonly [number, number])[];
  // Of those, the ones whose fields are like its own: as irrigated (or farmland), on the same terrain, so sown alike,
  //  which a plot may carry on into across the edge between them (`plotsOf`, #1551).
  alike?: (readonly [number, number])[];
  // For fields, its neighbours that are the sea, by offset: where no river runs through it, the channel feeding its
  //  ditches comes from the nearest (`feederOf`). None where it has no fields.
  watered?: (readonly [number, number])[];
  // Where something floats on its still water (`Growth#floating`), its neighbours that are the sea, by offset: none
  //  floats on the sea's water at its shore (`LILY_PADS`).
  seaward?: (readonly [number, number])[];
  // For woods, its neighbours of the same woods that grow them (`Growth#canopy`), by offset: the canopy runs across
  //  to them. Not one on a city's lot, or cleared (fields, a fortress, an airbase), or never seen.
  woods: (readonly [number, number])[];
  // For woods, or a square with a city's houses or a Wonder on it, its neighbours with a road or a city, by offset: a
  //  road between two of them that crosses this square's corner, a diagonal road beside it, is one its trees, houses
  //  and Wonder keep clear of too.
  paths: (readonly [number, number])[];
  // Of those, the pairs whose road between them is drawn, where only some are (`Land`'s drawn links): those its trees,
  //  houses and Wonder keep clear of. Every pair of them beside each other, where it's not given.
  pathLinks?: (readonly [
    readonly [number, number],
    readonly [number, number]
  ])[];
  // Of those, the roads and railroads beside a river, as they're drawn, as points relative to its middle: one keeps to
  //  its bank (`banks.ts`), which may take it past the corner into this square, off the line between its neighbours'
  //  middles. What stands on it keeps clear of those too. Given as it's laid, not as it's compared.
  pastRoutes?: (readonly (readonly [number, number])[])[];
  // Where its roads and railroads meet, as an offset from its middle (`junctionOf`): on a mountain, beside its peak,
  //  so they go round it rather than over it. Their middle, where it's not given.
  junction?: readonly [number, number];
  // A city's lot, laid out as its sprawl (`sprawl.ts`): its seed, how many lots it's built and how tall, the ways its
  //  streets go out, by its neighbours' offsets (a road coming in), and its neighbours of sea, the way its quay's to
  //  be. Nothing else is laid on a city's lot.
  city: CityPlan | null;
  // The houses of each city beside it that has spread onto it (`suburb`), by its seed, how far out it's spread, and the
  //  offset to it: on land that isn't steep or taken by a mine, a fortress or an airbase. Fields give way to them. Where
  //  no city's beside it, those of each city two out from it that line its road or railroad (`SuburbPlan#far`).
  suburbs: SuburbPlan[];
  // Where it has them, every city beside it, whatever its size, by offset: each builds on its own side, and the ways in
  //  to each are kept clear.
  beside: (readonly [number, number])[];
  // Where a Wonder stands, its neighbours seen and on the land, by offset, or at sea, those of the sea: the ways a unit
  //  walks, or a ship sails, off it, which the Wonder keeps off where it has room (#1471). None elsewhere.
  walks?: (readonly [number, number])[];
  // Where a Wonder stands at sea, its neighbours seen and on the land, by offset: the shore it stands nearest. None
  //  elsewhere.
  shore?: (readonly [number, number])[];
  // Each city beside it with a pier (`docks.ts`) that may reach it, by offset, the square its quay's street runs down
  //  to, by offset, this one or a neighbour, and the side of the street it's on: what stands there, at sea or on the
  //  land beside a corner quay, keeps clear of its pier. None where there are none.
  harbours?: {
    city: readonly [number, number];
    quay: readonly [number, number];
    side: PierSide;
  }[];
  // A city's lot with its town hidden (`t`, `Land#showTowns`), laid as the land it stands on: a unit there still stands
  //  in front of where its buildings are, so what grows keeps clear of that spot, as of the middle.
  front?: true;
  // One of your cities' Wonders standing on it (`wonders.ts`): it clears its ground, so no city's houses spread onto
  //  it and nothing grows there; fields give way to it. None where there's none, or the towns are hidden (`t`).
  wonder?: WonderOn;
  // A piece of a wall's run on it (`WallOn`): its wall runs across it, clear of a unit at its middle, and what grows or
  //  is built there keeps off it. None elsewhere.
  wall?: WallOn;
  // A piece of an aqueduct's run on it (`AqueductOn`): it runs across it, as a wall's does, clear of a unit at its
  //  middle, and what grows or is built there keeps off it. None elsewhere.
  aqueduct?: AqueductOn;
  // The rubble of a city destroyed there (`Tile#rubble`), as it breaks down: laid out as a small town of its builder's
  //  age and tradition was, its streets out to the roads, and how far it's broken down, from 0 to 1. Nothing grows
  //  there, no fields are sown and no city's houses spread onto it, till it's gone. None elsewhere, or with the towns
  //  hidden (`t`).
  rubble?: RubblePlan;
  // A pond on it (#1509, `terrain/rivers.ts`), its river on its own: its reeds, bulrushes and ducks are laid round it
  //  (`pondLife`), on a square with nothing else on it too.
  pond?: true;
  // A game's plugin's tile improvements on it that the map draws (`PluginImprovements`): none where there are none.
  pluginImprovements?: PluginImprovements;
  // A game's plugin's natural wonder on it (`NaturalWonderOn`): it fills its square, so it's not a special, no city's
  //  houses spread onto it, nothing grows there and fields give way to it, as for a Wonder. None where there's none.
  naturalWonder?: NaturalWonderOn;
};

/**
 * A game's plugin's natural wonder on a square, as the page's `naturalWonderLooks` say: its feature's type name, the
 *  shape it's drawn as, and how much larger or smaller than that shape's own size.
 */
export type NaturalWonderOn = {
  name: string;
  shape: NaturalWonderShape;
  scale: number;
};

/**
 * The natural wonder on `tile` (`naturalWonderLooks` on the page): the first of its features given a look, in their
 *  names' order (by code point, the same whatever the player's language), or none.
 */
export const naturalWonderOf = (
  tile: Partial<Pick<Tile, 'terrain'>>
): NaturalWonderOn | null => {
  for (const name of (tile.terrain?.features ?? [])
    .map(({ _ }) => _)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const look = naturalWonderLookOf(name);

    if (look !== undefined) {
      return { name, shape: look.shape, scale: look.scale ?? 1 };
    }
  }

  return null;
};

/**
 * A game's plugin's tile improvement the map draws, as the page's `improvementLooks` say: its type name, the built-in
 *  landmark or shape it's drawn as and how much larger, and whether it clears its ground, all of it but for woods, in
 *  which it clears a glade, and takes it from a city's houses and a Wonder.
 */
export type PluginImprovement = {
  name: string;
  like: Landmark | ImprovementShape;
  scale: number;
  clears: boolean;
  takes: boolean;
};

/**
 * A square's plugin's tile improvements the map draws, in their names' order, and the era they're built in: that of
 *  the first city beside it, by its neighbours' order, whose owner's age is known, as the square's likely its; or else
 *  ancient (`IMPROVEMENT_ERA`), as the map isn't told whose land it is. In no tradition, as a city's landmarks are.
 */
export type PluginImprovements = {
  looks: PluginImprovement[];
  era: Era;
};

/** The era a plugin's improvement is built in where no city beside its square says (`PluginImprovements`). */
export const IMPROVEMENT_ERA: Era = 'ancient';

/** Terrain too steep to build on. */
export const STEEP = ['Mountains'];

/** Improvements that take the ground, so a city's houses don't spill onto it, nor a Wonder stand on it. */
export const UNBUILT = ['Mine', 'Fortress', 'Airbase'];

/** Features drawn otherwise than as a special: Civ2's rivers, which are drawn as rivers (§5.3). */
export const NOT_SPECIALS = ['River'];

/**
 * The specials a game's plugins' marks on a tile stand for (`TileMarkLook#special`), by the engine's names, each with
 *  the tile's own it's drawn in place of (`insteadOf`, as on the 2D map).
 */
export type MarkedSpecials = (
  tile: Tile
) => readonly { special: string; insteadOf?: readonly string[] }[];

const noMarkedSpecials: MarkedSpecials = () => [];

let markedSpecials: MarkedSpecials = noMarkedSpecials;

/** Where `specialsOn` finds the specials a tile's marks stand for from now on: the 3D map sets it from the page. */
export const lookUpMarkedSpecials = (marked: MarkedSpecials): (() => void) => {
  // A function of this call's own, so what stops it can't stop a later one's.
  const installed: MarkedSpecials = (tile) => marked(tile);

  markedSpecials = installed;

  return (): void => {
    if (markedSpecials === installed) {
      markedSpecials = noMarkedSpecials;
    }
  };
};

// `features` drawn as specials, each once: not those drawn some other way (`NOT_SPECIALS`), nor natural wonders, which
//  fill their tiles (`naturalWonder`).
const asSpecials = (features: readonly string[]): string[] =>
  [...new Set(features)].filter(
    (feature) =>
      !NOT_SPECIALS.includes(feature) &&
      naturalWonderLookOf(feature) === undefined
  );

/**
 * The specials `tile`'s land has, whatever its marks stand for: what a Wonder's place hangs on, as a mark may come at
 *  any time, a deposit's once its advance is known, and a Wonder standing stays where it is (#2141).
 */
export const ownSpecialsOn = (tile: Pick<Tile, 'terrain'>): string[] =>
  asSpecials((tile.terrain?.features ?? []).map(({ _ }) => _));

/**
 * What's drawn on `tile` as specials, each once: its features, but for those drawn some other way (`NOT_SPECIALS`) and
 *  natural wonders, which fill their squares (`naturalWonder`); and those its marks stand for, in place of the features
 *  they say.
 */
export const specialsOn = (tile: Pick<Tile, 'terrain'>): string[] => {
  const marked = markedSpecials(tile as Tile),
    replaced = marked.flatMap(({ insteadOf }) => insteadOf ?? []);

  return asSpecials([
    ...(tile.terrain?.features ?? [])
      .map(({ _ }) => _)
      .filter((feature) => !replaced.includes(feature)),
    ...marked.map(({ special }) => special),
  ]);
};

// Which of `tile`'s specials its marks brought, neither its land's own nor in place of one of them: laid once a Wonder
//  there has its place (`SquareOverlay#revealed`).
const revealedOn = (tile: Pick<Tile, 'terrain'>): string[] => {
  const own = ownSpecialsOn(tile),
    inPlace = markedSpecials(tile as Tile)
      .filter(({ insteadOf }) => insteadOf?.some((each) => own.includes(each)))
      .map(({ special }) => special);

  return specialsOn(tile).filter(
    (special) => !own.includes(special) && !inPlace.includes(special)
  );
};

/**
 * The tradition a player's cities are built in (`BuildingStyle`): their civilization's `buildingStyle` attribute, as
 *  the rules give it, or none, where it's missing or isn't one the map builds (`STYLES`).
 */
export const styleOf = (
  player?: Pick<Player, 'civilization'> | null
): BuildingStyle | null => {
  const style = player?.civilization?.attributes?.find(
    ({ name }) => name === 'buildingStyle'
  )?.value;

  return typeof style === 'string' &&
    Object.prototype.hasOwnProperty.call(STYLES, style)
    ? (style as BuildingStyle)
    : null;
};

// Whether a player's civilization says its colours (`coloursOf`): a barracks' flag is red where it doesn't, rather than
//  the grey a marker is.
const hasColours = (player: Pick<Player, 'civilization'>): boolean => {
  const colours = player.civilization?.attributes?.find(
    ({ name }) => name === 'colors'
  )?.value;

  return Array.isArray(colours) && typeof colours[0] === 'string';
};

/**
 * The improvements of a game's plugin on `tile` that the map draws (`improvementLooks` on the page), in their names'
 *  order (by code point, the same whatever the player's language), each once.
 */
export const pluginImprovementsOf = (
  tile: Pick<Tile, 'improvements'>
): PluginImprovement[] =>
  [...new Set((tile.improvements ?? []).map(({ _ }) => _))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap((name): PluginImprovement[] => {
      const look = improvementLookOf(name);

      return look === undefined
        ? []
        : [
            {
              name,
              like: look.like,
              scale: look.scale,
              clears: look.clears === true,
              takes: look.takes === true,
            },
          ];
    });

/**
 * The improvements on `tile` that take its ground, so a city's houses don't spill onto it, nor a Wonder stand on it:
 *  those of `UNBUILT`, and a game's plugin's that say they do (`ImprovementLook#takes`).
 */
export const takersOf = (tile: Pick<Tile, 'improvements'>): string[] => [
  ...UNBUILT.filter((name) => hasImprovement(tile, name)),
  ...pluginImprovementsOf(tile)
    .filter(({ takes }) => takes)
    .map(({ name }) => name),
];

/** Whether `tile`'s ground is taken (`takersOf`). */
export const takenBy = (tile: Pick<Tile, 'improvements'>): boolean =>
  takersOf(tile).length > 0;

/**
 * Whether the whole of `tile`'s ground is cleared of woods, by `CLEARED`. A game's plugin's improvement that clears its
 *  ground (`PluginImprovement#clears`) only clears a glade for itself, so a forest with one still looks like a forest.
 */
export const clearedBy = (tile: Pick<Tile, 'improvements'>): boolean =>
  CLEARED.some((name) => hasImprovement(tile, name));

/** Ground cleared of what grows there: fields, a fortress, an airbase. A pond's not on it either (`Land`). */
export const CLEARED = ['Irrigation', 'Farmland', 'Fortress', 'Airbase'];

/**
 * The woods `tile` grows (`Growth#canopy`), or none: none on a city's lot or its rubble, on cleared ground, or where a
 *  natural wonder fills it.
 */
export const woodsOf = (
  tile: Pick<Tile, 'improvements'> &
    Partial<Pick<Tile, 'city' | 'rubble' | 'terrain'>>
): string | null =>
  tile.city || tile.rubble || clearedBy(tile) || naturalWonderOf(tile) !== null
    ? null
    : growthOf(tile.terrain?._ ?? 'Unknown')?.canopy ?? null;

/**
 * What's laid on `tile`'s land, its `neighbours` all round it: nothing, for a square with none of it; or a city's lot,
 *  its sprawl, which takes the square, as the 2D map's city covers its square's road and fields; beside a city that's
 *  grown, its houses; one of your cities' Wonders, `wonder`, where one stands on it, clearing its ground; a piece of
 *  a wall's run, `wall`, where one crosses it; its `pond`, where its river's on its own; and a piece of an aqueduct's
 *  run, `aqueduct`, where one crosses it.
 */
export const overlayFor = (
  tile: Pick<Tile, 'improvements' | 'terrain' | 'goodyHut'> &
    Partial<Pick<Tile, 'city' | 'isWater' | 'rubble' | 'x' | 'y'>>,
  neighbours: readonly OverlayNeighbour[],
  wonder: WonderOn | null = null,
  wall: WallOn | null = null,
  pond = false,
  aqueduct: AqueductOn | null = null,
  // The cities two out from it (`SuburbPlan#far`), by offset: none where none's given.
  further: readonly OverlayNeighbour[] = []
): SquareOverlay | null => {
  // What runs across it, kept clear of the ways units walk into it, as a wall is.
  const runs = wall !== null || aqueduct !== null,
    // The piers of the cities beside a city that are laid before its own (`CityPlan#piersBeside`): none where it has
    //  no sea beside it, so no docks.
    piersBesideOf = (
      around: readonly OverlayNeighbour[]
    ): { piersBeside?: PierBeside[] } => {
      const piers = around.some(({ tile: neighbour }) => isSea(neighbour))
        ? around.flatMap(({ offset, pierBeside }) =>
            pierBeside === undefined ? [] : [{ city: offset, ...pierBeside }]
          )
        : [];

      return piers.length === 0 ? {} : { piersBeside: piers };
    };

  if (tile.city) {
    const city = tile.city;

    return {
      road: null,
      railroad: null,
      irrigation: null,
      mine: false,
      fortress: false,
      airbase: false,
      pollution: false,
      specials: [],
      hut: false,
      terrain: tile.terrain?._ ?? 'Unknown',
      vegetation: false,
      woods: [],
      paths: [],
      // From its square (`townSeedOf`): the same city whoever holds it. Out to each neighbour whose road or railroad
      //  comes in, as it lays its half (a road where the city's square has one too, or a railroad, which joins a city),
      //  and towards the sea. In civil disorder, fires on its roofs (`disorder.ts`); celebrating, flags on them
      //  (`celebration.ts`), as the city's shown. Built in its owner's age (`eras.ts`, D9), a rival's as its stand-in
      //  carries it, and walled where it has walls, a rival's as its stand-in says (#1170). Its landmarks
      //  (`landmarks.ts`), those of its buildings the map draws so, a game's plugin's among them: your own city's, as a
      //  rival's aren't sent. Its owner's colours, for its barracks' flag.
      city: {
        ...planFor(
          townSeedOf(tile, city),
          city.growth?.size ?? 1,
          neighbours
            .filter(
              ({ tile: neighbour }) =>
                hasImprovement(neighbour, 'Road') &&
                (hasImprovement(tile, 'Road') ||
                  hasImprovement(neighbour, 'Railroad'))
            )
            .map(({ offset }) => offset),
          neighbours
            .filter(({ tile: neighbour }) => isSea(neighbour))
            .map(({ offset }) => offset),
          city.civilDisorderDeclared === true
            ? disorderColumns(city.growth?.size ?? 1)
            : 0,
          // Not while it's in disorder, which it's declared at the turn's start, though raising its luxuries could make
          //  it celebrate as things stand: its fires, not flags.
          city.celebrateLeader === true && city.civilDisorderDeclared !== true
            ? flagsFor(city.growth?.size ?? 1)
            : 0,
          city.player?.era ?? null,
          city.walled === true,
          landmarksOf((city.improvements ?? []).map(({ _ }) => _)),
          // A Harbour's docks (`docks.ts`): your own city's, as a rival's buildings aren't sent.
          hasImprovement(city, 'Harbour'),
          city.player?.eraShares ?? null,
          styleOf(city.player),
          // A game's plugin's buildings drawn as landmarks, as the page's `landmarkLooks` say.
          pluginLandmarksOf((city.improvements ?? []).map(({ _ }) => _))
        ),
        ...(city.player && hasColours(city.player)
          ? { colours: coloursOf(city.player) }
          : {}),
        ...piersBesideOf(neighbours),
      },
      suburbs: [],
      beside: [],
    };
  }

  const road = hasImprovement(tile, 'Road'),
    // As the 2D map joins them, every way round the tile (`routesOn`).
    routes = routesOn(tile, () =>
      neighbours.map(({ offset, tile }) => ({ way: offset, tile }))
    ),
    // A game's plugin's natural wonder there, which fills its square: as a Wonder does, but wherever the engine put it.
    natural = naturalWonderOf(tile),
    revealed = wonder === null ? [] : revealedOn(tile),
    // What stands on it that fills it, a Wonder or a natural wonder: no city's houses, no fields from its neighbours.
    fills = wonder !== null || natural !== null,
    overlay: SquareOverlay = {
      ...routes,
      irrigation: hasImprovement(tile, 'Farmland')
        ? 'farmland'
        : hasImprovement(tile, 'Irrigation')
        ? 'irrigation'
        : null,
      mine: hasImprovement(tile, 'Mine'),
      fortress: hasImprovement(tile, 'Fortress'),
      airbase: hasImprovement(tile, 'Airbase'),
      // A crater is cleared as pollution is, and looks as spoilt.
      pollution:
        hasImprovement(tile, 'Pollution') || hasImprovement(tile, 'Crater'),
      specials: specialsOn(tile).map((feature): [string, string] => [
        tile.terrain._,
        feature,
      ]),
      hut: tile.goodyHut !== null && tile.goodyHut !== undefined,
      terrain: tile.terrain?._ ?? 'Unknown',
      // Nothing grows where a natural wonder stands, nor a Wonder, but for woods, which stand round its glade.
      vegetation:
        (wonder === null || woodsOf(tile) !== null) &&
        natural === null &&
        growthOf(tile.terrain?._ ?? 'Unknown') !== null,
      woods: [],
      paths: [],
      city: null,
      suburbs: [],
      beside: [],
      ...(wonder === null ? {} : { wonder }),
      ...(revealed.length === 0 ? {} : { revealed }),
      ...(natural === null ? {} : { naturalWonder: natural }),
      ...(wall === null ? {} : { wall }),
      ...(aqueduct === null ? {} : { aqueduct }),
    },
    own = woodsOf(tile),
    // A game's plugin's improvements on it, built in the era of the city beside it, if one says.
    plugins = pluginImprovementsOf(tile),
    besideCity = neighbours.find(
      ({ tile: neighbour }) => typeof neighbour.city?.player?.era === 'string'
    )?.tile.city,
    terrain = tile.terrain?._ ?? 'Unknown';

  // The rubble of a city destroyed there, on land, where no Wonder's taken its place: its streets out to the roads
  //  coming in, as the city's were, and its houses in its builder's age and tradition.
  const ruined = tile.rubble ?? null;

  if (ruined !== null && wonder === null && !isSea(tile)) {
    overlay.rubble = {
      ...planFor(
        townSeedOf(tile, { id: '', name: '' }),
        RUBBLE_SIZE,
        neighbours
          .filter(
            ({ tile: neighbour }) =>
              hasImprovement(neighbour, 'Road') &&
              (road || hasImprovement(neighbour, 'Railroad'))
          )
          .map(({ offset }) => offset),
        [],
        0,
        0,
        ruined.player?.era ?? null,
        false,
        [],
        false,
        null,
        styleOf(ruined.player)
      ),
      broken: Math.min(1, Math.max(0, ruined.broken)),
    };
    overlay.vegetation = false;
    overlay.irrigation = null;
  }

  // Each city beside it that's spread this far, on land a city builds on, in an order of their own, whichever way
  //  round they are: none where a Wonder or a natural wonder stands, or rubble.
  if (
    !fills &&
    overlay.rubble === undefined &&
    !isSea(tile) &&
    terrain !== 'Unknown' &&
    !STEEP.includes(terrain) &&
    !takenBy(tile)
  ) {
    const plansOf = (
      cities: readonly OverlayNeighbour[],
      far: boolean
    ): SuburbPlan[] =>
      cities
        .flatMap(({ offset, tile: neighbour }): SuburbPlan[] => {
          const { city } = neighbour,
            size = city?.growth?.size ?? 1,
            steps = city
              ? far
                ? farSuburbStepsFor(size)
                : suburbStepsFor(size)
              : 0,
            // Built in the city's own era, as on its square.
            era = city?.player?.era,
            eraShares = city?.player?.eraShares,
            style = styleOf(city?.player);

          return city && steps > 0
            ? [
                {
                  seed: townSeedOf(neighbour, city),
                  steps,
                  city: offset,
                  ...(far ? { far: true as const } : {}),
                  ...(era ? { era } : {}),
                  ...(era && eraShares != null ? { eraShares } : {}),
                  ...(style ? { style } : {}),
                },
              ]
            : [];
        })
        .sort(
          (a, b) =>
            a.seed - b.seed || a.city[0] - b.city[0] || a.city[1] - b.city[1]
        );

    overlay.suburbs = plansOf(neighbours, false);

    // Where no city's beside it, the cities two out that have spread this far, along its road or railroad: their houses
    //  line it, as a town's do along the roads out of it.
    if (road && !neighbours.some(({ tile: { city } }) => Boolean(city))) {
      overlay.suburbs = plansOf(further, true);
    }
  }

  // The cities beside it with docks whose piers may reach it, which what stands here keeps clear of: at sea, or on the
  //  land beside a corner a city's quay's on, which its pier crosses on its way to the shore (#1469).
  {
    const harbours = neighbours.flatMap(({ offset, tile: neighbour, pier }) =>
      neighbour.city && hasImprovement(neighbour.city, 'Harbour') && pier
        ? [{ city: offset, quay: pier.quay, side: pier.side }]
        : []
    );

    if (harbours.length > 0) {
      overlay.harbours = harbours;
    }
  }

  // And where a Wonder or a natural wonder stands, or a wall's or an aqueduct's run crosses, which keep clear of the
  //  ways units walk into them.
  if (overlay.suburbs.length > 0 || fills || runs) {
    overlay.beside = neighbours
      .filter(({ tile: { city } }) => Boolean(city))
      .map(({ offset }) => offset);
  }

  if (fills || runs) {
    const atSea = isSea(tile),
      // Seen, and of the sea or not.
      ofSea = (sea: boolean) =>
        neighbours
          .filter(({ tile }) => isSeen(tile) && isSea(tile) === sea)
          .map(({ offset }) => offset);

    // Where a unit walks off it, or a ship sails: not a square not yet seen.
    overlay.walks = ofSea(atSea);

    if (atSea) {
      overlay.shore = ofSea(false);
    }
  }

  // The sea beside it, seen, which its fields can be fed from.
  if (overlay.irrigation !== null) {
    overlay.watered = neighbours
      .filter(({ tile }) => isSea(tile))
      .map(({ offset }) => offset);
  }

  // The sea beside it, where something floats on its water, which keeps off the sea's.
  if (growthOf(tile.terrain?._ ?? 'Unknown')?.floating !== undefined) {
    overlay.seaward = neighbours
      .filter(({ tile }) => isSea(tile))
      .map(({ offset }) => offset);
  }

  // Its fields reach to its neighbours' where both are irrigated, but not from a Wonder's square, or a natural
  //  wonder's, as its neighbours' don't reach to it.
  if (overlay.irrigation !== null && !fills) {
    overlay.fields = neighbours
      .filter(
        ({ tile: neighbour, wonder: there }) =>
          there !== true &&
          naturalWonderOf(neighbour) === null &&
          !neighbour.city &&
          !neighbour.rubble &&
          (hasImprovement(neighbour, 'Irrigation') ||
            hasImprovement(neighbour, 'Farmland'))
      )
      .map(({ offset }) => offset);
    overlay.alike = neighbours
      .filter(
        ({ tile: neighbour, wonder: there }) =>
          there !== true &&
          naturalWonderOf(neighbour) === null &&
          !neighbour.city &&
          !neighbour.rubble &&
          (hasImprovement(neighbour, 'Farmland')
            ? overlay.irrigation === 'farmland'
            : hasImprovement(neighbour, 'Irrigation') &&
              overlay.irrigation === 'irrigation') &&
          (neighbour.terrain?._ ?? null) === (tile.terrain?._ ?? null)
      )
      .map(({ offset }) => offset);
  }

  if (own !== null) {
    overlay.woods = neighbours
      .filter((neighbour) => woodsOf(neighbour.tile) === own)
      .map(({ offset }) => offset);
  }

  // And where a Wonder or a natural wonder stands, which keeps clear of them too.
  if (own !== null || overlay.suburbs.length > 0 || fills) {
    overlay.paths = neighbours
      .filter(
        (neighbour) =>
          Boolean(neighbour.tile.city) || hasImprovement(neighbour.tile, 'Road')
      )
      .map(({ offset }) => offset);
  }

  if (plugins.length > 0) {
    overlay.pluginImprovements = {
      looks: plugins,
      era: besideCity?.player?.era ?? IMPROVEMENT_ERA,
    };
  }

  const empty =
    overlay.pluginImprovements === undefined &&
    overlay.road === null &&
    overlay.irrigation === null &&
    !overlay.mine &&
    !overlay.fortress &&
    !overlay.airbase &&
    !overlay.pollution &&
    overlay.specials.length === 0 &&
    !overlay.hut &&
    !overlay.vegetation &&
    overlay.suburbs.length === 0 &&
    overlay.rubble === undefined &&
    wonder === null &&
    natural === null &&
    !runs &&
    !pond;

  if (pond) {
    overlay.pond = true;
  }

  return empty ? null : overlay;
};

export default overlayFor;
