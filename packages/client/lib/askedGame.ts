// A game that is made somewhere other than this page (#165), as a game's setup has it: on a server, which is told what
//  the game is to be and plays it itself. It takes the game, its add-ons, the world and how many play. Who each of them
//  is, they choose as they join, so the setup doesn't ask.

import type { GameSetup } from './gameSetup';

/** The most people a server's game can be for. */
export const MOST_PEOPLE = 6;

/** What a server is asked for (`POST /rooms`): anything left out is as New Game would have it. */
export type AskedGame = {
  people: number;
  computers: number;
  set?: string;
  addOns?: string[];
  topology: string;
  earth?: true;
  size?: string;
  width?: number;
  height?: number;
  difficulty?: string;
  cityStates?: number;
  world?: { [choice: string]: string | number };
  map?: '3d';
};

/** Where a setup's game is made, when it isn't here. */
export type MadeElsewhere = {
  /**
   * Makes the game, and resolves with whether it was: where it wasn't, whoever asked has been told why, and the setup
   *  stays as it was. `calledOff` says the setup was closed meanwhile.
   */
  make: (setup: GameSetup, calledOff: AbortSignal) => Promise<boolean>;
};

/** The game `setup` is for, as a server is asked for it. `map` is the one its players start with, unless they chose. */
export const askedGame = (setup: GameSetup, map?: string): AskedGame => {
  const players = setup.seats.filter(({ cityState }) => !cityState),
    people = players.filter(({ kind }) => kind === 'human').length,
    { game } = setup.data,
    choices = setup.worldChoices(),
    // The rules' own choices, those left to chance left out, or else the numbers in the Advanced section.
    world = setup.earth
      ? {}
      : choices.length > 0
      ? Object.fromEntries(Object.entries(setup.worldChoicesPicked))
      : Object.fromEntries(
          Object.entries(setup.land)
            .filter(([, value]) => value.trim() !== '')
            .map(([name, value]) => [name, Number(value)])
        );

  return {
    people,
    computers: players.length - people,
    ...(game === undefined
      ? {}
      : {
          set: game.id,
          addOns: game.addOns
            .filter(({ ticked }) => ticked)
            .map(({ id }) => id),
        }),
    topology: setup.topologyId,
    ...(setup.earth ? { earth: true as const } : {}),
    ...(setup.size === null
      ? { width: setup.width, height: setup.height }
      : { size: setup.size.key }),
    ...(setup.difficulty === '' ? {} : { difficulty: setup.difficulty }),
    ...(setup.offersCityStates()
      ? { cityStates: setup.cityStates().length }
      : {}),
    ...(Object.keys(world).length > 0 ? { world } : {}),
    ...(map === '3d' ? { map } : {}),
  };
};

export default askedGame;
