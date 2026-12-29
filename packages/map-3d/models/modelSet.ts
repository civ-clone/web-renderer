// A set of models for the 3D map (docs/3d-renderer.md §10): its manifest, as a hosted set's repository writes it, read
//  and checked here, and which model draws each unit type. Pure: loading the models is `loadModels.ts`'s.

import { PLANT_KINDS } from '@civ-clone/ui-models-builtin/vegetation';
import { IMPROVEMENTS } from '@civ-clone/ui-models-builtin/improvements';
import { BUILT_IN_FEATURES } from '@civ-clone/ui-models-builtin/naturalWonders';
import { LANDMARKS } from '@civ-clone/ui-models-builtin/landmarks';

/**
 * A licence, or a credit's, by name and link; and, where it asks for one (CC BY, CC BY-SA), the credit shown wherever
 *  the set's used (docs/asset-library.md, "The manifest").
 */
export type ModelLicence = { name: string; url: string; attribution?: string };

/** Whose work a set is made from, as everyone using it must say. */
export type ModelCredit = {
  work: string;
  author: string;
  url: string;
  licence: ModelLicence;
};

/**
 * What a unit's figures do, as a clip plays (plan 2.2): stand, walk, fight, fall, and the Settlers' work and settling.
 *  `idle`, `move` and `work` loop; the rest play once, `die` holding its last frame.
 */
export type ClipRole = 'idle' | 'move' | 'fight' | 'die' | 'work' | 'settle';

export const CLIP_ROLES: readonly ClipRole[] = [
  'idle',
  'move',
  'fight',
  'die',
  'work',
  'settle',
];

/**
 * What a shot is (`shots.ts`), as it's drawn and as quick as it flies: a bottle thrown, alight; an arrow; a bullet, a
 *  streak from a muzzle's flash; a shell, a ball from a cannon's; a stone, a catapult's; or a bomb, falling from a
 *  bomber. A set says, as its model knows what it holds.
 */
export const SHOT_KINDS = [
  'bottle',
  'arrow',
  'bullet',
  'shell',
  'stone',
  'bomb',
] as const;

export type ShotKind = (typeof SHOT_KINDS)[number];

/**
 * A shot leaving a figure as a clip plays: when, in seconds into it, from which of its joints, and what it is (a
 *  bottle, where it doesn't say, as the Partisans' first was).
 */
export type ClipShot = { at: number; joint: string; kind?: ShotKind };

/**
 * A model's rigged copy (plan 2.2): its file, beside the manifest, whose bind pose is the model's own, and the name in
 *  it of the clip each role plays; the shots each role's clip lets fly, which the map draws; and when, in seconds into
 *  its clip, a role's blow lands where it lets nothing fly, hand to hand (`strikes`).
 */
export type RiggedModel = {
  file: string;
  clips: { [role in ClipRole]?: string };
  shots?: { [role in ClipRole]?: ClipShot[] };
  strikes?: { [role in ClipRole]?: number };
};

/**
 * A model in a set: its file, beside the manifest, how big it's drawn, where that isn't the set's scale, and its
 *  rigged copy, where it has one.
 */
export type ModelEntry = { file: string; scale?: number; rigged?: RiggedModel };

