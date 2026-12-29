import AdditionalData from '@civ-clone/core-data-object/AdditionalData';

// What the page itself reads of a player's own data, whichever package brings it (#2124): kept up to date as a
//  plugin's `playerKeys` are, but only in a game where something gives the player that data. `objectives` is
//  core-objective's, an engine package with no UI package of its own to name it: a scenario's storyline and a
//  tutorial both set them. `landmarks` is core-landmark's, the same way: the named parts of a scenario's map, as far
//  as the player has seen them.

export const HOST_PLAYER_KEYS: readonly string[] = ['objectives', 'landmarks'];

/**
 * Those of them that say only what the player has seen of something that doesn't change, so are as they were last
 *  sent until the player sees another tile: they aren't worked out again until then, or until the player goes whole.
 *  A player's `landmarks` is every tile they have seen of every landmark, thousands in a game well under way, which
 *  takes a walk through their whole map to work out and as long again to compare: too much to do with every patch.
 *  Anything else that changes one (a landmark named during play) reaches the page with the next tile seen, or the
 *  next time the player goes whole, as they do at the start of each turn.
 */
export const SEEN_PLAYER_KEYS: ReadonlySet<string> = new Set(['landmarks']);

/** Those of the page's own keys that a player has data for in this game: none in a game nothing gives them in. */
export const hostPlayerKeys = (provided: AdditionalData[]): string[] =>
  HOST_PLAYER_KEYS.filter((key) =>
    provided.some((additionalData) => additionalData.key() === key)
  );

export default hostPlayerKeys;
