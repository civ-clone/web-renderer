import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { MarkedUnit, UnitMarkBox, UnitMarkLook, unitMarks } from './unitMarks';
import { Unit } from '@civ-clone/ui-protocol/types';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { unitStateTexts } from './unitLabel';

// What a unit has from where it stands in a scenario's battle, as base-battle's `standingData` sends it: whether it
//  `leads`, what a leader beside it adds (`led`), and each formation it stands in (`sheltered`). A campaign's page part
//  calls `showBattleStanding` with the names of its formations, and its worker part sends the units round a move again
//  (base-battle's `standingTiles`).

const BADGE = '#1d1a16',
  LEADER = '#ff5a4d',
  LED = '#f7ecc8';

/**
 * Draws a leader's banner into a unit's corner, on a dark badge that fills the box, as the box is only a few px across
 *  and the unit's own colours may be any: red where a leader is, and pale on a unit beside one. Drawn with the map, not
 *  cached.
 */
export const drawLeaderBanner =
  (leader: boolean) =>
  (context: CanvasRenderingContext2D, { x, y, size }: UnitMarkBox): void => {
    context.save();
    context.translate(x, y);
    context.scale(size, size);
    context.fillStyle = BADGE;
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = leader ? LEADER : LED;
    context.fillRect(0.2, 0.12, 0.14, 0.76);
    context.beginPath();
    context.moveTo(0.34, 0.12);
    context.lineTo(0.9, 0.36);
    context.lineTo(0.34, 0.6);
    context.closePath();
    context.fill();
    context.restore();
  };

// Made once, as the same look is given to every unit it marks. Drawn on the 3D map's flags too, as on the 2D maps.
const leads: UnitMarkLook = {
    text: '⚑',
    flag: 'leads',
    draw: drawLeaderBanner(true),
  },
  led: UnitMarkLook = {
    text: '⚐',
    flag: 'led',
    draw: drawLeaderBanner(false),
  };

const shareOf = (share: unknown): number =>
  typeof share === 'number' && Number.isFinite(share) && share > 0 ? share : 0;

// Whether a leader of the unit's own side is on its tile: the unit drawn for a stack is often not the leader in it.
const withLeader = (unit: MarkedUnit): boolean =>
  (unit.tile?.units ?? []).some(
    (other) =>
      (other as MarkedUnit).leads === true &&
      other.player?.id === unit.player?.id
  );

/**
 * A leader's banner on the leader, and on whoever is drawn for the stack one is in, so that it's seen where they are;
 *  and a pale one on each unit beside one.
 */
export const leaderMark = (unit: MarkedUnit): UnitMarkLook | null =>
  unit.leads === true || withLeader(unit)
    ? leads
    : shareOf(unit.led) > 0
    ? led
    : null;

/** What a leader beside it adds to the unit, as its card and a list of units say it: `Leadership +25%`. */
export const ledText = (unit: Partial<Unit>): string | null => {
  const share = shareOf((unit as { led?: unknown }).led);

  return share > 0 ? plainText('BattleStanding.led', { share }) : null;
};

/** What the formations it stands in add to its defence, by the key of each one's name: `Shield wall +20% defence`. */
export const shelteredText =
  (names: { readonly [formation: string]: string }) =>
  (unit: Partial<Unit>): string | null => {
    const { sheltered } = unit as {
        sheltered?: { name: string; share: number }[];
      },
      texts = (Array.isArray(sheltered) ? sheltered : [])
        .filter(
          ({ name, share }) => shareOf(share) > 0 && Object.hasOwn(names, name)
        )
        .map(({ name, share }) =>
          plainText('BattleStanding.sheltered', {
            formation: plainText(names[name]!),
            share,
          })
        );

    return texts.length > 0 ? texts.join(', ') : null;
  };

/**
 * Shows, in a game whose battles are base-battle's, what each unit has from where it stands: a leader's banner on the
 *  map, and what it gains beside what it is doing and has earned. `formations` is the key of each formation's name, by
 *  the name the rules give it (`{ ShieldWall: 'NormanConquest.shield-wall' }`): one not there isn't said.
 */
export const showBattleStanding = (
  scope: GameScope,
  formations: { readonly [formation: string]: string } = {}
): void => {
  scope.register(unitMarks, 'battle-leader', {
    order: 5,
    reads: ['leads', 'led'],
    mark: leaderMark,
  });
  scope.register(unitStateTexts, 'battle-led', ledText);
  scope.register(unitStateTexts, 'battle-sheltered', shelteredText(formations));
};

export default showBattleStanding;
