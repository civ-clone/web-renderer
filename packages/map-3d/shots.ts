// Shots on the 3D map (plan 2.2): what a unit drawn with a rigged copy throws or fires as it fights, as its clip has
//  it (`ClipShot`). Each figure's shot leaves the node its clip names, at the time it names, the figure's own delay
//  after (`FIGURE_STAGGER`), and lands on the loser's square as long after as its kind flies (`SHOT_LOOKS`), in an arc
//  or straight, a little apart from the others. A unit drawn with no clip to play fires as its look has it, where it
//  does: guns, a catapult, bows, muskets and rifles, or an aircraft's guns (plan 2.4, `Fires`). Pure: the view says
//  where each leaves from and lands, and when, and asks where it is, and which way it's going, when it draws.

import { ClipShot, ShotKind } from './models/modelSet';
import type { UnitFire } from '@civ-clone/ui-models-builtin/units';
import { formation } from './markers/figures';
import { FLY_OVER } from './flyOver';

/**
 * A figure's shot in a clip: the figure, which of the clip's shots, the node it leaves, when, in seconds in, the time
 *  the clip gives it (the first figure's), and what it is.
 */
export type ShotTime = {
  figure: number;
  shot: number;
  joint: string;
  leaves: number;
  at: number;
  kind: ShotKind;
};

/** How high a thrown bottle's arc rises at its middle, for each square it goes. */
export const SHOT_ARC = 0.25;

/**
 * How each kind of shot goes: how long it flies, in ms; how high its arc rises at its middle, for each square it goes;
 *  how big the puff where it lands is, a bottle's 1; and how big the smoke where it leaves is, with a flash, a
 *  muzzle's, or 0 for none. A shell's burst flashes too.
 */
export type ShotLook = {
  flight: number;
  arc: number;
  hit: number;
  muzzle: number;
  burst: boolean;
};

export const SHOT_LOOKS: Readonly<Record<ShotKind, ShotLook>> = {
  bottle: { flight: 350, arc: SHOT_ARC, hit: 1, muzzle: 0, burst: false },
  arrow: { flight: 450, arc: 0.2, hit: 0.3, muzzle: 0, burst: false },
  bullet: { flight: 80, arc: 0, hit: 0.35, muzzle: 0.35, burst: false },
  shell: { flight: 700, arc: 0.35, hit: 1.6, muzzle: 0.8, burst: true },
  stone: { flight: 650, arc: 0.5, hit: 1.1, muzzle: 0, burst: false },
  // Let go as a bomber comes in, falling on what it attacks: no smoke where it leaves, a shell's burst where it lands.
  bomb: { flight: 300, arc: 0, hit: 1.4, muzzle: 0, burst: true },
};

/** What `shot` is: a bottle, where it doesn't say, as the Partisans' first was. */
export const kindOf = (shot: Pick<ClipShot, 'kind'>): ShotKind =>
  shot.kind ?? 'bottle';

/** How far apart the shots of a squad's figures land, across the way they go, in squares. */
export const SHOT_SPREAD = 0.06;

/** How high over the ground a shot lands, and leaves where its figure isn't drawn with a rigged copy. */
export const SHOT_TARGET = 0.05;

/** How long the puff where a shot lands lasts, in ms. */
export const HIT_PUFF = 500;

/**
 * How long the smoke where a shot leaves a muzzle lasts, in ms: no longer than the puff where it lands, so that's
 *  always over last.
 */
export const MUZZLE_PUFF = 400;

/** How long after it leaves the last of a shot's own is over, in ms: the puff where it lands. */
export const shotOver = (kind: ShotKind): number =>
  SHOT_LOOKS[kind].flight + HIT_PUFF;

/**
 * How each kind a unit fires with no clip of its own lets fly (`unitFire`), in seconds: how long after its battle
 *  starts the first leaves, as long as it takes to lay a gun, wind a catapult or draw a bow; how far apart the rest
 *  leave, a warship's turrets one after another, a squad's arrows or bullets a volley; and how far apart each's
 *  burst leaves (`UnitFire#burst`), an aircraft's.
 */
export const FIRE_PACE: Readonly<
  Record<UnitFire['kind'], { laid: number; stagger: number; gap: number }>
> = {
  shell: { laid: 0.1, stagger: 0.15, gap: 0 },
  stone: { laid: 0.2, stagger: 0.15, gap: 0 },
  arrow: { laid: 0.25, stagger: 0.06, gap: 0 },
  // A squad's muskets or rifles, a volley a little ragged, the last leaving before the first lands, the blow then; or
  //  an aircraft's burst, the first landing as it reaches the edge, the blow then, all fired by then.
  bullet: { laid: 0.1, stagger: 0.03, gap: 0.035 },
  // A bomber's stick, let go as it comes in, the first landing as it passes over (`FLY_OVER.over`), the blow then, the
  //  rest a little after one another, all let go by then.
  bomb: {
    laid: (FLY_OVER.over - SHOT_LOOKS.bomb.flight) / 1000,
    stagger: 0,
    gap: 0.08,
  },
};

/**
 * What a unit fires as it attacks where it's drawn with no clip of its own to play (`unitFire`): a shell from each of
 *  its guns, a catapult's stone, or an arrow or a bullet from each of its soldiers, each a little after the one before,
 *  as a squad's figures fire, so each lands a little apart; each from where what's drawn says (`Stage#muzzleAt`), as
 *  there's no node to leave.
 */
export type Fires = {
  shots: readonly ClipShot[];
  // How many fire, and how far apart: as a squad's figures and their stagger (`shotTimes`).
  figures: number;
  stagger: number;
  // Whether it closes in as it fires, as an aircraft does, rather than standing; or flies over and home, as a bomber
  //  does (`flyOver.ts`).
  closes: boolean;
  overflies: boolean;
};