export type ModelManifest = {
  schema: 1;
  kind: 'models';
  id: string;
  name: string;
  licence: ModelLicence;
  credits: ModelCredit[];
  // The 3D map's squares to each of the models' units.
  scale: number;
  models: { [id: string]: ModelEntry };
  // Which model draws each unit type, by the engine's name for it; and each plant, where it draws any, by the 3D map's
  //  kind of plant (`conifer`), or that kind on a terrain of its own (`Jungle:broadleaf`), by the engine's name for it;
  //  and each special, where it draws any, by the engine's name for the feature (`Horse`), or for the feature on a
  //  terrain of its own (`Tundra:Game`), as the tilesets key them: by a model, or by models a herd's beasts take in
  //  turn; each Wonder, where it draws any, by the engine's name for it (`Pyramids`), by a model; and what lives on a
  //  pond (`terrain/rivers.ts`), where it draws any, by its kind (`POND_KINDS`), by a model; and each of a game's
  //  plugin's tile improvements, where it draws any, by the engine's name for it (`HolySite`), by a model, in place of
  //  the look the plugin gives it (`improvementLooks` on the page), which it still needs; and each of a game's plugin's
  //  natural wonders, where it draws any, by the engine's name for its feature (`MountFuji`), by a model, in place of
  //  the look the plugin gives it (`naturalWonderLooks` on the page), which it still needs; and each of a game's plugin's
  //  city buildings, where it draws any, by the engine's name for it (`BeaconTower`), by a model, in place of the
  //  landmark the plugin has it drawn as (`landmarkLooks` on the page), which it still needs.
  names: {
    unit: { [type: string]: string };
    plant?: { [plant: string]: string };
    special?: { [special: string]: string | string[] };
    wonder?: { [wonder: string]: string };
    pond?: { [kind: string]: string };
    improvement?: { [improvement: string]: string };
    naturalWonder?: { [naturalWonder: string]: string };
    building?: { [building: string]: string };
  };
};

/** What lives on a pond that a set may draw (`ModelManifest#names.pond`): a duck, on its water. */
export const POND_KINDS = ['duck'] as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

const isScale = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isLicence = (value: unknown): value is ModelLicence =>
  isObject(value) &&
  isText(value.name) &&
  isText(value.url) &&
  (value.attribution === undefined || isText(value.attribution));

