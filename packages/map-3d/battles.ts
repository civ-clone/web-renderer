// How battles play out on the 3D map (docs/3d-renderer.md §6.4, §8.2). Pure, and by the clock, as walks are
//  (`walks.ts`): the view asks where each fighter is at the time it draws, and the tests say what time it is.
//
// - The attacker sets off from where it stands towards the square it attacks, gathering pace, to the edge between the
//   two: that's the blow.
// - Won, it goes back to where it stood, and the loser fades away where it stood.
// - Lost, it fades away at the edge.
// - A battle waits for those whose attacker is one of its units, as one figure can't lunge twice at once: a unit
//   attacking again, or attacked as it lunges. Others are fought at once, several at a square together, as a rival's
//   attacks on a city come, though never before one that came before it there: blows at a square fall in the order the
//   battles came. One can wait for its attacker to get there, walking. Those ended at once, those waiting for them go on
//   as soon as they can.
// - An attacker's drawn once, in the first battle it's in: one attacking again stands in the next battle only once the
//   last's over.
// - Where its fighters are drawn with their models' rigged copies (plan 2.2), it's paced for their clips (`clipPace`):
//   the attacker plays `fight` from the start, the blow falling as its first shot lands, standing where it is to shoot,
//   or, hand to hand, as its clip says its blow lands (`ClipFacts#strike`), lunging;
//   the loser plays `die` from the blow, solid till it's fallen, then fades.
// - An attacker with no clip to play that fires as it's drawn, as a cannon, a warship, a catapult, archers or soldiers
//   with muskets or rifles do (plan 2.4), fires from where it stands, as one that shoots in its clip does, the blow
//   falling as its first shot lands; an aircraft fires a burst as it closes in, but for a bomber, which flies over the
//   square it attacks, dropping its bombs, and home again (`flyOver.ts`), its battle paced for its flight
//   (`BattlePace#flight`).
//
// Where a fighter is is on the ground (`u`, `v`), with a `lift`, as a walker's is.

import type { ClipBefore, RigFacts } from './markers/clips';
import { ClipRole } from './models/modelSet';
import { Fires, SHOT_LOOKS, kindOf, shotOver } from './shots';
import { FLY_OVER_LENGTH, FlyingOver, flyingOverAt } from './flyOver';
import { WalkPoint, WalkSquare } from './walks';

/** How fast a battle goes, in ms. */
export type BattlePace = {
  // From standing to the blow.
  reach: number;
  // From the blow back to where it stood, won.
  back: number;
  // From the blow to gone, for the loser.
  fade: number;
  // How far towards the edge the attacker goes, from 0, standing where it is, to 1, the whole way: 1 where it's not
  //  said.
  lunge?: number;
  // From the blow to when the loser starts to fade, solid as it falls: none where it's not said.
  falls?: number;
  // The clips its fighters play (plan 2.2): none where it's not said.
  clips?: BattleClips;
  // Where the attacker flies over what it attacks and home again, as a bomber does (`flyOver.ts`): how long from the
  //  start till it's home, its blow as it passes over; none where it's not said.
  flight?: number;
};

/** The clips a battle's fighters play, and how quick. */
export type BattleClips = {
  // How many seconds of a clip are played in a second: 2 for a battle twice as quick.
  rate: number;
  // Whether the attacker plays `fight`, from the start.
  fight: boolean;
  // Whether the loser plays `die`, from the blow.
  die: boolean;
  // Whether the attacker's shots fly, by the battle's clock: its `fight`'s, or what it fires with no clip (`Fires`).
  shots?: boolean;
};

/** How battles go: the blow a fifth of a second in, over a little under a second after it. */
export const BATTLE_PACE: BattlePace = { reach: 200, back: 300, fade: 600 };

/** How long a thrown bottle takes from leaving the attacker's figure to landing, in ms (each kind's: `SHOT_LOOKS`). */
export const SHOT_FLIGHT = SHOT_LOOKS.bottle.flight;

/** A pace twice as quick, as the player can choose (`walks` in `MapView3DDeps`): its clips played twice as quick. */
export const quickerBattle = (pace: BattlePace): BattlePace => ({
  ...pace,
  reach: pace.reach / 2,
  back: pace.back / 2,
  fade: pace.fade / 2,
  ...(pace.falls === undefined ? {} : { falls: pace.falls / 2 }),
  ...(pace.flight === undefined ? {} : { flight: pace.flight / 2 }),
  ...(pace.clips === undefined
    ? {}
    : { clips: { ...pace.clips, rate: pace.clips.rate * 2 } }),
});