/** What `fire` lets fly (`Fires`), paced as its kind is (`FIRE_PACE`), a burst each where it says: none for none. */
export const firesShots = (fire: UnitFire | null): Fires | null => {
  if (fire === null || fire.count <= 0) {
    return null;
  }

  const { laid, stagger, gap } = FIRE_PACE[fire.kind];

  return {
    shots: Array.from({ length: fire.burst ?? 1 }, (_, shot) => ({
      at: laid + shot * gap,
      joint: '',
      kind: fire.kind,
    })),
    figures: fire.count,
    stagger,
    closes: fire.closes,
    overflies: fire.overflies === true,
  };
};

/**
 * When each of `figures` figures' shots leaves in a clip whose shots are `shots`, each figure `stagger` seconds after
 *  the one before (`FIGURE_STAGGER`), in the order they leave.
 */
export const shotTimes = (
  shots: readonly ClipShot[],
  figures: number,
  stagger: number
): ShotTime[] =>
  shots
    .flatMap(({ at, joint, kind }, shot) =>
      Array.from({ length: Math.max(1, figures) }, (_, figure) => ({
        figure,
        shot,
        joint,
        leaves: at + figure * stagger,
        at,
        kind: kindOf({ kind }),
      }))
    )
    .sort((a, b) => a.leaves - b.leaves);

/**
 * Of a clip's shots' times (`shotTimes`), those its figures fire: all of them, but where they fall at the blow, `falls`
 *  seconds into the clip, as an attacker that's lost does. Then only those each figure fires before it falls, each
 *  falling as far behind the one before as it fires (`FIGURE_STAGGER`): those its clip has before the blow, by the
 *  time the clip gives each.
 */
export const shotsFired = (
  times: readonly ShotTime[],
  falls: number | null
): ShotTime[] =>
  falls === null ? [...times] : times.filter(({ at }) => at < falls);

/**
 * Which way across its squad figure `figure` of `figures` stands, from 0 at its left to `figures` less one at its
 *  right, where the squad stands as `formation` has it, so each one's shot lands on its own side and none cross; or,
 *  for more than a squad stands, its place among them. A warship's guns, in a line along its hull, are ordered so too,
 *  which changes only which lands where.
 */
export const acrossSquad = (figure: number, figures: number): number => {
  const places = formation(figures);

  return figures < 2 || places.length !== figures
    ? figure
    : places
        .map(([x], index) => [x, index] as const)
        .sort(([a, i], [b, j]) => b - a || i - j)
        .findIndex(([, index]) => index === figure);
};

/** How far apart a bomber's stick of bombs lands, along the way it's flying, in squares. */
export const STICK_SPACING = 0.08;

/**
 * Where bomb `shot` of a stick of `shots` lands, let go at `from` towards `landing`: along the way it's going, on the
 *  ground, each `STICK_SPACING` past the one before, the stick's middle on `landing`. Straight down, they land as one.
 */
export const stickAt = (
  from: readonly [number, number, number],
  landing: readonly [number, number, number],
  shot: number,
  shots: number
): [number, number, number] => {
  const du = landing[0] - from[0],
    dv = landing[2] - from[2],
    length = Math.hypot(du, dv),
    past = (shot - (shots - 1) / 2) * STICK_SPACING;

  return length < 1e-9
    ? [landing[0], landing[1], landing[2]]
    : [
        landing[0] + (du / length) * past,
        landing[1],
        landing[2] + (dv / length) * past,
      ];
};

/**
 * Where the shot of figure `figure` of `figures` lands, going from `from` to `target`: a little to one side of it or
 *  the other, across the way it goes, as the figure stands across its squad (`acrossSquad`), so a squad's don't land
 *  as one, nor cross.
 */
export const landsAt = (
  from: readonly [number, number, number],
  target: readonly [number, number, number],
  figure: number,
  figures: number
): [number, number, number] => {
  const du = target[0] - from[0],
    dv = target[2] - from[2],
    length = Math.hypot(du, dv),
    aside =
      (acrossSquad(figure, figures) - (Math.max(1, figures) - 1) / 2) *
      SHOT_SPREAD;

  if (length === 0) {
    return [target[0], target[1], target[2]];
  }

  return [
    target[0] - (dv / length) * aside,
    target[1],
    target[2] + (du / length) * aside,
  ];
};

/**
 * Where a shot from `from` to `to` is `through` its flight, from 0 (leaving) to 1 (landed): along the line between them,
 *  rising over it in an arc `arc` high at its middle for each square it goes (`SHOT_ARC`, a thrown bottle's), or
 *  straight, for none.
 */
export const shotAt = (
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  through: number,
  arc = SHOT_ARC
): [number, number, number] => {
  const t = Math.min(1, Math.max(0, through)),
    rise = arc * Math.hypot(to[0] - from[0], to[2] - from[2]) * 4 * t * (1 - t);

  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t + rise,
    from[2] + (to[2] - from[2]) * t,
  ];
};

/**
 * Which way a shot from `from` to `to` is going `through` its flight, in an arc `arc` high (`shotAt`): a direction one
 *  long, as an arrow or a bullet's streak points.
 */
export const shotHeading = (
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  through: number,
  arc = SHOT_ARC
): [number, number, number] => {
  const t = Math.min(1, Math.max(0, through)),
    du = to[0] - from[0],
    dv = to[2] - from[2],
    // The rise's rate of change, through the flight: steepest at either end, level at the middle.
    dy = to[1] - from[1] + arc * Math.hypot(du, dv) * 4 * (1 - 2 * t),
    length = Math.hypot(du, dy, dv);

  return length === 0 ? [0, -1, 0] : [du / length, dy / length, dv / length];
};
