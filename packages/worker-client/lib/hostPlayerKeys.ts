import AdditionalData from '@civ-clone/core-data-object/AdditionalData';

// What the page itself reads of a player's own data, whichever package brings it (#2124): kept up to date as a
//  plugin's `playerKeys` are, but only in a game where something gives the player that data. `objectives` is
//  core-objective's, an engine package with no UI package of its own to name it: a scenario's storyline and a
//  tutorial both set them.

export const HOST_PLAYER_KEYS: readonly string[] = ['objectives'];

/** Those of the page's own keys that a player has data for in this game: none in a game nothing gives them in. */
export const hostPlayerKeys = (provided: AdditionalData[]): string[] =>
  HOST_PLAYER_KEYS.filter((key) =>
    provided.some((additionalData) => additionalData.key() === key)
  );

export default hostPlayerKeys;