/**
 * `pace`, for a battle whose attacker's drawn with a rigged copy as `attacker` says (`RigFacts`), and its loser as
 *  `loser` says, or as it is where neither has a clip to play:
 * - the attacker plays `fight` from the start; where it shoots, it stands, the blow falling as its first figure's first
 *   shot to land lands, as long after it leaves as its kind flies (`SHOT_LOOKS`); where it doesn't, it lunges, and the
 *   blow falls as its clip says it lands (`ClipFacts#strike`), or else as it would; it's drawn till its last figure's
 *   clip is over, and the last of its shots' own is (`shotOver`): the puff where each landed, the smoke where each left
 *   over before it;
 * - with no `fight` to play, an attacker that `fires` as it's drawn does as one that shoots in its clip does: it
 *   stands, the blow falling as its first shot lands, and it's drawn till the last of its shots' own is over; or, one
 *   that closes in as it fires, as an aircraft does, lunges as it would, the blow as its first shot lands;
 * - the loser plays `die` from the blow, solid till its last figure's fallen, then fades.
 */
export const clipPace = (
  pace: BattlePace,
  attacker: RigFacts | null,
  loser: RigFacts | null,
  fired: Fires | null = null
): BattlePace => {
  const fight = attacker?.clips.fight,
    die = loser?.clips.die,
    // What it fires as it's drawn, with no clip to play.
    fires = fight === undefined ? fired : null;

  if (fight === undefined && die === undefined && fires === null) {
    return pace;
  }

  // A squad's figures play a clip that's played once each a little after the one before (`FIGURE_STAGGER`), and what a
  //  unit fires with no clip leaves a little after one another (`FIRE_PACE`).
  const tail = (
      facts: Pick<RigFacts, 'figures' | 'stagger'> | null | undefined
    ): number => Math.max(0, (facts?.figures ?? 1) - 1) * (facts?.stagger ?? 0),
    shooter = fight === undefined ? fires : attacker,
    shots = fight?.shots ?? fires?.shots ?? [],
    // The first shot to land, of the first figure, as long after it leaves as its kind flies; and the last of the
    //  last figure's own over, its puff where it lands.
    first =
      shots.length === 0
        ? undefined
        : Math.min(
            ...shots.map(
              (shot) => shot.at * 1000 + SHOT_LOOKS[kindOf(shot)].flight
            )
          ),
    last =
      shots.length === 0
        ? 0
        : Math.max(
            ...shots.map(
              (shot) =>
                (shot.at + tail(shooter)) * 1000 + shotOver(kindOf(shot))
            )
          ),
    reach =
      first ?? (fight?.strike === undefined ? pace.reach : fight.strike * 1000);

  return {
    ...pace,
    reach,
    back:
      fight === undefined && fires === null
        ? pace.back
        : Math.max(
            pace.back,
            fight === undefined
              ? 0
              : (fight.duration + tail(attacker)) * 1000 - reach,
            last - reach
          ),
    // Shooting, it stands, but where it closes in as it fires, as an aircraft does; flying over, it's where its flight
    //  has it, not lunging, home once its flight's over.
    ...(first === undefined || fires?.closes === true ? {} : { lunge: 0 }),
    ...(fires?.overflies === true ? { flight: FLY_OVER_LENGTH } : {}),
    ...(die === undefined
      ? {}
      : { falls: (die.duration + tail(loser)) * 1000 }),
    clips: {
      rate: 1,
      fight: fight !== undefined,
      die: die !== undefined,
      ...(shots.length === 0 ? {} : { shots: true }),
    },
  };
};

// How long a battle at `pace` goes on after its blow: the attacker back where it stood, won, and the loser gone; and,
//  where the attacker plays `fight` or fires as it's drawn, its shots landed and burst, won or lost (`clipPace`); and,
//  won flying over, home again (`BattlePace#flight`).
const afterBlow = (pace: BattlePace, won: boolean): number =>
  Math.max(
    won || pace.clips?.fight === true || pace.clips?.shots === true
      ? Math.max(pace.back, (pace.falls ?? 0) + pace.fade)
      : (pace.falls ?? 0) + pace.fade,
    won && pace.flight !== undefined ? pace.flight - pace.reach : 0
  );

/** How long a battle at `pace` takes, from the start to over, won or lost. */
export const battleLength = (pace: BattlePace, won = true): number =>
  pace.reach + afterBlow(pace, won);

