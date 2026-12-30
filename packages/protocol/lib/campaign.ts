// A campaign: an ordered collection of scenarios (`scenario.ts`), played one after another. Each chapter is a game that
//  starts afresh: nothing goes on to the next but that it was won, which the page keeps. A package says it
//  (`civ-clone.campaign` in its `package.json`), the build checks it (`tools/lib/campaigns.js`) and tells the page, and
//  the worker knows only which chapter its game is, for its saves and its ending.

/** One chapter: the scenario it is a game of, by its set's id, and who it is played as, by class name. */
export type CampaignChapter = { id: string; set: string; seat: string };

export type CampaignDescription = {
  id: string;
  /** In the order they are played. Two may have one set. */
  chapters: CampaignChapter[];
};

/**
 * Which chapter of which campaign a game is: the `campaign` option it is started with, what its saves say (`campaign`),
 *  and its ending (`GameOverDetails.campaign`).
 */
export type GameChapter = { id: string; chapter: string };

/** `value` as a game's chapter, and nothing else it holds, or null for anything that isn't one: a save is anybody's. */
export const gameChapterFrom = (value: unknown): GameChapter | null => {
  if (value === null || typeof value !== 'object') {
    return null;
  }

  const { id, chapter } = value as { id?: unknown; chapter?: unknown };

  return typeof id === 'string' &&
    id !== '' &&
    typeof chapter === 'string' &&
    chapter !== ''
    ? { id, chapter }
    : null;
};
