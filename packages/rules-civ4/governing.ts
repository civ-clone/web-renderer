// How a player governs Civilization IV: their civics and their state's religion, as the windows for them are told, and the
//  orders those give.

import {
  adoptCivics,
  anarchyToAdopt,
  civicsToAdopt,
} from '@civ-clone/civ4/civics/lib/revolution';
import {
  adoptReligion,
  anarchyToConvert,
  religionsToAdopt,
} from '@civ-clone/civ4/religion/lib/convert';
import {
  anarchyFor,
  civicOptions,
  civicsOf,
  hasCivic,
  mayChoose,
} from '@civ-clone/civ4/civics/lib/civics';
import { CivicEntry, civics } from '@civ-clone/civ4/tables/civics';
import {
  citiesWith,
  foundedAs,
  stateReligionOf,
} from '@civ-clone/civ4/religion/lib/religions';
import type {
  ToldCivics,
  ToldEffect,
  ToldReligions,
} from '@civ-clone/ui-protocol/governing';
import { ActionHandler } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { AdoptCivics } from '@civ-clone/civ4/civics/PlayerActions';
import { AdoptReligion } from '@civ-clone/civ4/religion/PlayerActions';
import Player from '@civ-clone/core-player/Player';
import { advanceOf } from '@civ-clone/civ4/science/advanceTable';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { playerCivics } from '@civ-clone/civ4/civics/PlayerCivics';
import { playerReligions } from '@civ-clone/civ4/religion/PlayerReligion';
import { religionTable } from '@civ-clone/civ4/religion/religionTable';
import { upkeepOf } from '@civ-clone/civ4/civics/lib/upkeep';

// What the tables say of a civic that isn't anything it does, and what it does to corporations, which there are none of yet.
const untold = [
  'anarchyLength',
  'civicOptionType',
  'corporationMaintenanceModifier',
  'key',
  'name',
  'noCorporations',
  'noForeignCorporations',
  'techPrereq',
  'upkeep',
];

const effectsIn = (does: string, value: unknown): ToldEffect[] =>
  typeof value === 'number' || value === true
    ? [{ does, amount: Number(value) }]
    : value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([of, amount]) =>
        effectsIn(`${does}.${of}`, amount)
      )
    : [];

/** All that `civic` does. */
export const effectsOf = (civic: CivicEntry): ToldEffect[] =>
  Object.entries(civic)
    .filter(([name]) => !untold.includes(name))
    .flatMap(([name, value]) =>
      name === 'improvementYieldChanges'
        ? (value as NonNullable<CivicEntry[typeof name]>).flatMap(
            ({ improvementType, improvementYields }) =>
              effectsIn(`${name}.${improvementType}`, improvementYields)
          )
        : effectsIn(name, value)
    );

/** `player`'s civics, and what they'd pay for those of `chosen` in Anarchy. */
export const civicsTold = (
  player: Player,
  isOnTurn: boolean,
  chosen: string[] = []
): ToldCivics => {
  const now = civicsOf(player, defaultGame),
    offered = civicsToAdopt(player, defaultGame);

  return {
    isOnTurn,
    anarchy: anarchyFor(player, defaultGame),
    settling:
      defaultGame.extension(playerCivics).getByPlayer(player)?.settling() ?? 0,
    cost: anarchyToAdopt(
      player,
      chosen.filter((name) => offered.some(({ key }) => key === name)),
      defaultGame
    ),
    kinds: civicOptions.map((name) => ({
      name,
      civics: civics
        .filter(({ civicOptionType }) => civicOptionType === name)
        .map((civic) => {
          const isNow = now.includes(civic),
            isOffered = offered.includes(civic),
            Needed =
              civic.techPrereq === undefined
                ? null
                : advanceOf(civic.techPrereq);

          return {
            name: civic.key,
            effects: effectsOf(civic),
            upkeep: upkeepOf(player, civic, defaultGame),
            // Whether or not anything can change just now.
            needs:
              isNow || Needed === null || mayChoose(player, civic, defaultGame)
                ? null
                : Needed.name,
            isNow,
            isOffered,
          };
        }),
    })),
  };
};

/** The religions there are in `player`'s cities, and which is their state's. */
export const religionsTold = (
  player: Player,
  isOnTurn: boolean
): ToldReligions => {
  const offered = religionsToAdopt(player, defaultGame);

  return {
    isOnTurn,
    anarchy: anarchyFor(player, defaultGame),
    settling:
      defaultGame.extension(playerReligions).getByPlayer(player)?.settling() ??
      0,
    cost: anarchyToConvert(player, defaultGame),
    isAllowed: hasCivic(
      player,
      ({ stateReligion }) => stateReligion,
      defaultGame
    ),
    now: stateReligionOf(player, defaultGame)?.entry.key ?? null,
    mayHaveNone: offered.includes(null),
    religions: religionTable.flatMap((known) => {
      const cities = citiesWith(known, defaultGame, player),
        founded = foundedAs(known, defaultGame);

      return cities === 0 || founded === null
        ? []
        : [
            {
              id: founded.id(),
              name: known.entry.key,
              cities,
              isOffered: offered.includes(founded),
            },
          ];
    }),
  };
};

/** The rules check what's asked for, as the page may be anybody's. */
export const handleAdoptCivics: ActionHandler<AdoptCivics> = async (
  ctx,
  action,
  playerAction
) => {
  const { civics: chosen } = action;

  if (
    Array.isArray(chosen) &&
    chosen.every((name) => typeof name === 'string')
  ) {
    const before = ctx.patches.playerState(true);

    adoptCivics(playerAction.player(), chosen, defaultGame);
    ctx.patches.playerStateChanged(before, true);
    ctx.patches.player();
  }

  return false;
};

export const handleAdoptReligion: ActionHandler<AdoptReligion> = async (
  ctx,
  _action,
  playerAction
) => {
  const before = ctx.patches.playerState(true);

  adoptReligion(playerAction.player(), playerAction.value(), defaultGame);
  ctx.patches.playerStateChanged(before, true);
  ctx.patches.player();

  return false;
};