/** How far towards the square it attacks the attacker goes: to the edge between them, from its middle. */
export const REACH = 0.45;

/** A battle, as the view tells it. */
export type BattleOf = {
  attacker: string;
  defender: string;
  // The squares each fought from.
  attackerSquare: WalkSquare;
  defenderSquare: WalkSquare;
  // Whether the attacker won.
  won: boolean;
  // Where the attacker stands, and the point at the edge it reaches.
  from: WalkPoint;
  edge: readonly [number, number];
  // Where the defender stands.
  fallsAt: WalkPoint;
  // The way the attacker faces, and the defender, as `Walker`'s `facing`.
  facing: number;
  defenderFacing: number;
  // Which of them are drawn in the air, as aircraft are: none where it's not said.
  flies?: { attacker: boolean; defender: boolean };
  // Whether the attacker's spent as it strikes, as a missile is, gone with its blow though it won: fading at the edge,
  //  as one that lost does, rather than going back.
  spent?: boolean;
  // Where it flies over, flying over what it attacks (`BattlePace#flight`): the square attacked, on the ground, the
  //  short way round the world from where it stands.
  over?: readonly [number, number];
};

/** A battle under way, or waiting for another to be over. */
export type Battle = BattleOf & {
  id: string;
  start: number;
  // Fought no sooner than this, as when its attacker's walking there.
  notBefore: number;
  pace: BattlePace;
};

/**
 * Something drawn for a battle: the attacker (`unit` is its id), or the loser where it fell (`fallen`), with how solid
 *  it's drawn, from 1 down to gone at 0.
 */
export type Fighter = {
  id: string;
  battle: string;
  // The attacker, or the defender fallen.
  unit: string;
  fallen: boolean;
  at: [number, number];
  lift: number;
  facing: number;
  opacity: number;
  // Whether it's drawn in the air, as an aircraft is; and, the attacker, whether it's spent as it strikes, as a missile
  //  is (`BattleOf`).
  flies: boolean;
  spent: boolean;
  // The attacker flying over what it attacks: where its flight has it, from its stand, which stays at `at`.
  overhead?: FlyingOver;
  // The clip its figures play, and how far in, in seconds, where its battle's paced for clips (`clipPace`); and what
  //  each plays till its own time in that comes (`poseFigures`): an attacker that's lost fights on till it falls.
  clip?: { role: ClipRole; seconds: number; before?: ClipBefore };
  // The attacker, paced for its `fight` clip or what it fires: how far into that it is, in seconds, by the battle's
  //  clock, though it's falling, lost, so its figures' shots still leave as that clip has them, each as it comes to it.
  fought?: number;
};

/** When the blow falls in `battle`. */
export const blowAt = (battle: Battle): number =>
  battle.start + battle.pace.reach;

/** When `battle` is over: the attacker back where it stood, and the loser gone. */
export const battleEnds = (battle: Battle): number =>
  blowAt(battle) + afterBlow(battle.pace, battle.won);

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

// Gathering pace, and easing in and out.
const easeIn = (t: number): number => t * t;
const easeInOut = (t: number): number => t * t * (3 - 2 * t);

/**
 * How far to the edge the attacker is at `now`, from 0 (where it stands) to 1 (the blow), as far as it lunges
 *  (`lunge`), and how solid it and the loser are drawn: the loser solid as it falls (`falls`), then fading; and an
 *  attacker that lost fading at the edge as the loser does, or, won but spent as it struck (`spent`), at once.
 */
export const battleAt = (
  battle: Battle,
  now: number
): { reach: number; attacker: number; fallen: number } => {
  const { reach, back, fade, lunge = 1, falls = 0 } = battle.pace,
    since = now - blowAt(battle),
    fading =
      since < falls ? 1 : 1 - clamp(fade <= 0 ? 1 : (since - falls) / fade);

  if (since < 0) {
    return {
      reach:
        easeIn(clamp(reach <= 0 ? 1 : (now - battle.start) / reach)) * lunge,
      attacker: 1,
      fallen: 1,
    };
  }

  if (!battle.won) {
    return { reach: lunge, attacker: fading, fallen: 0 };
  }

  // Won, but spent as it strikes: it fades at the edge from the blow, as the loser falls, then fades.
  if (battle.spent) {
    return {
      reach: lunge,
      attacker: 1 - clamp(fade <= 0 ? 1 : since / fade),
      fallen: fading,
    };
  }

  return {
    reach: (1 - easeInOut(clamp(back <= 0 ? 1 : since / back))) * lunge,
    attacker: 1,
    fallen: fading,
  };
};

