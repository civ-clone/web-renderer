import {
  LeaderScalesAnswer,
  LeaderScalesQuery,
} from '@civ-clone/ui-protocol/Requests/LeaderScales';
import { PersonalityRegistry } from '@civ-clone/base-leader-personality/Personality';
import LeaderScale from '@civ-clone/core-civilization/LeaderScale';
import Game from '@civ-clone/core-game/Game';
import Leader from '@civ-clone/core-civilization/Leader';
import Player from '@civ-clone/core-player/Player';
import { knownScales } from '@civ-clone/base-leader-personality/lib/knownScales';
import { instance as scaleDefaults } from '@civ-clone/base-leader-personality/ScaleDefault';
import { playerPlace } from '@civ-clone/base-leader-personality/lib/playerPlace';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

// As much of a player as a place is read from: who leads them. No player exists while a game is being set up, and
//  making one would run the rules for a player added.
const led = (LeaderType: typeof Leader | null): Player =>
  ({
    civilization: () => ({
      leader: () =>
        LeaderType === null ? null : { sourceClass: () => LeaderType },
    }),
  } as unknown as Player);

/**
 * What a setup offers a computer seat (civ-clone/web-renderer#2361): the scales there are, and for the seat asked
 *  about, where it would stand on each were that one left alone. The page asks, as only the rules know what a scale
 *  left alone follows. A place on a scale nobody here stands on, or outside -1 to 1, is passed over: the seats are
 *  checked when the game starts.
 */
export const leaderScales = (
  game: Pick<Game, 'leaders' | 'traits'>,
  query: LeaderScalesQuery | null
): LeaderScalesAnswer => {
  const scales = knownScales(),
    names = scales.map((ScaleType) => typeNameOf(ScaleType)),
    // The scales each one's default reads, found by asking for it and noting what it asks: only the rules know.
    follows = Object.fromEntries(
      scales.flatMap((ScaleType): [string, string[]][] => {
        const read = new Set<string>();

        try {
          scaleDefaults.defaultOf(ScaleType)?.from((Asked): number => {
            read.add(typeNameOf(Asked));

            return 0;
          });
        } catch (error) {
          return [];
        }

        return read.size === 0 ? [] : [[typeNameOf(ScaleType), [...read]]];
      })
    );

  if (query === null) {
    return { scales: names, unset: {}, follows };
  }

  const LeaderType =
      (game.leaders.entries() as (typeof Leader)[]).find(
        (Available) => typeNameOf(Available) === query.leader
      ) ?? null,
    player = led(LeaderType),
    given = scales.flatMap((ScaleType): [typeof ScaleType, number][] => {
      const place = query.personality?.[typeNameOf(ScaleType)];

      return typeof place === 'number' && place >= -1 && place <= 1
        ? [[ScaleType, place]]
        : [];
    });

  return {
    scales: names,
    follows,
    unset: Object.fromEntries(
      scales.map((ScaleType): [string, number] => {
        // The seat's other places, as much of a registry as a place is read from: a personality made would be one
        //  of the game's, numbered among those a save keeps.
        const others = {
          getByPlayer: () => ({
            place: (Asked: typeof LeaderScale): number | null =>
              Asked === ScaleType
                ? null
                : given.find(([Given]) => Given === Asked)?.[1] ?? null,
          }),
        } as unknown as PersonalityRegistry;

        return [
          typeNameOf(ScaleType),
          playerPlace(game.traits, player, ScaleType, undefined, others),
        ];
      })
    ),
  };
};

export default leaderScales;
