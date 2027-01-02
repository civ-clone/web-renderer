import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What every people knows how to do from the start, by the word for it, as a new game's welcome tells it: in the first
 *  games, things nobody has to learn. A game whose peoples do have to learn them says so: its page part registers
 *  `() => false` under its own name, and only the advances a people starts with are told.
 */
export const knownByAll = new Registry<() => boolean>('starting knowledge');

/** The words a welcome begins with. */
export const wordsKnownByAll = (): string[] =>
  knownByAll.entries().every(([, isSo]) => isSo())
    ? ['Irrigation', 'Mining', 'Roads']
    : [];

export default wordsKnownByAll;