const sameSquare = (a: WalkSquare, b: WalkSquare): boolean =>
  a.x === b.x && a.y === b.y;

// Whether `of` waits for `earlier`: its attacker's one of `of`'s units, drawn lunging.
const waitsFor = (earlier: BattleOf, of: BattleOf): boolean =>
  earlier.attacker === of.attacker || earlier.attacker === of.defender;

export class Battles {
  // In the order they came.
  #battles: Battle[] = [];
  // Those whose blow has been told.
  #struck = new Set<string>();
  // Those the attacker's moved on from, its blow fallen (`moveOn`): it's no longer theirs, but for its fall if it lost.
  #released = new Set<string>();
  #made = 0;

  /** How many battles are under way, or waiting. */
  size(): number {
    return this.#battles.length;
  }

  /**
   * Whether `unit` attacks in a battle that isn't over, waiting for its turn or fought, and is drawn in it: not once it's
   *  moved on from one it won (`moveOn`).
   */
  attacking(unit: string): boolean {
    return this.#battles.some(
      (battle) => battle.attacker === unit && !this.#movedOn(battle)
    );
  }

  /**
   * Whether a battle `unit` attacks in holds it, as the ring waits for it: one that isn't over, that it hasn't moved on
   *  from (`moveOn`), won or lost.
   */
  holds(unit: string): boolean {
    return this.#battles.some(
      (battle) => battle.attacker === unit && !this.#released.has(battle.id)
    );
  }

  /** Whether the attacker in `battle` has moved on from it (`moveOn`). */
  released(battle: string): boolean {
    return this.#released.has(battle);
  }

  // Whether the attacker in `battle` won it and moved on: then nothing of it's drawn there, and nothing waits for it.
  #movedOn(battle: Battle): boolean {
    return battle.won && this.#released.has(battle.id);
  }

  /** Whether `unit` is in a battle that isn't over, attacking or defending. */
  fighting(unit: string): boolean {
    return this.#battles.some(
      (battle) => battle.attacker === unit || battle.defender === unit
    );
  }

  /**
   * The first battle at the square `square` (attacked there) whose blow hasn't fallen, which the square's shown as it
   *  was before, or nothing.
   */
  awaitingBlow(square: WalkSquare): Battle | null {
    return (
      this.#battles.find(
        (battle) =>
          !this.#struck.has(battle.id) &&
          sameSquare(battle.defenderSquare, square)
      ) ?? null
    );
  }

  /**
   * A battle at `now`, at `pace`: fought at once, or no sooner than `notBefore`, as when its attacker's walking there,
   *  or, waiting for one whose attacker's one of its units, once that one's over.
   */
  add(
    of: BattleOf,
    now: number,
    pace: BattlePace,
    notBefore: number = now
  ): Battle {
    const battle: Battle = {
      ...of,
      id: `battle-${++this.#made}`,
      start: this.#startOf(
        of,
        pace,
        this.#battles.filter((earlier) => !this.#movedOn(earlier)),
        Math.max(now, notBefore)
      ),
      notBefore,
      pace,
    };

    this.#battles.push(battle);

    return battle;
  }

  /**
   * What's drawn of the battles at `now`; the battles whose blow has fallen since last asked, each once, in the order
   *  they came; and those that are over, taken off.
   */
  at(now: number): { going: Fighter[]; struck: Battle[]; ended: Battle[] } {
    const going: Fighter[] = [],
      struck: Battle[] = [],
      ended: Battle[] = [],
      // The attackers drawn: each once, in the first battle it's in.
      drawn = new Set<string>();

    this.#battles.forEach((battle) => {
      if (now >= blowAt(battle) && !this.#struck.has(battle.id)) {
        this.#struck.add(battle.id);
        struck.push(battle);
      }

      if (now >= battleEnds(battle)) {
        ended.push(battle);

        return;
      }

      going.push(...this.#fighters(battle, now, drawn));
    });

    this.#take(ended);

    return { going, struck, ended };
  }

  /**
   * The battles `test` picks over at `now`, at once: the blow fallen in those it hadn't, told in `struck` as `at` tells
   *  it, and each in `ended`. Those before them at the squares they attack go with them, their blows first, so blows
   *  there still fall in the order the battles came; but one going on (`goesOn`), or moved on from (`moveOn`), is only
   *  told its blow, in `struck` but not `ended`. Those yet to start that were waiting for them start as soon as they
   *  can.
   */
  endWhere(
    test: (battle: Battle) => boolean,
    now: number,
    // Those to go on whatever, as the battles a unit moves on from do (`moveOn`).
    goesOn: (battle: Battle) => boolean = () => false
  ): {
    struck: Battle[];
    ended: Battle[];
  } {
    // Those it picks, and those before them at their squares whose blows are still to be told, in the order they came:
    //  each told its blow, so blows there fall in order. Of those before, one going on still, or moved on from, is told
    //  its blow and goes on; the rest are over.
    const picked = this.#battles.filter(test),
      spared = (battle: Battle): boolean =>
        goesOn(battle) || this.#released.has(battle.id),
      swept = this.#battles.filter(
        (battle, index) =>
          picked.includes(battle) ||
          (!this.#struck.has(battle.id) &&
            picked.some(
              (later) =>
                this.#battles.indexOf(later) > index &&
                sameSquare(later.defenderSquare, battle.defenderSquare)
            ))
      ),
      ended = swept.filter(
        (battle) => picked.includes(battle) || !spared(battle)
      ),
      struck = swept.filter((battle) => !this.#struck.has(battle.id));

    struck.forEach((battle) => this.#struck.add(battle.id));
    this.#take(ended);

    if (ended.length > 0) {
      this.#restart(now);
    }

    return { struck, ended };
  }

  // Those yet to start started as soon as they can at `now`: the battles they waited for over, or moved on from.
  #restart(now: number): void {
    this.#battles.forEach((battle, index) => {
      if (battle.start > now) {
        battle.start = this.#startOf(
          battle,
          battle.pace,
          this.#battles
            .slice(0, index)
            .filter((earlier) => !this.#movedOn(earlier)),
          Math.max(now, battle.notBefore)
        );
      }
    });
  }

  /** How long the longest battle any of `units` attacks in takes, start to over, or nothing with none. */
  longest(units: readonly string[]): number {
    return this.#battles
      .filter(
        (battle) => units.includes(battle.attacker) && !this.#movedOn(battle)
      )
      .reduce(
        (longest, { pace, won }) => Math.max(longest, battleLength(pace, won)),
        0
      );
  }

  /** When the last battle any of `units` attacks in is over, or nothing with none. */
  busyUntil(units: readonly string[]): number | null {
    return this.#battles
      .filter(
        (battle) => units.includes(battle.attacker) && !this.#movedOn(battle)
      )
      .reduce<number | null>(
        (latest, battle) => Math.max(latest ?? 0, battleEnds(battle)),
        null
      );
  }

  /**
   * The battles `unit` is in as it moves on at `now`: stepping on, or `hurried` on by the player, as the ring waits for
   *  it (only those it attacks in, then). Once the blow's fallen, the loser falls as it would:
   * - one it attacked in and won, it moves on from, drawn no more there (`released`), the battle going on for the loser;
   * - one it attacked in and lost, hurried, it moves on from, the ring no longer waiting, though it's still falling;
   * - one it defended in and won goes on as it is, as nothing of it is drawn there.
   * The rest are over at once, as `endWhere` has them.
   */
  moveOn(
    unit: string,
    now: number,
    hurried = false
  ): { struck: Battle[]; ended: Battle[]; released: Battle[] } {
    const fallen = (battle: Battle): boolean =>
        this.#struck.has(battle.id) || now >= blowAt(battle),
      goesOn = (battle: Battle): boolean =>
        fallen(battle) &&
        (battle.attacker === unit ? battle.won || hurried : !battle.won),
      released = this.#battles.filter(
        (battle) =>
          battle.attacker === unit &&
          goesOn(battle) &&
          !this.#released.has(battle.id)
      );

    released.forEach((battle) => this.#released.add(battle.id));

    const over = this.endWhere(
      (battle) =>
        (battle.attacker === unit || (!hurried && battle.defender === unit)) &&
        !goesOn(battle),
      now,
      (battle) =>
        (battle.attacker === unit || battle.defender === unit) && goesOn(battle)
    );

    // Those waiting for one moved on from, as a counterattack on it does, start as soon as they can.
    if (released.length > 0) {
      this.#restart(now);
    }

    return { ...over, released };
  }

  /** Every battle over at `now`, at once, as `endWhere` has them. */
  endAll(now: number): { struck: Battle[]; ended: Battle[] } {
    return this.endWhere(() => true, now);
  }

  // When a battle at `pace` starts, no sooner than `soonest`, after each of `before` it waits for; and with its blow no
  //  sooner than those before it at the square it attacks (one whose blow's fallen, before now), so blows there fall in
  //  the order the battles came, as what each is fought on is what the last left, whatever their paces.
  #startOf(
    of: BattleOf,
    pace: BattlePace,
    before: Battle[],
    soonest: number
  ): number {
    return before.reduce(
      (latest, battle) =>
        waitsFor(battle, of)
          ? Math.max(latest, battleEnds(battle))
          : sameSquare(battle.defenderSquare, of.defenderSquare)
          ? Math.max(latest, blowAt(battle) - pace.reach)
          : latest,
      soonest
    );
  }

  // Battles over, taken off.
  #take(ended: Battle[]): void {
    if (ended.length === 0) {
      return;
    }

    this.#battles = this.#battles.filter((battle) => !ended.includes(battle));
    ended.forEach((battle) => {
      this.#struck.delete(battle.id);
      this.#released.delete(battle.id);
    });
  }

  // What's drawn of `battle` at `now`: the attacker, unless it's gone, or drawn already (`drawn`) in a battle before; and
  //  the loser where it fell, from the blow till it's gone. Paced for clips, each with the clip it plays: the attacker
  //  `fight` from the start, or, lost, `die` from the blow, and the loser `die` from the blow.
  #fighters(battle: Battle, now: number, drawn: Set<string>): Fighter[] {
    const { reach, attacker, fallen } = battleAt(battle, now),
      { from, edge, fallsAt } = battle,
      { clips } = battle.pace,
      blow = blowAt(battle),
      playing = (role: ClipRole, since: number) => ({
        clip: { role, seconds: ((now - since) / 1000) * (clips?.rate ?? 1) },
      }),
      // Lost, each of its figures falls a little behind the one before, fighting till it does.
      attackerPlays =
        clips === undefined
          ? {}
          : !battle.won && now >= blow && clips.die
          ? {
              clip: {
                ...playing('die', blow).clip,
                ...(clips.fight
                  ? { before: playing('fight', battle.start).clip }
                  : {}),
              },
            }
          : clips.fight
          ? playing('fight', battle.start)
          : {},
      fighters: Fighter[] = [],
      // Won, and moved on from: not drawn there, nor counted as drawn, so it's drawn in the next it's in.
      first = !drawn.has(battle.attacker) && !this.#movedOn(battle),
      // Flying over: where its flight has it, by the battle's clock at its own pace; lost, where it was at the blow.
      { flight } = battle.pace,
      overhead =
        flight === undefined || battle.over === undefined
          ? undefined
          : flyingOverAt(
              [battle.over[0] - from.at[0], battle.over[1] - from.at[1]],
              ((battle.won ? now : Math.min(now, blow)) - battle.start) *
                (FLY_OVER_LENGTH / flight),
              battle.facing
            );

    if (!this.#movedOn(battle)) {
      drawn.add(battle.attacker);
    }

    // Gone, lost, while its last shots are still to land, or spent as it struck while its loser falls: drawn as nothing
    //  till they have, or it has.
    if (
      first &&
      (attacker > 0 ||
        clips?.fight === true ||
        clips?.shots === true ||
        (battle.won && battle.spent === true))
    ) {
      fighters.push({
        id: battle.id,
        battle: battle.id,
        unit: battle.attacker,
        fallen: false,
        at: [
          from.at[0] + (edge[0] - from.at[0]) * reach,
          from.at[1] + (edge[1] - from.at[1]) * reach,
        ],
        lift: from.lift * (1 - reach),
        facing: overhead?.heading ?? battle.facing,
        opacity: attacker,
        flies: battle.flies?.attacker ?? false,
        ...(overhead === undefined ? {} : { overhead }),
        // Spent only where it won: one that lost is the loser, its puff its own.
        spent: battle.won && battle.spent === true,
        ...attackerPlays,
        ...(clips?.fight || clips?.shots
          ? { fought: ((now - battle.start) / 1000) * clips.rate }
          : {}),
      });
    }

    if (battle.won && now >= blowAt(battle) && fallen > 0) {
      fighters.push({
        id: `${battle.id}-fallen`,
        battle: battle.id,
        unit: battle.defender,
        fallen: true,
        at: [fallsAt.at[0], fallsAt.at[1]],
        lift: fallsAt.lift,
        facing: battle.defenderFacing,
        opacity: fallen,
        flies: battle.flies?.defender ?? false,
        spent: false,
        ...(clips?.die ? playing('die', blow) : {}),
      });
    }

    return fighters;
  }
}

export default Battles;