// A model's file: a glTF binary (whole in itself, reading no other file) beside the manifest, not reaching out of where
//  the set is, nor to another site: nothing a URL reads as other than it says (an escaped dot, a query, a fragment, a
//  space or a control character).
const isFile = (value: unknown): value is string =>
  isText(value) &&
  value.endsWith('.glb') &&
  !value.startsWith('/') &&
  !/[\\%?#\u0000-\u0020]/.test(value) &&
  !/^[a-z][a-z0-9+.-]*:/i.test(value) &&
  value
    .split('/')
    .every((part) => part !== '' && part !== '.' && part !== '..');

// A plant as a set names it: a kind of plant the map grows (`conifer`), or that kind on a terrain of its own
//  (`Jungle:broadleaf`), its name letters only, as a rule set may name a terrain.
const isPlant = (value: string): boolean => {
  const match = /^(?:[A-Za-z]+:)?([A-Za-z]+)$/.exec(value);

  return (
    match !== null && (PLANT_KINDS as readonly string[]).includes(match[1]!)
  );
};

// A special as a set names it: a feature the engine names (`Horse`), or that feature on a terrain of its own
//  (`Tundra:Game`), letters only; not a river, which is drawn as a river.
const isSpecial = (value: string): boolean => {
  const match = /^(?:[A-Za-z]+:)?([A-Za-z]+)$/.exec(value);

  return match !== null && match[1] !== 'River';
};

const isRole = (value: string): value is ClipRole =>
  (CLIP_ROLES as readonly string[]).includes(value);

const isShot = (value: unknown): value is ClipShot =>
  isObject(value) &&
  typeof value.at === 'number' &&
  Number.isFinite(value.at) &&
  value.at >= 0 &&
  isText(value.joint) &&
  (value.kind === undefined ||
    (SHOT_KINDS as readonly unknown[]).includes(value.kind));

// A rigged copy as a manifest gives it, as far as the map can play it: its file, as a model's is; the clip it names for
//  each role the map plays (any for another role, which a later map may play, left out); their shots, each when, from
//  which joint and what it is, of the kinds the map draws, in a role it names a clip for; and their strikes, each when,
//  in a role it names a clip for. Nothing, for one with no clip the map can play, or anything else wrong with it: its
//  model's drawn as it stands, and the rest of the set as it is.
const riggedOf = (value: unknown): RiggedModel | undefined => {
  if (!isObject(value) || !isFile(value.file) || !isObject(value.clips)) {
    return undefined;
  }

  const clips: RiggedModel['clips'] = {};

  Object.entries(value.clips).forEach(([role, name]) => {
    if (isRole(role) && isText(name)) {
      clips[role] = name;
    }
  });

  if (
    Object.keys(clips).length === 0 ||
    Object.entries(value.clips).some(
      ([role, name]) => isRole(role) && !isText(name)
    )
  ) {
    return undefined;
  }

  const shots = byRole(
      value.shots,
      clips,
      (each): each is ClipShot[] => Array.isArray(each) && each.every(isShot)
    ),
    strikes = byRole(
      value.strikes,
      clips,
      (each): each is number =>
        typeof each === 'number' && Number.isFinite(each) && each > 0
    );

  if (shots === null || strikes === null) {
    return undefined;
  }

  return {
    file: value.file,
    clips,
    ...(shots === undefined ? {} : { shots }),
    ...(strikes === undefined ? {} : { strikes }),
  };
};

// What a rigged copy gives for each role (`value`), each as `valid` says, in a role it names a clip for (any for a
//  role the map doesn't play left out): none where it gives nothing; or `null`, where anything's wrong with it.
const byRole = <T>(
  value: unknown,
  clips: RiggedModel['clips'],
  valid: (each: unknown) => each is T
): { [role in ClipRole]?: T } | undefined | null => {
  if (value === undefined) {
    return undefined;
  }

  if (!isObject(value)) {
    return null;
  }

  const given: { [role in ClipRole]?: T } = {},
    played = Object.entries(value).filter(([role]) => isRole(role));

  if (
    !played.every(
      ([role, each]) => clips[role as ClipRole] !== undefined && valid(each)
    )
  ) {
    return null;
  }

  played.forEach(([role, each]) => (given[role as ClipRole] = each as T));

  return given;
};

/**
 * `json` as a set of models' manifest, or what's wrong with it: a set must say its licence and credit whose work it's
 *  made from, as it's shown to players, and each unit type it draws must be drawn by one of its models.
 */
export const readModelManifest = (json: unknown): ModelManifest | string => {
  if (!isObject(json)) {
    return 'not an object';
  }

  if (json.schema !== 1 || json.kind !== 'models') {
    return 'not a set of models (schema 1)';
  }

  if (!isText(json.id) || !isText(json.name)) {
    return 'no id or name';
  }

  if (!isLicence(json.licence)) {
    return 'no licence';
  }

  if (
    !Array.isArray(json.credits) ||
    json.credits.length === 0 ||
    !json.credits.every(
      (credit) =>
        isObject(credit) &&
        isText(credit.work) &&
        isText(credit.author) &&
        isText(credit.url) &&
        isLicence(credit.licence)
    )
  ) {
    return 'no credits';
  }

  if (!isScale(json.scale)) {
    return 'no scale';
  }

  const models = json.models;

  if (!isObject(models)) {
    return 'no models';
  }

  const bad = Object.entries(models).find(
    ([, entry]) =>
      !isObject(entry) ||
      !isFile(entry.file) ||
      (entry.scale !== undefined && !isScale(entry.scale))
  );

  if (bad !== undefined) {
    return `model ${bad[0]}: no glTF binary beside the manifest, or no scale`;
  }

  const names = json.names;

  if (!isObject(names) || !isObject(names.unit)) {
    return 'no unit names';
  }

  const unknown = Object.entries(names.unit).find(
    ([, id]) => !isText(id) || !Object.prototype.hasOwnProperty.call(models, id)
  );

  if (unknown !== undefined) {
    return `unit ${unknown[0]}: drawn by a model the set hasn't`;
  }

  if (names.plant !== undefined && !isObject(names.plant)) {
    return 'plant names not a list of plants';
  }

  const unplanted = Object.entries(names.plant ?? {}).find(
    ([plant, id]) =>
      !isPlant(plant) ||
      !isText(id) ||
      !Object.prototype.hasOwnProperty.call(models, id)
  );

  if (unplanted !== undefined) {
    return `plant ${unplanted[0]}: not a kind of plant, or drawn by a model the set hasn't`;
  }

  if (names.special !== undefined && !isObject(names.special)) {
    return 'special names not a list of specials';
  }

  const unspecial = Object.entries(names.special ?? {}).find(
    ([special, ids]) =>
      !isSpecial(special) ||
      !(Array.isArray(ids) ? ids : [ids]).every(
        (id) => isText(id) && Object.prototype.hasOwnProperty.call(models, id)
      ) ||
      (Array.isArray(ids) && ids.length === 0)
  );

  if (unspecial !== undefined) {
    return `special ${unspecial[0]}: not a feature, or drawn by a model the set hasn't`;
  }

  // A plant's model is drawn as tall as its plant, a special's as big as its room, so no model draws both.
  const planted = new Set(Object.values(names.plant ?? {})),
    both = Object.entries(names.special ?? {}).find(([, ids]) =>
      (Array.isArray(ids) ? ids : [ids]).some((id) => planted.has(id))
    );

  if (both !== undefined) {
    return `special ${both[0]}: drawn by a model that draws a plant`;
  }

  if (names.wonder !== undefined && !isObject(names.wonder)) {
    return 'wonder names not a list of Wonders';
  }

  // A Wonder by the engine's name for it, letters only; drawn by a model the set has, and laid as big as its site, so
  //  by none that draws a plant or a special; nor a unit, whose rigged copy would idle in its place as a beast's.
  const special = new Set(
      Object.values(names.special ?? {}).flatMap((ids) =>
        Array.isArray(ids) ? ids : [ids]
      )
    ),
    unwondered = Object.entries(names.wonder ?? {}).find(
      ([wonder, id]) =>
        !/^[A-Za-z]+$/.test(wonder) ||
        !isText(id) ||
        !Object.prototype.hasOwnProperty.call(models, id) ||
        planted.has(id) ||
        special.has(id) ||
        Object.values(names.unit as Record<string, unknown>).includes(id)
    );

  if (unwondered !== undefined) {
    return `wonder ${unwondered[0]}: not a Wonder, or drawn by a model the set hasn't, or that draws a unit, a plant or a special`;
  }

  if (names.pond !== undefined && !isObject(names.pond)) {
    return 'pond names not a list of what lives on a pond';
  }

  // What lives on a pond, of the kinds the map draws, by a model the set has, laid as long as the map's own, so by none
  //  that draws anything else.
  const wondered = new Set(Object.values(names.wonder ?? {})),
    unponded = Object.entries(names.pond ?? {}).find(
      ([kind, id]) =>
        !(POND_KINDS as readonly string[]).includes(kind) ||
        !isText(id) ||
        !Object.prototype.hasOwnProperty.call(models, id) ||
        planted.has(id) ||
        special.has(id) ||
        wondered.has(id) ||
        Object.values(names.unit as Record<string, unknown>).includes(id)
    );

  if (unponded !== undefined) {
    return `pond ${unponded[0]}: not a kind of pond life, or drawn by a model the set hasn't, or that draws anything else`;
  }

  if (names.improvement !== undefined && !isObject(names.improvement)) {
    return 'improvement names not a list of tile improvements';
  }

  // A game's plugin's tile improvement by the engine's name for it, letters only, and none the map draws by code of its
  //  own (`IMPROVEMENTS`: a road, a mine and the rest), nor one every object has; drawn by a model the set has, laid as
  //  big as its spot, as a Wonder's is by its site, so by none that draws anything else.
  const ponded = new Set(Object.values(names.pond ?? {})),
    unimproved = Object.entries(names.improvement ?? {}).find(
      ([improvement, id]) =>
        !/^[A-Za-z]+$/.test(improvement) ||
        improvement in Object.prototype ||
        (IMPROVEMENTS as readonly string[]).includes(improvement) ||
        !isText(id) ||
        !Object.prototype.hasOwnProperty.call(models, id) ||
        planted.has(id) ||
        special.has(id) ||
        wondered.has(id) ||
        ponded.has(id) ||
        Object.values(names.unit as Record<string, unknown>).includes(id)
    );

  if (unimproved !== undefined) {
    return `improvement ${unimproved[0]}: not a plugin's tile improvement, or drawn by a model the set hasn't, or that draws anything else`;
  }

  if (names.naturalWonder !== undefined && !isObject(names.naturalWonder)) {
    return 'natural wonder names not a list of natural wonders';
  }

  // A game's plugin's natural wonder by the engine's name for its feature, letters only, and none the map draws already
  //  (`BUILT_IN_FEATURES`: a special or a river), nor one every object has; drawn by a model the set has, laid as big
  //  as its site, as a Wonder's is, so by none that draws anything else.
  const improved = new Set(Object.values(names.improvement ?? {})),
    unnatural = Object.entries(names.naturalWonder ?? {}).find(
      ([naturalWonder, id]) =>
        !/^[A-Za-z]+$/.test(naturalWonder) ||
        naturalWonder in Object.prototype ||
        BUILT_IN_FEATURES.includes(naturalWonder) ||
        !isText(id) ||
        !Object.prototype.hasOwnProperty.call(models, id) ||
        planted.has(id) ||
        special.has(id) ||
        wondered.has(id) ||
        ponded.has(id) ||
        improved.has(id) ||
        Object.values(names.unit as Record<string, unknown>).includes(id)
    );

  if (unnatural !== undefined) {
    return `natural wonder ${unnatural[0]}: not a plugin's natural wonder, or drawn by a model the set hasn't, or that draws anything else`;
  }

  if (names.building !== undefined && !isObject(names.building)) {
    return 'building names not a list of city buildings';
  }

  // A game's plugin's city building by the engine's name for it, letters only, and none the map draws as a landmark by
  //  code of its own (`LANDMARKS`: a temple, a palace and the rest), which no plugin can give a look, nor one every
  //  object has; drawn by a model the set has, laid as big as its site, as a Wonder's is, so by none that draws
  //  anything else.
  const natural = new Set(Object.values(names.naturalWonder ?? {})),
    unbuilt = Object.entries(names.building ?? {}).find(
      ([building, id]) =>
        !/^[A-Za-z]+$/.test(building) ||
        building in Object.prototype ||
        (LANDMARKS as readonly string[]).includes(building) ||
        !isText(id) ||
        !Object.prototype.hasOwnProperty.call(models, id) ||
        planted.has(id) ||
        special.has(id) ||
        wondered.has(id) ||
        ponded.has(id) ||
        improved.has(id) ||
        natural.has(id) ||
        Object.values(names.unit as Record<string, unknown>).includes(id)
    );

  if (unbuilt !== undefined) {
    return `building ${unbuilt[0]}: not a plugin's city building, or drawn by a model the set hasn't, or that draws anything else`;
  }

  // Each model with its rigged copy as far as the map can play it, or none.
  return {
    ...json,
    models: Object.fromEntries(
      Object.entries(models).map(([id, entry]) => {
        const { rigged, ...model } = entry as Record<string, unknown>,
          playable = riggedOf(rigged);

        return [
          id,
          playable === undefined ? model : { ...model, rigged: playable },
        ];
      })
    ),
  } as unknown as ModelManifest;
};

/** The unit types each of `manifest`'s models draws, by the model. */
export const unitTypesOf = (manifest: ModelManifest): Map<string, string[]> => {
  const types = new Map<string, string[]>();

  Object.entries(manifest.names.unit).forEach(([type, id]) =>
    types.set(id, [...(types.get(id) ?? []), type])
  );

  return types;
};

/** The plants each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const plantsOf = (manifest: ModelManifest): Map<string, string[]> => {
  const plants = new Map<string, string[]>();

  Object.entries(manifest.names.plant ?? {}).forEach(([plant, id]) =>
    plants.set(id, [...(plants.get(id) ?? []), plant])
  );

  return plants;
};

/**
 * The specials each of `manifest`'s models draws, by the model: none, for a set that names none. A model a herd's
 *  beasts take in turn draws the special as one of them.
 */
export const specialsOf = (manifest: ModelManifest): Map<string, string[]> => {
  const specials = new Map<string, string[]>();

  Object.entries(manifest.names.special ?? {}).forEach(([special, ids]) =>
    [...new Set(Array.isArray(ids) ? ids : [ids])].forEach((id) =>
      specials.set(id, [...(specials.get(id) ?? []), special])
    )
  );

  return specials;
};

/** What lives on a pond each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const pondsOf = (manifest: ModelManifest): Map<string, string[]> => {
  const ponds = new Map<string, string[]>();

  Object.entries(manifest.names.pond ?? {}).forEach(([kind, id]) =>
    ponds.set(id, [...(ponds.get(id) ?? []), kind])
  );

  return ponds;
};

/** The plugins' tile improvements each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const improvementsOf = (
  manifest: ModelManifest
): Map<string, string[]> => {
  const improvements = new Map<string, string[]>();

  Object.entries(manifest.names.improvement ?? {}).forEach(
    ([improvement, id]) =>
      improvements.set(id, [...(improvements.get(id) ?? []), improvement])
  );

  return improvements;
};

/** The plugins' natural wonders each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const naturalWondersOf = (
  manifest: ModelManifest
): Map<string, string[]> => {
  const naturalWonders = new Map<string, string[]>();

  Object.entries(manifest.names.naturalWonder ?? {}).forEach(
    ([naturalWonder, id]) =>
      naturalWonders.set(id, [...(naturalWonders.get(id) ?? []), naturalWonder])
  );

  return naturalWonders;
};

/** The plugins' city buildings each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const buildingsOf = (manifest: ModelManifest): Map<string, string[]> => {
  const buildings = new Map<string, string[]>();

  Object.entries(manifest.names.building ?? {}).forEach(([building, id]) =>
    buildings.set(id, [...(buildings.get(id) ?? []), building])
  );

  return buildings;
};

/**
 * What two of `sets` both draw, of one kind of thing a set names its models by (`unit`, `building`), each once: the
 *  sets that ship with civ.one draw none, as the map draws each with the earliest set's, and the later's would never
 *  be seen.
 */
export const drawnByTwo = (
  sets: readonly { names: { [kind: string]: unknown } }[],
  kind: keyof ModelManifest['names']
): string[] => {
  const drawn = sets.map(({ names }) => {
    const named = names[kind];

    return isObject(named) ? Object.keys(named) : [];
  });

  return [
    ...new Set(
      drawn.flatMap((each, index) =>
        each.filter((name) =>
          drawn.slice(index + 1).some((later) => later.includes(name))
        )
      )
    ),
  ];
};

/** The Wonders each of `manifest`'s models draws, by the model: none, for a set that names none. */
export const wondersOf = (manifest: ModelManifest): Map<string, string[]> => {
  const wonders = new Map<string, string[]>();

  Object.entries(manifest.names.wonder ?? {}).forEach(([wonder, id]) =>
    wonders.set(id, [...(wonders.get(id) ?? []), wonder])
  );

  return wonders;
};

/** The models that draw `special` in `manifest`, in the order a herd's beasts take them: none, where none does. */
export const specialModelsOf = (
  manifest: ModelManifest,
  special: string
): string[] => {
  const ids = Object.prototype.hasOwnProperty.call(
    manifest.names.special ?? {},
    special
  )
    ? manifest.names.special![special]!
    : [];

  return Array.isArray(ids) ? [...ids] : [ids];
};

/**
 * Which of `drawn` (by name, each with the rank of the set that draws it: plants as `conifer` or `Jungle:broadleaf`,
 *  specials as `Horse` or `Tundra:Game`) are drawn by their set's models: every plain one, and one on a terrain of its
 *  own only where no earlier set (a lower rank) draws the plain one, so the earliest set that draws a thing draws it
 *  everywhere, as with units.
 */
export const drawnFirst = (
  drawn: ReadonlyMap<string, { rank: number }>
): string[] =>
  [...drawn].flatMap(([name, { rank }]) => {
    const plain = name.split(':').at(-1)!,
      first = drawn.get(plain);

    return name === plain || first === undefined || first.rank >= rank
      ? [name]
      : [];
  });

/** How big `id` is drawn: the 3D map's squares to each of its units. */
export const scaleOf = (manifest: ModelManifest, id: string): number =>
  manifest.models[id]?.scale ?? manifest.scale;
