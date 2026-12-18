import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';

// What a game's plugin has the page show (#2184), as data: a city screen's section and a report are lines like these,
//  which each interface draws its own way. No page is needed to make them. Every string is text, not markup, already in
//  the player's language.

/**
 * A picture, by what it's of: one of the yields (`Faith`), or one of the interface's sprites by its name, which a
 *  plugin brings through `pluginArt`. `initial` stands in for a sprite the art in use hasn't.
 */
export type Picture = { yield: string } | { sprite: string; initial?: string };

/** The Civilopedia entry a fact's value has: by its class's name, among the kinds it could be. */
export type ShownEntry = { name: string; kinds: CivilopediaKind[] };

/** Something the player can do. With `confirm`, they're asked first. */
export type ShownCommand = {
  kind: 'command';
  label: string;
  run: () => void;
  confirm?: { title: string; body: string };
  disabled?: boolean;
};

export type ShownLine =
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string; picture?: Picture }
  /** What something is: `Follows`, `Buddhism`. */
  | {
      kind: 'fact';
      label: string;
      value: string;
      picture?: Picture;
      entry?: ShownEntry;
    }
  | { kind: 'list'; items: string[] }
  | ShownCommand;
